import { describe, expect, test } from "bun:test"
import type { SessionMessageUser } from "@opencode/client"
import type { Plugin } from "@opencode/plugin/tui"
import { isNavigable, jumpToMessage, planJump, type JumpMessage } from "../src/jump"

const msg = (id: string, text?: string): JumpMessage => ({ id, text })

const user = (id: string, text: string, created = 0): SessionMessageUser => ({
  id,
  type: "user",
  text,
  time: { created },
})

interface FakeJumpOptions {
  hostMessages?: SessionMessageUser[]
  loadMore?: (sessionID: string, options?: { all?: boolean }) => Promise<unknown>
  findRow?: (id: string) => boolean
  throwDispatch?: boolean
}

function makeCtx(options: FakeJumpOptions = {}) {
  const events: string[] = []
  const toasts: Array<{ message: string; variant?: string }> = []
  let hostMessages = options.hostMessages ?? []
  const ctx = {
    data: {
      session: {
        message: {
          list: () => hostMessages,
          ...(options.loadMore ? { loadMore: options.loadMore } : {}),
        },
      },
    },
    keymap: {
      dispatch: (id: string) => {
        events.push(`dispatch:${id}`)
        if (options.throwDispatch) throw new Error("dispatch unsupported")
      },
    },
    renderer: {
      root: {
        findDescendantById: (id: string) =>
          options.findRow ? (options.findRow(id) ? { id } : undefined) : { id },
      },
    },
    ui: {
      toast: {
        show: (options: { message: string; variant?: string }) => toasts.push(options),
      },
    },
  } as unknown as Plugin.Context
  return {
    ctx,
    events,
    toasts,
    setHost: (next: SessionMessageUser[]) => {
      hostMessages = next
    },
  }
}

describe("planJump", () => {
  test("targets the exact navigable message using the step count after it", () => {
    const hosts = [msg("a", "A"), msg("b", "B"), msg("c", "C")]
    expect(planJump(hosts, "b")).toEqual({ landingID: "b", steps: 1 })
    expect(planJump(hosts, "c")).toEqual({ landingID: "c", steps: 0 })
    expect(planJump(hosts, "a")).toEqual({ landingID: "a", steps: 2 })
  })

  test("non-navigable messages after the target do not add steps", () => {
    const hosts = [msg("a", "A"), msg("b", "   "), msg("c", "C"), msg("d", "")]
    expect(planJump(hosts, "a")).toEqual({ landingID: "a", steps: 1 })
    expect(planJump(hosts, "c")).toEqual({ landingID: "c", steps: 0 })
  })

  test("blank target anchors to the nearest navigable message before it", () => {
    const hosts = [msg("a", "A"), msg("b", "   ")]
    expect(planJump(hosts, "b")).toEqual({ landingID: "a", steps: 0 })

    const middle = [msg("a", "A"), msg("b", ""), msg("c", "C")]
    // After "b" there is one navigable message ("c"), so landing is targets[2 - 1 - 1] = "a".
    expect(planJump(middle, "b")).toEqual({ landingID: "a", steps: 1 })
  })

  test("returns undefined landing when the formula points before the first navigable message", () => {
    const hosts = [msg("x", "   "), msg("a", "A"), msg("b", "B")]
    // After "x" there are two navigable messages, so targets[-1] does not exist.
    expect(planJump(hosts, "x")).toEqual({ landingID: undefined, steps: 2 })
  })

  test("all-blank histories have no landing and missing targets return undefined", () => {
    expect(planJump([msg("a", ""), msg("b", "  ")], "a")).toEqual({ landingID: undefined, steps: 0 })
    expect(planJump([msg("a", "A")], "missing")).toBeUndefined()
    expect(planJump([], "a")).toBeUndefined()
  })

  test("isNavigable only accepts non-empty trimmed text", () => {
    expect(isNavigable(msg("a", "hello"))).toBe(true)
    expect(isNavigable(msg("b", "  \n\t "))).toBe(false)
    expect(isNavigable(msg("c", ""))).toBe(false)
    expect(isNavigable({ id: "d" })).toBe(false)
  })
})

describe("jumpToMessage", () => {
  test("middle target dispatches last_user then previous once", async () => {
    const hosts = [user("u1", "one"), user("u2", "two"), user("u3", "three")]
    const env = makeCtx({ hostMessages: hosts })
    const result = await jumpToMessage(env.ctx, "ses_1", "u2", { rowTimeoutMs: 50, pollMs: 1 })
    expect(result).toBe(true)
    expect(env.events).toEqual([
      "dispatch:session.messages_last_user",
      "dispatch:session.message.user.previous",
    ])
    expect(env.toasts).toEqual([])
  })

  test("oldest target walks back once per navigable message after it", async () => {
    const hosts = [user("u1", "one"), user("u2", "two"), user("u3", "three")]
    const env = makeCtx({ hostMessages: hosts })
    const result = await jumpToMessage(env.ctx, "ses_1", "u1", { rowTimeoutMs: 50, pollMs: 1 })
    expect(result).toBe(true)
    expect(env.events).toEqual([
      "dispatch:session.messages_last_user",
      "dispatch:session.message.user.previous",
      "dispatch:session.message.user.previous",
    ])
  })

  test("newest target only dispatches last_user", async () => {
    const hosts = [user("u1", "one"), user("u2", "two")]
    const env = makeCtx({ hostMessages: hosts })
    const result = await jumpToMessage(env.ctx, "ses_1", "u2", { rowTimeoutMs: 50, pollMs: 1 })
    expect(result).toBe(true)
    expect(env.events).toEqual(["dispatch:session.messages_last_user"])
  })

  test("blank target after a navigable message lands on that message without stepping", async () => {
    const hosts = [user("u1", "one"), user("u2", "   ")]
    const env = makeCtx({ hostMessages: hosts })
    const result = await jumpToMessage(env.ctx, "ses_1", "u2", { rowTimeoutMs: 50, pollMs: 1 })
    expect(result).toBe(true)
    expect(env.events).toEqual(["dispatch:session.messages_last_user"])
    expect(env.toasts).toEqual([])
  })

  test("loads missing history via loadMore({ all: true }) before jumping", async () => {
    const env = makeCtx({
      hostMessages: [user("u3", "three")],
      loadMore: async (sessionID, options) => {
        expect(sessionID).toBe("ses_1")
        expect(options).toEqual({ all: true })
        env.setHost([user("u1", "one"), user("u2", "two"), user("u3", "three")])
      },
    })
    const result = await jumpToMessage(env.ctx, "ses_1", "u1", { rowTimeoutMs: 50, pollMs: 1 })
    expect(result).toBe(true)
    expect(env.events).toEqual([
      "dispatch:session.messages_last_user",
      "dispatch:session.message.user.previous",
      "dispatch:session.message.user.previous",
    ])
    expect(env.toasts).toEqual([])
  })

  test("warns when the target is missing and the host cannot load more", async () => {
    const env = makeCtx({ hostMessages: [user("u1", "one")] })
    const result = await jumpToMessage(env.ctx, "ses_1", "missing", { rowTimeoutMs: 50, pollMs: 1 })
    expect(result).toBe(false)
    expect(env.events).toEqual([])
    expect(env.toasts).toEqual([
      { message: "This message is not loaded in the transcript yet", variant: "warning" },
    ])
  })

  test("retries loadMore up to three times and warns when the target never arrives", async () => {
    let loads = 0
    const env = makeCtx({
      hostMessages: [user("u1", "one")],
      loadMore: async () => {
        loads++
      },
    })
    const result = await jumpToMessage(env.ctx, "ses_1", "missing", {
      rowTimeoutMs: 50,
      pollMs: 1,
      loadTimeoutMs: 500,
    })
    expect(result).toBe(false)
    expect(loads).toBe(3)
    expect(env.events).toEqual([])
    expect(env.toasts).toEqual([{ message: "This message could not be loaded", variant: "warning" }])
  })

  test("stops waiting when loadMore times out", async () => {
    let loads = 0
    const env = makeCtx({
      hostMessages: [user("u1", "one")],
      loadMore: () => {
        loads++
        return new Promise(() => {})
      },
    })
    const result = await jumpToMessage(env.ctx, "ses_1", "missing", {
      rowTimeoutMs: 50,
      pollMs: 1,
      loadTimeoutMs: 5,
    })
    expect(result).toBe(false)
    expect(loads).toBe(1)
    expect(env.toasts).toEqual([{ message: "This message could not be loaded", variant: "warning" }])
  })

  test("warns and does not step back when the landing row never mounts", async () => {
    const hosts = [user("u1", "one"), user("u2", "two")]
    const env = makeCtx({ hostMessages: hosts, findRow: () => false })
    const result = await jumpToMessage(env.ctx, "ses_1", "u1", { rowTimeoutMs: 5, pollMs: 1 })
    expect(result).toBe(false)
    expect(env.events).toEqual(["dispatch:session.messages_last_user"])
    expect(env.toasts).toEqual([
      { message: "The transcript row is not ready to jump to", variant: "warning" },
    ])
  })

  test("catches dispatch failures and reports them as warnings", async () => {
    const hosts = [user("u1", "one")]
    const env = makeCtx({ hostMessages: hosts, throwDispatch: true })
    const result = await jumpToMessage(env.ctx, "ses_1", "u1", { rowTimeoutMs: 50, pollMs: 1 })
    expect(result).toBe(false)
    expect(env.toasts).toEqual([{ message: "dispatch unsupported", variant: "warning" }])
  })

  test("ignores concurrent jump requests while one is in flight", async () => {
    let ready = false
    const hosts = [user("u1", "one")]
    const env = makeCtx({ hostMessages: hosts, findRow: () => ready })
    const first = jumpToMessage(env.ctx, "ses_1", "u1", { rowTimeoutMs: 200, pollMs: 1 })
    const second = await jumpToMessage(env.ctx, "ses_1", "u1", { rowTimeoutMs: 5, pollMs: 1 })
    expect(second).toBe(false)
    ready = true
    expect(await first).toBe(true)
    expect(env.events).toEqual(["dispatch:session.messages_last_user"])
  })
})
