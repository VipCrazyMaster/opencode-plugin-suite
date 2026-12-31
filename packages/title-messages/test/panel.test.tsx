/** @jsxImportSource @opentui/solid */
import { describe, expect, test } from "bun:test"
import type { InputRenderable, Renderable, ScrollBoxRenderable } from "@opentui/core"
import type { SessionMessageInfo } from "@opencode/client"
import type { Plugin } from "@opencode/plugin/tui"
import { createTestKeymap } from "@opentui/keymap/testing"
import { Show, createSignal, onCleanup, onMount } from "solid-js"
import type { Accessor } from "solid-js"
import { testRender } from "@opentui/solid"
import { MessagesPanel, PANEL_FOOTER_HINT, PANEL_LIST_MAX_ROWS } from "../src/panel"
import type { UserMessageNode } from "../src/timeline"

interface CommandLike {
  bind?: string | false
  run: (input?: string, event?: unknown) => unknown
}
interface LayerLike {
  mode?: string
  priority?: number
  enabled?: () => boolean
  target?: () => unknown
  commands?: CommandLike[]
}

function makeTheme() {
  const theme: Record<string, any> = {
    text: {
      base: "#ffffff",
      muted: "#aaaaaa",
      faint: "#777777",
      action: { primary: { base: "#101010", focused: "#111111" } },
    },
    background: {
      base: "#202020",
      raised: { base: "#282828", high: "#303030", max: "#383838" },
      action: { primary: { base: "#404040", focused: "#505050" } },
    },
    border: { base: "#606060" },
    hue: { accent: { 100: "#707070", 200: "#808080", 300: "#909090" } },
  }
  theme.surface = () => theme
  return theme
}

interface FakeEnv {
  events: string[]
  dispatched: string[]
  layers: Array<() => LayerLike>
  toasts: Array<{ message: string; variant?: string }>
  onCloseCalls: number
  frameCallbacks: Set<() => void>
}

function makeCtx(opts: { hostMessages?: SessionMessageInfo[]; rowPresent?: (id: string) => boolean } = {}) {
  const env: FakeEnv = {
    events: [],
    dispatched: [],
    layers: [],
    toasts: [],
    onCloseCalls: 0,
    frameCallbacks: new Set(),
  }
  const ctx = {
    theme: makeTheme(),
    renderer: {
      currentFocusedRenderable: null as Renderable | null,
      clearSelection: () => {
        env.events.push("clearSelection")
      },
      requestRender: () => {
        const callbacks = [...env.frameCallbacks]
        env.frameCallbacks.clear()
        for (const callback of callbacks) callback()
      },
      once: (_event: unknown, callback: () => void) => {
        env.frameCallbacks.add(callback)
      },
      off: (_event: unknown, callback: () => void) => {
        env.frameCallbacks.delete(callback)
      },
      root: {
        findDescendantById: (id: string) =>
          opts.rowPresent ? (opts.rowPresent(id) ? { id } : undefined) : { id },
      },
    },
    keymap: {
      layer: (factory: () => LayerLike) => {
        env.layers.push(factory)
      },
      dispatch: (id: string) => {
        env.dispatched.push(id)
        env.events.push(`dispatch:${id}`)
      },
    },
    ui: {
      toast: {
        show: (options: { message: string; variant?: string }) => {
          env.toasts.push(options)
        },
      },
    },
    data: {
      session: {
        message: { list: () => opts.hostMessages ?? [] },
      },
    },
  } as unknown as Plugin.Context
  return { ctx, env }
}

function commandFor(env: FakeEnv, key: string): CommandLike {
  const layer = env.layers[env.layers.length - 1]?.()
  const command = layer?.commands?.find(
    (item) => typeof item.bind === "string" && item.bind.split(",").includes(key),
  )
  if (!command) throw new Error(`No keymap command bound to ${key}`)
  return command
}

const local = (year: number, month: number, day: number, hour: number, minute: number) =>
  new Date(year, month, day, hour, minute, 0, 0).getTime()

function makeNode(id: string, created: number, text: string): UserMessageNode {
  return {
    id,
    created,
    summary: text,
    searchText: text.toLowerCase(),
    navigable: text.trim().length > 0,
  }
}

async function tick(view: Awaited<ReturnType<typeof testRender>>) {
  await Promise.resolve()
  await view.renderOnce()
  await view.flush()
}

async function flushMicrotasks(ticks = 12) {
  for (let i = 0; i < ticks; i++) await Promise.resolve()
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const todayAt = (hour: number, minute: number) => {
  const date = new Date()
  date.setHours(hour, minute, 0, 0)
  return date.getTime()
}

const yesterdayAt = (hour: number, minute: number) => {
  const date = new Date()
  date.setDate(date.getDate() - 1)
  date.setHours(hour, minute, 0, 0)
  return date.getTime()
}

async function renderPanel(params: {
  nodes: Accessor<readonly UserMessageNode[]>
  loading: Accessor<boolean>
  hostMessages?: SessionMessageInfo[]
  rowPresent?: (id: string) => boolean
  width?: number
  height?: number
}) {
  const { ctx, env } = makeCtx({ hostMessages: params.hostMessages, rowPresent: params.rowPresent })
  const view = await testRender(
    () => (
      <MessagesPanel
        ctx={ctx}
        sessionID="ses_1"
        nodes={params.nodes}
        loading={params.loading}
        open={() => true}
        onClose={() => {
          env.onCloseCalls++
        }}
      />
    ),
    { width: params.width ?? 64, height: params.height ?? 32 },
  )
  return { view, env, ctx }
}

describe("MessagesPanel", () => {
  test("renders header, search box, grouped rows, numbers, times and footer hints", async () => {
    const nodes = [
      makeNode("m1", yesterdayAt(11, 30), "alpha old"),
      makeNode("m2", yesterdayAt(12, 45), "beta older"),
      makeNode("m3", todayAt(9, 5), "gamma recent"),
      makeNode("m4", todayAt(10, 15), "delta newest"),
    ]
    const { view } = await renderPanel({ nodes: () => nodes, loading: () => false, width: 72 })
    try {
      await tick(view)
      const frame = view.captureCharFrame()
      expect(frame).toContain("Session Messages")
      expect(frame).toContain("4 messages")
      expect(frame).toContain("Search messages...")
      expect(frame).toContain("Today")
      expect(frame).toContain("Yesterday")
      expect(frame).toContain(PANEL_FOOTER_HINT)
      expect(frame).toContain("↑↓ Select   ↵ Jump   Esc Close")

      const lines = frame.split("\n")
      const rowLine = (text: string) => lines.find((line) => line.includes(text)) ?? ""
      expect(rowLine("delta newest")).toContain("4")
      expect(rowLine("delta newest")).toContain("10:15")
      expect(rowLine("gamma recent")).toContain("3")
      expect(rowLine("gamma recent")).toContain("09:05")
      expect(rowLine("beta older")).toContain("2")
      expect(rowLine("beta older")).toContain("12:45")
      expect(rowLine("alpha old")).toContain("1")
      expect(rowLine("alpha old")).toContain("11:30")
      expect(frame.indexOf("Today")).toBeLessThan(frame.indexOf("Yesterday"))
      expect(frame.indexOf("delta newest")).toBeLessThan(frame.indexOf("alpha old"))
    } finally {
      view.renderer.destroy()
    }
  })

  test("shows loading, empty and no-match states", async () => {
    const loadingView = await renderPanel({ nodes: () => [], loading: () => true })
    try {
      await tick(loadingView.view)
      const frame = loadingView.view.captureCharFrame()
      expect(frame).toContain("Loading session history…")
      expect(frame).not.toContain("No messages")
    } finally {
      loadingView.view.renderer.destroy()
    }

    const emptyView = await renderPanel({ nodes: () => [], loading: () => false })
    try {
      await tick(emptyView.view)
      const frame = emptyView.view.captureCharFrame()
      expect(frame).toContain("No messages")
      expect(frame).toContain("0 messages")
    } finally {
      emptyView.view.renderer.destroy()
    }

    const nodes = [makeNode("m1", todayAt(9, 0), "alpha"), makeNode("m2", todayAt(10, 0), "beta")]
    const noMatchView = await renderPanel({ nodes: () => nodes, loading: () => false })
    try {
      await tick(noMatchView.view)
      await noMatchView.view.mockInput.typeText("zzz")
      await tick(noMatchView.view)
      const frame = noMatchView.view.captureCharFrame()
      expect(frame).toContain("No matching messages")
      expect(frame).toContain("2 messages")
      expect(frame).not.toContain("alpha")
    } finally {
      noMatchView.view.renderer.destroy()
    }
  })

  test("typing filters case-insensitively, resets selection and Enter jumps without closing", async () => {
    const today = todayAt(10, 0)
    const yesterday = yesterdayAt(10, 0)
    const hostMessages: SessionMessageInfo[] = [
      { id: "m1", type: "user", text: "Alpha old", time: { created: yesterday } },
      { id: "m2", type: "user", text: "Beta newest", time: { created: today } },
    ]
    const nodes = [makeNode("m1", yesterday, "Alpha old"), makeNode("m2", today, "Beta newest")]
    const { view, env } = await renderPanel({ nodes: () => nodes, loading: () => false, hostMessages })
    try {
      await tick(view)
      commandFor(env, "down").run()
      await tick(view)
      await view.mockInput.typeText("a")
      await tick(view)
      const filtered = view.captureCharFrame()
      expect(filtered).toContain("Beta newest")
      expect(filtered).toContain("Alpha old")
      expect(filtered).toContain("2 messages")

      // Selection reset to the top row (m2, newest): only last_user is dispatched.
      commandFor(env, "return").run()
      await flushMicrotasks()
      expect(env.dispatched).toEqual(["session.messages_last_user"])
      expect(env.onCloseCalls).toBe(0)
      expect(env.events).not.toContain("clearSelection")
      expect(env.frameCallbacks.size).toBeLessThanOrEqual(1)

      await tick(view)
      const stillOpen = view.captureCharFrame()
      expect(stillOpen).toContain("Session Messages")
      expect(stillOpen).toContain("Beta newest")
    } finally {
      view.renderer.destroy()
    }
  })

  test("search is case-insensitive and Enter jumps to the filtered top row while keeping the panel open", async () => {
    const today = todayAt(10, 0)
    const yesterday = yesterdayAt(10, 0)
    const hostMessages: SessionMessageInfo[] = [
      { id: "m1", type: "user", text: "Alpha old", time: { created: yesterday } },
      { id: "m2", type: "user", text: "Beta newest", time: { created: today } },
    ]
    const nodes = [makeNode("m1", yesterday, "Alpha old"), makeNode("m2", today, "Beta newest")]
    const { view, env } = await renderPanel({ nodes: () => nodes, loading: () => false, hostMessages })
    try {
      await tick(view)
      await view.mockInput.typeText("ALPHA")
      await tick(view)
      const frame = view.captureCharFrame()
      expect(frame).toContain("Alpha old")
      expect(frame).not.toContain("Beta newest")
      expect(frame).toContain("2 messages")

      commandFor(env, "return").run()
      await flushMicrotasks()
      expect(env.onCloseCalls).toBe(0)
      expect(env.dispatched).toEqual([
        "session.messages_last_user",
        "session.message.user.previous",
      ])
      expect(env.toasts).toEqual([])
    } finally {
      view.renderer.destroy()
    }
  })

  test("escape closes the panel without jumping", async () => {
    const { view, env } = await renderPanel({ nodes: () => [], loading: () => false })
    try {
      await tick(view)
      commandFor(env, "escape").run()
      expect(env.onCloseCalls).toBe(1)
      expect(env.dispatched).toEqual([])
      expect(env.events).toEqual([])
    } finally {
      view.renderer.destroy()
    }
  })

  test("keymap targets only the search input and bindings compile with the host parser", async () => {
    const { view, env } = await renderPanel({ nodes: () => [], loading: () => false })
    try {
      await tick(view)
      const layer = env.layers[env.layers.length - 1]!()
      expect(layer.mode).toBe("global")
      expect(layer.priority).toBe(10)
      expect(layer.enabled?.()).toBe(true)
      const target = layer.target?.() as { id?: string } | undefined
      expect(target?.id).toBe("title-messages.search")

      const bindings = (layer.commands ?? []).flatMap((command) =>
        typeof command.bind === "string" ? [{ key: command.bind, cmd: () => true }] : [],
      )
      // No plain-letter binds: the search input keeps receiving typing.
      expect(bindings.map((item) => item.key)).toEqual([
        "escape",
        "up,ctrl+p",
        "down,ctrl+n",
        "home",
        "end",
        "pageup",
        "pagedown",
        "return",
      ])

      const harness = createTestKeymap({ defaultKeys: true })
      try {
        const dispose = harness.keymap.registerLayer({ priority: 10, bindings })
        expect(harness.diagnostics.errors).toEqual([])
        expect(harness.diagnostics.warnings).toEqual([])
        dispose()
      } finally {
        harness.cleanup()
      }
    } finally {
      view.renderer.destroy()
    }
  })

  test("caps list height and scrolls the selected row into view", async () => {
    const nodes = Array.from({ length: 15 }, (_, index) =>
      makeNode(`m${index + 1}`, todayAt(9, index), `row ${index + 1}`),
    )
    const { view, env } = await renderPanel({
      nodes: () => nodes,
      loading: () => false,
      width: 64,
      height: 30,
    })
    try {
      await tick(view)
      await tick(view)
      const list = view.renderer.root.findDescendantById("title-messages.list") as ScrollBoxRenderable | undefined
      expect(list).toBeDefined()
      expect(list!.height).toBe(PANEL_LIST_MAX_ROWS)
      expect(list!.scrollTop).toBe(0)

      commandFor(env, "end").run()
      await tick(view)
      await tick(view)
      expect(list!.scrollTop).toBeGreaterThan(0)

      commandFor(env, "home").run()
      await tick(view)
      await tick(view)
      expect(list!.scrollTop).toBe(0)
    } finally {
      view.renderer.destroy()
    }
  })

  test("mouse click on a row selects and jumps without closing", async () => {
    const created = todayAt(9, 0)
    const hostMessages: SessionMessageInfo[] = [
      { id: "m1", type: "user", text: "alpha", time: { created } },
      { id: "m2", type: "user", text: "beta", time: { created: created + 60_000 } },
      { id: "m3", type: "user", text: "gamma", time: { created: created + 120_000 } },
    ]
    const nodes = [
      makeNode("m1", created, "alpha"),
      makeNode("m2", created + 60_000, "beta"),
      makeNode("m3", created + 120_000, "gamma"),
    ]
    const { view, env } = await renderPanel({ nodes: () => nodes, loading: () => false, hostMessages })
    try {
      await tick(view)
      await tick(view)
      const row = view.renderer.root.findDescendantById("title-messages.row.m2") as
        | { x: number; y: number; width: number; height: number }
        | undefined
      expect(row).toBeDefined()
      await view.mockMouse.click(Math.floor(row!.x + row!.width / 2), Math.floor(row!.y + row!.height / 2))
      await flushMicrotasks()
      await tick(view)
      expect(env.onCloseCalls).toBe(0)
      expect(env.dispatched).toEqual([
        "session.messages_last_user",
        "session.message.user.previous",
      ])
    } finally {
      view.renderer.destroy()
    }
  })

  test("focuses the search input on open and restores the previous focus on close", async () => {
    const { ctx: fakeCtx, env } = makeCtx({ hostMessages: [] })
    let real: Awaited<ReturnType<typeof testRender>>["renderer"] | undefined
    const ctx = {
      ...fakeCtx,
      renderer: {
        get currentFocusedRenderable() {
          return real?.currentFocusedRenderable ?? null
        },
        clearSelection: () => real?.clearSelection(),
        requestRender: () => real?.requestRender(),
        once: (event: unknown, callback: () => void) => real?.once(event as never, callback as never),
        off: (event: unknown, callback: () => void) => real?.off(event as never, callback as never),
        get root() {
          return real!.root
        },
      },
    } as unknown as Plugin.Context

    let previous: InputRenderable | undefined
    function Harness() {
      const [open, setOpen] = createSignal(false)
      let focusTimer: ReturnType<typeof setTimeout> | undefined
      let openTimer: ReturnType<typeof setTimeout> | undefined
      onMount(() => {
        focusTimer = setTimeout(() => {
          if (previous && !previous.isDestroyed) previous.focus()
          openTimer = setTimeout(() => setOpen(true), 5)
        }, 5)
      })
      onCleanup(() => {
        if (focusTimer) clearTimeout(focusTimer)
        if (openTimer) clearTimeout(openTimer)
      })
      return (
        <box flexDirection="column" width="100%">
          <input id="previous-focus" ref={(value) => (previous = value)} />
          <Show when={open()}>
            <MessagesPanel
              ctx={ctx}
              sessionID="ses_1"
              nodes={() => []}
              loading={() => false}
              open={open}
              onClose={() => setOpen(false)}
            />
          </Show>
        </box>
      )
    }

    const view = await testRender(() => <Harness />, { width: 64, height: 20 })
    real = view.renderer
    try {
      await sleep(30)
      await tick(view)
      expect(view.renderer.currentFocusedRenderable?.id).toBe("title-messages.search")

      commandFor(env, "escape").run()
      await sleep(25)
      await tick(view)
      expect(view.renderer.currentFocusedRenderable?.id).toBe("previous-focus")
    } finally {
      view.renderer.destroy()
    }
  })
})
