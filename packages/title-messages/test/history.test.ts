import { describe, expect, test } from "bun:test"
import type {
  MessageListInput,
  OpenCodeEvent,
  PromptFileAttachment,
  SessionMessageInfo,
  SessionMessageUser,
  SessionMessagesResponse,
} from "@opencode/client"
import {
  createHistoryStore,
  fetchAllUserMessages,
  type HistoryClient,
  type HistoryDataSource,
  type HistoryFetchResult,
} from "../src/history"
import { toNode, type UserMessageNode } from "../src/timeline"

const attachment = (): PromptFileAttachment => ({
  data: "",
  mime: "text/plain",
  source: { type: "inline" },
})

const user = (id: string, text: string, created: number, files?: PromptFileAttachment[]): SessionMessageUser => ({
  id,
  type: "user",
  text,
  time: { created },
  ...(files ? { files } : {}),
})

const assistant = (id: string, created: number): SessionMessageInfo =>
  ({ id, type: "assistant", time: { created }, content: [] }) as unknown as SessionMessageInfo

const page = (data: SessionMessageInfo[], next?: string): SessionMessagesResponse =>
  next === undefined ? { data, cursor: {} } : { data, cursor: { next } }

function makeFetchClient(options: {
  pages: Record<string, SessionMessagesResponse>
  rejectType?: boolean
  alwaysFail?: boolean
}) {
  const calls: MessageListInput[] = []
  const client: HistoryClient = {
    message: {
      async list(input) {
        calls.push({ ...input })
        if (options.alwaysFail) throw new Error("network down")
        if (input.cursor && (input.order !== undefined || input.type !== undefined)) {
          throw new Error("cursor cannot be combined with order or type")
        }
        if (options.rejectType && input.type !== undefined) throw new Error("unsupported type")
        const key = input.cursor ?? "first"
        const response = options.pages[key]
        if (!response) throw new Error(`unexpected page ${key}`)
        return response
      },
    },
  }
  return { client, calls }
}

const flush = async (ticks = 8) => {
  for (let i = 0; i < ticks; i++) await Promise.resolve()
}

describe("fetchAllUserMessages", () => {
  test("first page requests user messages desc; cursor pages send only sessionID/limit/cursor", async () => {
    const u1 = user("m1", "one", 10)
    const u2 = user("m2", "two", 20)
    const u3 = user("m3", "", 30, [attachment()])
    const { client, calls } = makeFetchClient({
      pages: {
        first: page([u3, u2], "c1"),
        c1: page([u1]),
      },
    })
    const result = await fetchAllUserMessages(client, "ses_1")
    expect(result.complete).toBe(true)
    expect(result.nodes.map((node) => node.id)).toEqual(["m1", "m2", "m3"])
    expect(result.nodes[2]?.summary).toBe("[attachment ×1]")
    expect(result.nodes[2]?.navigable).toBe(false)

    expect(calls.length).toBe(2)
    expect(calls[0]).toEqual({ sessionID: "ses_1", limit: 200, order: "desc", type: "user" })
    expect(calls[1]).toEqual({ sessionID: "ses_1", limit: 200, cursor: "c1" })
    expect(Object.keys(calls[1]!).sort()).toEqual(["cursor", "limit", "sessionID"])
  })

  test("falls back without type on rejected hosts and filters user messages locally", async () => {
    const u0 = user("m0", "zero", 1)
    const u1 = user("m1", "one", 2)
    const u2 = user("m2", "two", 3)
    const { client, calls } = makeFetchClient({
      rejectType: true,
      pages: {
        first: page([u2, assistant("a2", 30), u1, assistant("a1", 20)], "c1"),
        c1: page([u0, assistant("a0", 0)]),
      },
    })
    const result = await fetchAllUserMessages(client, "ses_1")
    expect(result.complete).toBe(true)
    expect(result.nodes.map((node) => node.id)).toEqual(["m0", "m1", "m2"])

    expect(calls.length).toBe(3)
    expect(calls[0]).toEqual({ sessionID: "ses_1", limit: 200, order: "desc", type: "user" })
    expect(calls[1]).toEqual({ sessionID: "ses_1", limit: 200, order: "desc" })
    expect("type" in calls[1]!).toBe(false)
    expect(calls[2]).toEqual({ sessionID: "ses_1", limit: 200, cursor: "c1" })
  })

  test("stops when a page contains no fresh messages even if a cursor repeats", async () => {
    const u1 = user("m1", "one", 1)
    const { client, calls } = makeFetchClient({
      pages: {
        first: page([u1], "c1"),
        c1: page([u1], "c2"),
        c2: page([u1]),
      },
    })
    const result = await fetchAllUserMessages(client, "ses_1")
    expect(result.complete).toBe(false)
    expect(result.nodes.map((node) => node.id)).toEqual(["m1"])
    expect(calls.length).toBe(2)
  })

  test("stops at maxPages without marking the result complete", async () => {
    const u1 = user("m1", "one", 1)
    const { client, calls } = makeFetchClient({
      pages: {
        first: page([u1], "c1"),
        c1: page([user("m2", "two", 2)]),
      },
    })
    const result = await fetchAllUserMessages(client, "ses_1", { maxPages: 1 })
    expect(result.complete).toBe(false)
    expect(result.nodes.map((node) => node.id)).toEqual(["m1"])
    expect(calls.length).toBe(1)
  })

  test("uses the requested page size", async () => {
    const { client, calls } = makeFetchClient({ pages: { first: page([user("m1", "one", 1)]) } })
    await fetchAllUserMessages(client, "ses_1", { pageSize: 50 })
    expect(calls[0]).toEqual({ sessionID: "ses_1", limit: 50, order: "desc", type: "user" })
  })

  test("returns an empty incomplete result on request errors without throwing", async () => {
    const { client, calls } = makeFetchClient({ pages: {}, alwaysFail: true })
    const result = await fetchAllUserMessages(client, "ses_1")
    expect(result).toEqual({ nodes: [], complete: false })
    expect(calls.length).toBe(2)
  })

  test("makes no requests when the signal is already aborted", async () => {
    const { client, calls } = makeFetchClient({ pages: { first: page([user("m1", "one", 1)]) } })
    const controller = new AbortController()
    controller.abort()
    const result = await fetchAllUserMessages(client, "ses_1", { signal: controller.signal })
    expect(result).toEqual({ nodes: [], complete: false })
    expect(calls.length).toBe(0)
  })
})

function makeDataSource(sessions: Record<string, SessionMessageInfo[]>) {
  const listeners = new Set<(event: { details: OpenCodeEvent }) => void>()
  const data: HistoryDataSource = {
    listen(handler) {
      listeners.add(handler)
      return () => {
        listeners.delete(handler)
      }
    },
    session: {
      message: {
        list: (sessionID) => sessions[sessionID] ?? [],
      },
    },
  }
  const emit = (type: string) => {
    for (const listener of [...listeners]) listener({ details: { type } as OpenCodeEvent })
  }
  return { data, listeners, emit }
}

const nodeOf = (message: SessionMessageUser): UserMessageNode => toNode(message)

describe("createHistoryStore", () => {
  test("loads server history, merges live local events, refetches on revert and local drops", async () => {
    const u1 = user("m1", "one", 1)
    const u2 = user("m2", "two", 2)
    const u3 = user("m3", "three", 3)
    const u4 = user("m4", "four", 4)
    const sessions: Record<string, SessionMessageInfo[]> = { ses_1: [u1] }
    const { data, listeners, emit } = makeDataSource(sessions)
    const serverNodes: Record<string, UserMessageNode[]> = { ses_1: [u1, u2, u3].map(nodeOf) }
    const fetchCalls: string[] = []
    const store = createHistoryStore({
      client: {} as HistoryClient,
      data,
      fetchAll: async (_client, sessionID) => {
        fetchCalls.push(sessionID)
        return { nodes: serverNodes[sessionID] ?? [], complete: true }
      },
    })

    // Local cache is visible right away; the full server history replaces/augments it.
    store.watch("ses_1")
    expect(store.loading()).toBe(true)
    expect(store.count()).toBe(1)
    await flush()
    expect(store.loading()).toBe(false)
    expect(store.nodes().map((node) => node.id)).toEqual(["m1", "m2", "m3"])
    expect(store.count()).toBe(3)
    expect(fetchCalls).toEqual(["ses_1"])

    // Live session event: merge new local user messages without refetching.
    sessions.ses_1 = [u1, u2, u3, u4]
    emit("session.message.created")
    expect(store.nodes().map((node) => node.id)).toEqual(["m1", "m2", "m3", "m4"])
    expect(fetchCalls).toEqual(["ses_1"])

    // Unrelated session events do not refetch.
    emit("session.tool.updated")
    expect(fetchCalls).toEqual(["ses_1"])

    // Revert always refetches the authoritative server history.
    serverNodes.ses_1 = [u1, u2, u3].map(nodeOf)
    sessions.ses_1 = [u1, u2, u3]
    emit("session.revert.committed")
    await flush()
    expect(fetchCalls).toEqual(["ses_1", "ses_1"])
    expect(store.nodes().map((node) => node.id)).toEqual(["m1", "m2", "m3"])

    // A decreasing local user count also triggers a refetch.
    sessions.ses_1 = [u1]
    emit("session.message.deleted")
    await flush()
    expect(fetchCalls).toEqual(["ses_1", "ses_1", "ses_1"])
    expect(store.count()).toBe(3)

    // Non-session events and other event listeners are ignored.
    emit("server.connected")
    expect(fetchCalls.length).toBe(3)

    store.dispose()
    expect(listeners.size).toBe(0)
  })

  test("session switch aborts the old fetch, resets the pool and ignores late results", async () => {
    const u1 = user("m1", "one", 1)
    const u2 = user("m2", "two", 2)
    const { data } = makeDataSource({ ses_1: [], ses_2: [] })
    const pending: Array<{
      sessionID: string
      signal?: AbortSignal
      resolve: (result: HistoryFetchResult) => void
    }> = []
    const store = createHistoryStore({
      client: {} as HistoryClient,
      data,
      fetchAll: (_client, sessionID, options) =>
        new Promise<HistoryFetchResult>((resolve) => {
          pending.push({ sessionID, signal: options?.signal, resolve })
        }),
    })

    store.watch("ses_1")
    expect(store.loading()).toBe(true)
    expect(pending.length).toBe(1)
    expect(pending[0]?.sessionID).toBe("ses_1")
    expect(pending[0]?.signal?.aborted).toBe(false)

    store.watch("ses_2")
    expect(pending[0]?.signal?.aborted).toBe(true)
    expect(pending.length).toBe(2)
    expect(pending[1]?.sessionID).toBe("ses_2")
    expect(pending[1]?.signal?.aborted).toBe(false)
    expect(store.loading()).toBe(true)
    expect(store.count()).toBe(0)

    // The aborted session's late result must be ignored.
    pending[0]?.resolve({ nodes: [nodeOf(u1)], complete: true })
    await flush()
    expect(store.count()).toBe(0)
    expect(store.loading()).toBe(true)

    // The active session result applies normally.
    pending[1]?.resolve({ nodes: [nodeOf(u2)], complete: true })
    await flush()
    expect(store.loading()).toBe(false)
    expect(store.nodes().map((node) => node.id)).toEqual(["m2"])

    // Same-session watch is a no-op.
    store.watch("ses_2")
    expect(pending.length).toBe(2)
    expect(store.nodes().map((node) => node.id)).toEqual(["m2"])

    store.dispose()
  })

  test("stop clears the pool but allows watching again; dispose is terminal", async () => {
    const u1 = user("m1", "one", 1)
    const { data, listeners } = makeDataSource({ ses_1: [u1] })
    let fetches = 0
    const store = createHistoryStore({
      client: {} as HistoryClient,
      data,
      fetchAll: async () => {
        fetches++
        return { nodes: [nodeOf(u1)], complete: true }
      },
    })

    store.watch("ses_1")
    await flush()
    expect(store.count()).toBe(1)

    store.stop()
    expect(store.count()).toBe(0)
    expect(store.loading()).toBe(false)
    expect(listeners.size).toBe(1)

    store.watch("ses_1")
    await flush()
    expect(fetches).toBe(2)
    expect(store.count()).toBe(1)

    store.dispose()
    expect(listeners.size).toBe(0)
    expect(store.count()).toBe(0)
    store.watch("ses_1")
    await flush()
    expect(fetches).toBe(2)
  })

  test("queues a refetch requested while another fetch is in flight", async () => {
    const u1 = user("m1", "one", 1)
    const u2 = user("m2", "two", 2)
    const { data, emit } = makeDataSource({ ses_1: [] })
    let release: ((result: HistoryFetchResult) => void) | undefined
    let fetches = 0
    const store = createHistoryStore({
      client: {} as HistoryClient,
      data,
      fetchAll: (_client, _sessionID, options) => {
        fetches++
        if (fetches === 1) {
          return new Promise<HistoryFetchResult>((resolve) => {
            release = resolve
          })
        }
        return Promise.resolve({ nodes: [nodeOf(u1), nodeOf(u2)], complete: true })
      },
    })

    store.watch("ses_1")
    emit("session.revert.committed")
    expect(fetches).toBe(1)
    expect(store.loading()).toBe(true)

    release?.({ nodes: [nodeOf(u1)], complete: true })
    await flush()
    expect(fetches).toBe(2)
    expect(store.nodes().map((node) => node.id)).toEqual(["m1", "m2"])
    expect(store.loading()).toBe(false)
    store.dispose()
  })

  test("subscribe notifies when loading starts/completes and when data arrives", async () => {
    const u1 = user("m1", "one", 1)
    const { data } = makeDataSource({ ses_1: [] })
    let release!: (result: HistoryFetchResult) => void
    const store = createHistoryStore({
      client: {} as HistoryClient,
      data,
      fetchAll: () => new Promise<HistoryFetchResult>((resolve) => {
        release = resolve
      }),
    })

    const seen: Array<{ loading: boolean; count: number }> = []
    const unsubscribe = store.subscribe(() => {
      seen.push({ loading: store.loading(), count: store.count() })
    })

    store.watch("ses_1")
    expect(seen).toEqual([{ loading: true, count: 0 }])

    release({ nodes: [nodeOf(u1)], complete: true })
    await flush()
    expect(seen.at(-1)).toEqual({ loading: false, count: 1 })
    expect(seen.some((state) => state.loading && state.count === 1)).toBe(true)
    expect(seen.some((state) => !state.loading && state.count === 1)).toBe(true)

    // Unsubscribing stops further notifications while the store keeps working.
    unsubscribe()
    const before = seen.length
    store.stop()
    expect(seen.length).toBe(before)
    expect(store.count()).toBe(0)
    store.dispose()
  })
})
