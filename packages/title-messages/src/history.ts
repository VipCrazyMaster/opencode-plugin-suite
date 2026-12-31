import type {
  MessageListInput,
  OpenCodeEvent,
  SessionMessageInfo,
  SessionMessageUser,
  SessionMessagesResponse,
} from "@opencode/client"
import { compareNodes, isUserMessage, toNode, type UserMessageNode } from "./timeline"

/** Subset of the OpenCode client used to page server-side message history. */
export interface HistoryClient {
  readonly message: {
    list(
      input: MessageListInput,
      options?: { readonly signal?: AbortSignal },
    ): Promise<SessionMessagesResponse>
  }
}

/** Subset of the host plugin data store used for live updates and local cache reads. */
export interface HistoryDataSource {
  readonly listen: (handler: (event: { readonly details: OpenCodeEvent }) => void) => () => void
  readonly session: {
    readonly message: {
      list(sessionID: string): readonly SessionMessageInfo[] | undefined
    }
  }
}

export interface FetchHistoryOptions {
  readonly signal?: AbortSignal
  readonly pageSize?: number
  readonly maxPages?: number
}

export interface HistoryFetchResult {
  readonly nodes: readonly UserMessageNode[]
  /** True only when the server reported no further pages (the result is the full history). */
  readonly complete: boolean
}

export const HISTORY_PAGE_SIZE = 200
export const HISTORY_MAX_PAGES = 100

function sameNode(a: UserMessageNode, b: UserMessageNode): boolean {
  return (
    a.created === b.created &&
    a.summary === b.summary &&
    a.searchText === b.searchText &&
    a.navigable === b.navigable
  )
}

/**
 * Fetches every user message in a session through `client.message.list` pagination.
 *
 * The first page asks for `{ sessionID, limit, order: "desc", type: "user" }`.
 * Follow-up pages send ONLY `{ sessionID, limit, cursor }` because the server
 * rejects a cursor combined with `order` (or `type`). When a host does not
 * understand `type`, the request is retried without it and filtered locally.
 */
export async function fetchAllUserMessages(
  client: HistoryClient,
  sessionID: string,
  options: FetchHistoryOptions = {},
): Promise<HistoryFetchResult> {
  const limit = options.pageSize ?? HISTORY_PAGE_SIZE
  const maxPages = options.maxPages ?? HISTORY_MAX_PAGES
  const signal = options.signal
  const requestOptions = signal ? { signal } : undefined
  const collected = new Map<string, UserMessageNode>()
  const seen = new Set<string>()
  let cursor: string | undefined
  let typed = true
  let complete = false

  for (let page = 0; page < maxPages; page++) {
    if (signal?.aborted) break
    const base: MessageListInput = cursor
      ? { sessionID, limit, cursor }
      : { sessionID, limit, order: "desc" }
    let response: SessionMessagesResponse | undefined
    if (typed && !cursor) {
      try {
        response = await client.message.list({ ...base, type: "user" }, requestOptions)
      } catch {
        if (signal?.aborted) break
        // Older hosts do not understand `type`; fall back to the unfiltered list.
        typed = false
      }
    }
    if (!response) {
      try {
        response = await client.message.list(base, requestOptions)
      } catch {
        response = undefined
      }
    }
    if (!response) break

    let fresh = 0
    for (const message of response.data ?? []) {
      if (!message || typeof message.id !== "string" || seen.has(message.id)) continue
      seen.add(message.id)
      fresh++
      if (isUserMessage(message)) collected.set(message.id, toNode(message))
    }

    const next = response.cursor?.next
    if (!next) {
      complete = true
      break
    }
    if (fresh === 0) break
    cursor = next
  }

  return { nodes: [...collected.values()].sort(compareNodes), complete }
}

export interface HistoryStoreDeps {
  readonly client: HistoryClient
  readonly data: HistoryDataSource
  readonly fetchAll?: (
    client: HistoryClient,
    sessionID: string,
    options?: FetchHistoryOptions,
  ) => Promise<HistoryFetchResult>
}

/**
 * Framework-agnostic session history store. It owns no UI-runtime signals:
 * state lives in plain closure values and changes are announced through `subscribe`,
 * so a consumer can bridge updates into whichever Solid runtime instance renders it.
 */
export interface HistoryStore {
  /** All known user messages of the active session, chronological ascending. */
  readonly nodes: () => readonly UserMessageNode[]
  /** True while a server history fetch is in flight. */
  readonly loading: () => boolean
  /** Total user messages in the pool. */
  readonly count: () => number
  /** Watches `sessionID`; a different session resets, aborts and refetches. Same-session calls are ignored. */
  readonly watch: (sessionID: string) => void
  /** Refetches the active session from the server. */
  readonly refresh: () => void
  /** Stops watching, aborts in-flight work and clears the pool (keeps subscribers). */
  readonly stop: () => void
  /** Stops watching, unsubscribes host events, clears state and drops subscribers. */
  readonly dispose: () => void
  /** Registers a change listener; returns an unsubscribe function. */
  readonly subscribe: (listener: () => void) => () => void
}

export function createHistoryStore(deps: HistoryStoreDeps): HistoryStore {
  const fetchAll = deps.fetchAll ?? fetchAllUserMessages

  let pool = new Map<string, UserMessageNode>()
  let loading = false
  const subscribers = new Set<() => void>()

  let activeSessionID = ""
  let generation = 0
  let fetching = false
  let queued = false
  let controller: AbortController | undefined
  let lastLocalCount = 0
  let disposed = false

  const emit = () => {
    if (disposed || subscribers.size === 0) return
    for (const listener of [...subscribers]) {
      try {
        listener()
      } catch {
        // A broken subscriber must not break the store or other subscribers.
      }
    }
  }

  const setLoading = (next: boolean) => {
    if (loading === next) return
    loading = next
    emit()
  }

  const replacePool = (next: ReadonlyMap<string, UserMessageNode>) => {
    pool = new Map(next)
    emit()
  }

  const hostUsers = (sessionID: string): SessionMessageUser[] => {
    try {
      return (deps.data.session.message.list(sessionID) ?? []).filter(isUserMessage)
    } catch {
      return []
    }
  }

  const mergeNodes = (updates: readonly UserMessageNode[]) => {
    let next: Map<string, UserMessageNode> | undefined
    for (const node of updates) {
      const existing = pool.get(node.id)
      if (existing && sameNode(existing, node)) continue
      next ??= new Map(pool)
      next.set(node.id, node)
    }
    if (!next) return
    pool = next
    emit()
  }

  const mergeLocal = (sessionID: string, detectDrop = true) => {
    const users = hostUsers(sessionID)
    const dropped = detectDrop && users.length < lastLocalCount
    lastLocalCount = users.length
    if (users.length > 0) mergeNodes(users.map(toNode))
    if (dropped) void fetchAllFor(sessionID)
  }

  const fetchAllFor = async (sessionID: string) => {
    if (fetching) {
      queued = true
      return
    }
    fetching = true
    const mine = ++generation
    const ctrl = new AbortController()
    controller = ctrl
    setLoading(true)
    try {
      const result = await fetchAll(deps.client, sessionID, { signal: ctrl.signal })
      if (mine !== generation || activeSessionID !== sessionID || disposed) return
      if (result.complete) {
        // The server list is authoritative; merge the host cache afterwards for newer rows.
        replacePool(new Map(result.nodes.map((node) => [node.id, node])))
        mergeLocal(sessionID, false)
      } else if (result.nodes.length > 0) {
        mergeNodes(result.nodes)
      }
    } catch {
      // A failed fetch leaves the host's local cache visible.
    } finally {
      if (mine === generation) {
        fetching = false
        controller = undefined
        if (!disposed) setLoading(false)
        if (queued) {
          queued = false
          if (!disposed && activeSessionID) void fetchAllFor(activeSessionID)
        }
      }
    }
  }

  const stop = () => {
    const changed = loading || pool.size > 0
    activeSessionID = ""
    generation += 1
    controller?.abort()
    controller = undefined
    fetching = false
    queued = false
    lastLocalCount = 0
    loading = false
    pool = new Map()
    if (changed) emit()
  }

  const watch = (sessionID: string) => {
    if (disposed) return
    if (sessionID === activeSessionID) return
    stop()
    activeSessionID = sessionID
    if (!sessionID) return
    mergeLocal(sessionID, false)
    void fetchAllFor(sessionID)
  }

  const stopListening = deps.data.listen(({ details }) => {
    if (disposed) return
    const type = details?.type
    if (typeof type !== "string" || !type.startsWith("session.")) return
    const sessionID = activeSessionID
    if (!sessionID) return
    if (type.startsWith("session.revert.")) {
      void fetchAllFor(sessionID)
      return
    }
    mergeLocal(sessionID)
  })

  const refresh = () => {
    if (disposed || !activeSessionID) return
    void fetchAllFor(activeSessionID)
  }

  const dispose = () => {
    if (disposed) return
    disposed = true
    stopListening()
    stop()
    subscribers.clear()
  }

  const subscribe = (listener: () => void): (() => void) => {
    if (disposed) return () => {}
    subscribers.add(listener)
    return () => {
      subscribers.delete(listener)
    }
  }

  const nodes = () => [...pool.values()].sort(compareNodes)

  return {
    nodes,
    loading: () => loading,
    count: () => pool.size,
    watch,
    refresh,
    stop,
    dispose,
    subscribe,
  }
}
