import type { SessionMessageUser } from "@opencode/client"
import type { Plugin } from "@opencode/plugin/tui"
import { isUserMessage } from "./timeline"

export interface JumpMessage {
  readonly id: string
  readonly text?: string | undefined
}

export interface JumpPlan {
  /** Message the host's `messages_last_user` command should land on before stepping back. */
  readonly landingID: string | undefined
  /** Number of `session.message.user.previous` steps to dispatch after landing. */
  readonly steps: number
}

/** The host's navigation commands only recognize user messages with non-empty text. */
export function isNavigable(message: JumpMessage): boolean {
  return (message.text ?? "").trim().length > 0
}

/**
 * Plans a jump using the host's cached user list (chronological ascending, same order the host navigates).
 * The host first jumps to the newest navigable message, then moves back once per navigable message
 * that follows the target. Returns `undefined` when the target is not in `hostUsers`.
 */
export function planJump(hostUsers: readonly JumpMessage[], targetID: string): JumpPlan | undefined {
  const index = hostUsers.findIndex((message) => message.id === targetID)
  if (index < 0) return undefined
  const navigable = hostUsers.filter(isNavigable)
  const steps = hostUsers.slice(index + 1).filter(isNavigable).length
  const landing = navigable[navigable.length - 1 - steps]
  return { landingID: landing?.id, steps }
}

export interface JumpOptions {
  /** Attempts to load older history into the host cache through `loadMore` (default 3). */
  readonly loadAttempts?: number
  /** Overall time budget for loading history into the host cache (default 10s). */
  readonly loadTimeoutMs?: number
  /** How long to wait for the landing row to mount (default 5s). */
  readonly rowTimeoutMs?: number
  /** Poll interval while waiting for the landing row (default 16ms). */
  readonly pollMs?: number
}

type MessagePager = {
  loadMore?: (sessionID: string, options?: { all?: boolean }) => Promise<unknown>
}

const DEFAULT_LOAD_ATTEMPTS = 3
const DEFAULT_LOAD_TIMEOUT_MS = 10_000
const DEFAULT_ROW_TIMEOUT_MS = 5_000
const DEFAULT_POLL_MS = 16

function loadWithTimeout(load: () => Promise<unknown>, timeoutMs: number): Promise<"ok" | "error" | "timeout"> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const task = Promise.resolve()
    .then(load)
    .then(() => "ok" as const, () => "error" as const)
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), Math.max(0, timeoutMs))
  })
  return Promise.race([task, timeout]).finally(() => {
    if (timer) clearTimeout(timer)
  })
}

/** Polls the renderer tree until the given message row is mounted (or the timeout expires). */
export function waitForRow(
  renderer: Pick<Plugin.Context["renderer"], "root">,
  messageID: string,
  timeoutMs = DEFAULT_ROW_TIMEOUT_MS,
  pollMs = DEFAULT_POLL_MS,
): Promise<boolean> {
  return new Promise((resolve) => {
    const deadline = Date.now() + timeoutMs
    let settled = false
    const finish = (found: boolean) => {
      if (settled) return
      settled = true
      resolve(found)
    }
    const tick = () => {
      if (settled) return
      try {
        if (renderer.root.findDescendantById(messageID)) {
          finish(true)
          return
        }
      } catch {
        // The renderer tree may be mid-update; keep polling until the deadline.
      }
      if (Date.now() >= deadline) {
        finish(false)
        return
      }
      setTimeout(tick, pollMs)
    }
    tick()
  })
}

const hostUsers = (ctx: Plugin.Context, sessionID: string): SessionMessageUser[] => {
  try {
    return (ctx.data.session.message.list(sessionID) ?? []).filter(isUserMessage)
  } catch {
    return []
  }
}

/** A jump is in flight; new jump requests are ignored until it settles. */
let jumping = false

/**
 * Jumps the host transcript to a message by borrowing the host's own navigation commands:
 * load the target into the host cache when missing, dispatch `session.messages_last_user`
 * (landing on the newest navigable message), wait for the landing row to mount, then
 * dispatch `session.message.user.previous` exactly `steps` times.
 */
export async function jumpToMessage(
  ctx: Plugin.Context,
  sessionID: string,
  targetID: string,
  options: JumpOptions = {},
): Promise<boolean> {
  if (jumping) return false
  jumping = true
  const warn = (message: string) => {
    try {
      ctx.ui.toast.show({ message, variant: "warning" })
    } catch {
      // A broken toast sink must not throw out of a click handler.
    }
  }
  try {
    let hosts = hostUsers(ctx, sessionID)
    if (!hosts.some((message) => message.id === targetID)) {
      const pager = ctx.data.session.message as unknown as MessagePager
      if (typeof pager?.loadMore !== "function") {
        warn("This message is not loaded in the transcript yet")
        return false
      }
      const attempts = options.loadAttempts ?? DEFAULT_LOAD_ATTEMPTS
      const deadline = Date.now() + (options.loadTimeoutMs ?? DEFAULT_LOAD_TIMEOUT_MS)
      for (let attempt = 0; attempt < attempts; attempt++) {
        if (hosts.some((message) => message.id === targetID)) break
        const remaining = deadline - Date.now()
        if (remaining <= 0) break
        const outcome = await loadWithTimeout(() => pager.loadMore!(sessionID, { all: true }), remaining)
        if (outcome !== "ok") break
        hosts = hostUsers(ctx, sessionID)
      }
    }
    if (!hosts.some((message) => message.id === targetID)) {
      warn("This message could not be loaded")
      return false
    }

    const plan = planJump(hosts, targetID)
    if (!plan) {
      warn("This message is not available in the transcript")
      return false
    }
    if (!plan.landingID) {
      warn("This message has no text to anchor to")
      return false
    }

    ctx.keymap.dispatch("session.messages_last_user")
    const ready = await waitForRow(
      ctx.renderer,
      plan.landingID,
      options.rowTimeoutMs ?? DEFAULT_ROW_TIMEOUT_MS,
      options.pollMs ?? DEFAULT_POLL_MS,
    )
    if (!ready) {
      warn("The transcript row is not ready to jump to")
      return false
    }
    for (let step = 0; step < plan.steps; step++) {
      ctx.keymap.dispatch("session.message.user.previous")
    }
    return true
  } catch (error) {
    warn(error instanceof Error ? error.message : "Unable to jump to this message")
    return false
  } finally {
    jumping = false
  }
}
