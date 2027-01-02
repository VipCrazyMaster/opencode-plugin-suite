/** @jsxImportSource @opentui/solid */
import { describe, expect, test } from "bun:test"
import type { MessageListInput, OpenCodeEvent, SessionMessageInfo, SessionMessageUser } from "@opencode/client"
import type { Plugin } from "@opencode/plugin/tui"
import { Show, createSignal } from "solid-js"
import { testRender } from "@opentui/solid"
import { HISTORY_ICON_GLYPH } from "../src/history-icon"
import { MessagesTitleEntry } from "../src/sidebar"

const { default: plugin } = await import("../tui")

interface CommandLike {
  id?: string
  title?: string
  bind?: string | false
  palette?: true
  slash?: { name: string }
  run: () => unknown
}
interface LayerLike {
  mode?: string
  priority?: number
  enabled?: () => boolean
  target?: () => unknown
  commands?: CommandLike[]
}
interface SlotClaimLike {
  before?: string
  prepend?: string
  append?: string
  render: (input: { sessionID: string }) => unknown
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

interface PluginEnv {
  events: string[]
  dispatched: string[]
  listCalls: MessageListInput[]
  layers: Array<() => LayerLike>
  slots: SlotClaimLike[]
  slotRemoved: number
  toasts: Array<{ message: string; variant?: string }>
  frameCallbacks: Set<() => void>
  route: { type: "home" } | { type: "session"; sessionID: string }
}

type ListResult = { data: SessionMessageInfo[]; cursor: Record<string, never> }

function makePluginCtx(
  options: {
    route?: PluginEnv["route"]
    titles?: Record<string, string | undefined>
    serverMessages?: SessionMessageUser[]
    serverMessagesBySession?: Record<string, SessionMessageUser[]>
    localMessagesBySession?: Record<string, SessionMessageInfo[]>
    listImpl?: (input: MessageListInput) => Promise<ListResult>
    dispatchImpl?: (id: string) => void
  } = {},
) {
  const env: PluginEnv = {
    events: [],
    dispatched: [],
    listCalls: [],
    layers: [],
    slots: [],
    slotRemoved: 0,
    toasts: [],
    frameCallbacks: new Set(),
    route: options.route ?? { type: "session", sessionID: "ses_1" },
  }
  const listeners = new Set<(event: { details: OpenCodeEvent }) => void>()
  const titles = options.titles ?? { ses_1: "Fix the widget" }
  const messages = options.localMessagesBySession ?? {}
  const ctx = {
    options: {},
    location: undefined,
    theme: makeTheme(),
    themeMode: "dark",
    renderer: {
      currentFocusedRenderable: null,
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
        findDescendantById: (id: string) => ({ id }),
      },
    },
    client: {
      message: {
        list: async (input: MessageListInput) => {
          env.listCalls.push({ ...input })
          if (options.listImpl) return options.listImpl(input)
          return {
            data: options.serverMessagesBySession?.[input.sessionID] ?? options.serverMessages ?? [],
            cursor: {},
          }
        },
      },
    },
    data: {
      listen: (handler: (event: { details: OpenCodeEvent }) => void) => {
        listeners.add(handler)
        return () => {
          listeners.delete(handler)
        }
      },
      session: {
        get: (sessionID: string) =>
          sessionID ? { id: sessionID, title: titles[sessionID] } : undefined,
        message: {
          list: (sessionID: string) => messages[sessionID] ?? [],
        },
      },
    },
    keymap: {
      layer: (factory: () => LayerLike) => {
        env.layers.push(factory)
      },
      dispatch: (id: string) => {
        env.dispatched.push(id)
        env.events.push(`dispatch:${id}`)
        options.dispatchImpl?.(id)
      },
    },
    ui: {
      toast: {
        show: (value: { message: string; variant?: string }) => {
          env.toasts.push(value)
        },
      },
      router: {
        current: () => env.route,
      },
      slot: (claim: SlotClaimLike) => {
        env.slots.push(claim)
        return () => {
          env.slotRemoved++
        }
      },
    },
  } as unknown as Plugin.Context
  return { ctx, env, listeners }
}

async function tick(view: Awaited<ReturnType<typeof testRender>>) {
  await Promise.resolve()
  await view.renderOnce()
  await view.flush()
}

async function tickTwice(view: Awaited<ReturnType<typeof testRender>>) {
  await tick(view)
  await tick(view)
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Waits past the 220ms expand/collapse tween plus the 160ms press glow pulse. */
async function settle(view: Awaited<ReturnType<typeof testRender>>, ms = 320) {
  await sleep(ms)
  await tickTwice(view)
}

function commandFor(env: PluginEnv, key: string): CommandLike {
  const layer = env.layers[env.layers.length - 1]?.()
  const command = layer?.commands?.find(
    (item) => typeof item.bind === "string" && item.bind.split(",").includes(key),
  )
  if (!command) throw new Error(`No keymap command bound to ${key}`)
  return command
}

const user = (id: string, text: string, created: number): SessionMessageUser => ({
  id,
  type: "user",
  text,
  time: { created },
})

const collapsedLabel = (count: number) => `${count} ${HISTORY_ICON_GLYPH}`

function clockNode(view: Awaited<ReturnType<typeof testRender>>) {
  const node = view.renderer.root.findDescendantById("title-messages.clock") as
    | {
        x: number
        y: number
        width: number
        height: number
        backgroundColor: { toInts(): [number, number, number, number] }
        getChildren(): Array<{ plainText?: string }>
      }
    | undefined
  if (!node) throw new Error("clock node not found")
  return node
}

function clockIconNode(view: Awaited<ReturnType<typeof testRender>>) {
  const node = view.renderer.root.findDescendantById("title-messages.clock-icon") as
    | {
        x: number
        y: number
        width: number
        height: number
        backgroundColor: { toInts(): [number, number, number, number] }
      }
    | undefined
  if (!node) throw new Error("clock icon node not found")
  return node
}

function textNodeById(view: Awaited<ReturnType<typeof testRender>>, id: string) {
  const node = view.renderer.root.findDescendantById(id) as
    | {
        plainText?: string
        x: number
        y: number
        width: number
        fg: { toInts(): [number, number, number, number] }
      }
    | undefined
  if (!node) throw new Error(`text node ${id} not found`)
  return node
}

/**
 * Collects visible non-blank text descendants; opentui-solid inserts hidden layout-slot wrappers
 * around dynamic JSX. Blank count placeholders are excluded here and checked via `expectBlankCount`.
 */
function clockTexts(view: Awaited<ReturnType<typeof testRender>>) {
  const out: string[] = []
  const visit = (child: any) => {
    if (!child || child.visible === false || child.isDestroyed) return
    if (typeof child.plainText === "string" && child.plainText.trim().length > 0) out.push(child.plainText)
    if (typeof child.getChildren === "function") {
      for (const nested of child.getChildren()) visit(nested)
    }
  }
  for (const child of clockNode(view).getChildren()) visit(child)
  return out
}

/** Asserts the mounted count node holds `columns` blank cells on screen and paints in its own slot. */
function expectBlankCount(view: Awaited<ReturnType<typeof testRender>>, columns: number) {
  const count = textNodeById(view, "title-messages.clock-count")
  expect(count.plainText).toBe(" ".repeat(columns))
  expect(count.width).toBe(columns)
  const lines = view.captureCharFrame().split("\n")
  const line = (lines[Math.floor(count.y)] ?? "").padEnd(count.x + count.width, " ")
  expect(line.slice(count.x, count.x + count.width)).toBe(" ".repeat(columns))
  expect(count.fg.toInts()).not.toEqual([40, 40, 40, 255])
}

async function clickClock(view: Awaited<ReturnType<typeof testRender>>) {
  const clock = clockNode(view)
  await view.mockMouse.click(Math.floor(clock.x + clock.width / 2), Math.floor(clock.y))
}

describe("title-messages plugin", () => {
  test("registers the sidebar entry, global toggle command and slash command without a default keybind", () => {
    const { ctx, env, listeners } = makePluginCtx()
    const cleanup = plugin.setup(ctx)

    expect(plugin.id).toBe("title-messages")
    expect(env.slots.length).toBe(1)
    expect(env.slots[0]?.before).toBe("sidebar.content")
    expect(env.slots[0]?.prepend).toBeUndefined()
    expect(env.slots[0]?.append).toBeUndefined()
    expect(typeof env.slots[0]?.render).toBe("function")

    expect(env.layers.length).toBe(1)
    const layer = env.layers[0]!()
    expect(layer.mode).toBe("global")
    expect(layer.commands?.length).toBe(1)
    const command = layer.commands![0]!
    expect(command.id).toBe("title-messages.open")
    expect(command.title).toBe("Session Messages")
    expect(command.palette).toBe(true)
    expect(command.slash).toEqual({ name: "session-messages" })
    expect(command.bind).toBeUndefined()

    if (typeof cleanup === "function") cleanup()
    expect(env.slotRemoved).toBe(1)
    expect(listeners.size).toBe(0)
    expect(env.events).toEqual([])
  })

  test("command toggles the inline panel for the current session route", async () => {
    const created = new Date(2026, 11, 30, 9, 0, 0, 0).getTime()
    const alpha = user("m1", "alpha old", created)
    const beta = user("m2", "beta newest", created + 60_000)
    const { ctx, env, listeners } = makePluginCtx({
      serverMessages: [alpha, beta],
      localMessagesBySession: { ses_1: [alpha, beta] },
    })
    const cleanup = plugin.setup(ctx)
    const render = env.slots[0]!.render
    const command = env.layers[0]!().commands![0]!

    const view = await testRender(() => render({ sessionID: "ses_1" }) as never, {
      width: 56,
      height: 24,
    })
    try {
      await tickTwice(view)
      const collapsed = view.captureCharFrame()
      expect(collapsed).toContain("Fix the widget")
      expect(collapsed).toContain(collapsedLabel(2))
      expect(clockTexts(view)).toEqual(["2", HISTORY_ICON_GLYPH])
      expect(clockIconNode(view).backgroundColor.toInts()).toEqual([40, 40, 40, 255])
      expect(collapsed).not.toContain("↻")
      expect(collapsed).not.toContain("Search messages...")
      expect(collapsed).not.toContain("Session Messages")

      command.run()
      await settle(view)
      const expanded = view.captureCharFrame()
      // Count stays mounted in its layout slot as blank cells; only the icon gets the active fill.
      expect(clockTexts(view)).toEqual([HISTORY_ICON_GLYPH])
      expectBlankCount(view, 1)
      expect(clockIconNode(view).backgroundColor.toInts()).toEqual([56, 56, 56, 255])
      expect(clockNode(view).backgroundColor.toInts()[3]).toBe(0)
      expect(expanded).toContain("2 messages")
      expect(expanded).toContain("Session Messages")
      expect(expanded).toContain("Search messages...")
      expect(expanded).toContain("alpha old")
      expect(expanded).toContain("beta newest")

      command.run()
      await settle(view)
      const collapsedAgain = view.captureCharFrame()
      expect(collapsedAgain).not.toContain("Search messages...")
      expect(collapsedAgain).toContain("Fix the widget")
      expect(collapsedAgain).toContain(collapsedLabel(2))
      expect(clockTexts(view)).toEqual(["2", HISTORY_ICON_GLYPH])
      expect(clockIconNode(view).backgroundColor.toInts()).toEqual([40, 40, 40, 255])
      expect(clockNode(view).backgroundColor.toInts()[3]).toBe(0)

      // No renderer selection clearing or host dialog calls are involved.
      expect(env.events).toEqual([])
      expect(env.toasts).toEqual([])
    } finally {
      view.renderer.destroy()
      if (typeof cleanup === "function") cleanup()
    }
    expect(env.slotRemoved).toBe(1)
    expect(listeners.size).toBe(0)
    expect(env.events).toEqual([])
  })

  test("command shows a toast instead of toggling when no session route is active", () => {
    const { ctx, env } = makePluginCtx({ route: { type: "home" } })
    const cleanup = plugin.setup(ctx)
    const command = env.layers[0]!().commands![0]!

    command.run()

    expect(env.toasts).toEqual([{ message: "Open a session to view its messages" }])
    expect(env.events).toEqual([])

    if (typeof cleanup === "function") cleanup()
  })

  test("cleanup closes an open panel, removes the slot and unmounting disposes the sidebar store", async () => {
    const { ctx, env, listeners } = makePluginCtx()
    const cleanup = plugin.setup(ctx)
    const render = env.slots[0]!.render

    const view = await testRender(() => render({ sessionID: "ses_1" }) as never, {
      width: 48,
      height: 20,
    })
    try {
      await tickTwice(view)
      // The per-sidebar store subscribes only once the entry is mounted.
      expect(listeners.size).toBe(1)
      env.layers[0]!().commands![0]!.run()
      await settle(view)
      expect(view.captureCharFrame()).toContain("Search messages...")
      if (typeof cleanup === "function") cleanup()
      expect(env.slotRemoved).toBe(1)
      expect(env.events).toEqual([])
      await settle(view)
      expect(view.captureCharFrame()).not.toContain("Search messages...")
    } finally {
      view.renderer.destroy()
      if (typeof cleanup === "function") cleanup()
    }
    await Promise.resolve()
    expect(listeners.size).toBe(0)
  })

  test("sidebar entry is collapsed by default with title at column 0 and 24 ◷ label", async () => {
    const created = new Date(2026, 11, 30, 9, 0, 0, 0).getTime()
    const many = Array.from({ length: 24 }, (_, index) => user(`m${index + 1}`, `message ${index + 1}`, created + index))
    const { ctx, env } = makePluginCtx({
      titles: { ses_1: "Fix the widget" },
      serverMessages: many,
      localMessagesBySession: { ses_1: many },
    })
    const cleanup = plugin.setup(ctx)
    const render = env.slots[0]!.render
    const view = await testRender(() => render({ sessionID: "ses_1" }) as never, {
      width: 48,
      height: 4,
    })
    try {
      await tickTwice(view)
      const frame = view.captureCharFrame()
      const firstLine = frame.split("\n")[0] ?? ""
      // No left padding on the title row: the title starts at column 0.
      expect(firstLine.startsWith("Fix the widget")).toBe(true)
      // The live count sits left of the icon in the collapsed clock control.
      expect(firstLine).toContain(collapsedLabel(24))
      expect(clockTexts(view)).toEqual(["24", HISTORY_ICON_GLYPH])
      expect(frame).not.toContain("↻")
      expect(frame).not.toContain("Search messages...")
      expect(frame).not.toContain("Session Messages")
    } finally {
      view.renderer.destroy()
      if (typeof cleanup === "function") cleanup()
    }
  })

  test("clicking the clock toggles the inline dropdown and clicking the header row also toggles", async () => {
    const created = new Date(2026, 11, 30, 9, 0, 0, 0).getTime()
    const alpha = user("m1", "alpha old", created)
    const beta = user("m2", "beta newest", created + 60_000)
    const { ctx, env } = makePluginCtx({
      titles: { ses_1: "Fix the widget" },
      serverMessages: [alpha, beta],
      localMessagesBySession: { ses_1: [alpha, beta] },
    })
    const cleanup = plugin.setup(ctx)
    const render = env.slots[0]!.render
    const view = await testRender(() => render({ sessionID: "ses_1" }) as never, {
      width: 48,
      height: 24,
    })
    try {
      await tickTwice(view)
      const collapsed = view.captureCharFrame()
      expect(collapsed).toContain(collapsedLabel(2))
      expect(clockTexts(view)).toEqual(["2", HISTORY_ICON_GLYPH])
      expect(collapsed).not.toContain("Search messages...")
      expect(clockNode(view).backgroundColor.toInts()[3]).toBe(0)
      expect(clockIconNode(view).backgroundColor.toInts()).toEqual([40, 40, 40, 255])
      // Hovering collapsed changes foreground only; no background fill appears.
      const collapsedClock = clockNode(view)
      const collapsedWidth = collapsedClock.width
      const collapsedRight = collapsedClock.x + collapsedClock.width - 1
      const collapsedIcon = clockIconNode(view)
      const iconX = collapsedIcon.x
      const iconRight = collapsedIcon.x + collapsedIcon.width - 1
      await view.mockMouse.moveTo(Math.floor(collapsedClock.x + collapsedClock.width / 2), collapsedClock.y)
      await tickTwice(view)
      expect(clockNode(view).backgroundColor.toInts()[3]).toBe(0)
      expect(clockIconNode(view).backgroundColor.toInts()).toEqual([40, 40, 40, 255])
      expect(textNodeById(view, "title-messages.clock-count").fg.toInts()).toEqual([255, 255, 255, 255])

      // Clock click opens (one toggle only: child stops propagation before the header handler).
      await clickClock(view)
      await settle(view)
      const expanded = view.captureCharFrame()
      // Count stays mounted as blank cells; icon-only slot gets the active fill.
      expect(clockTexts(view)).toEqual([HISTORY_ICON_GLYPH])
      expectBlankCount(view, 1)
      expect(clockIconNode(view).backgroundColor.toInts()).toEqual([56, 56, 56, 255])
      expect(expanded).toContain("2 messages")
      expect(expanded).toContain("Session Messages")
      expect(expanded).toContain("Search messages...")
      expect(expanded).toContain("alpha old")
      expect(expanded).toContain("beta newest")
      // Layout width is stable and the icon slot stays fixed (no shrink/translation).
      const expandedClock = clockNode(view)
      expect(expandedClock.width).toBe(collapsedWidth)
      expect(expandedClock.x + expandedClock.width - 1).toBe(collapsedRight)
      expect(clockIconNode(view).x).toBe(iconX)
      expect(clockIconNode(view).x + clockIconNode(view).width - 1).toBe(iconRight)
      // Search input is focused while open.
      expect(view.renderer.currentFocusedRenderable?.id).toBe("title-messages.search")

      // Clock click starts closing: the panel stays mounted for the exit tween, but keymap/focus are
      // released immediately so the delayed exit mount cannot trap typing.
      await clickClock(view)
      await tick(view)
      expect(view.renderer.root.findDescendantById("title-messages.panel-reveal")).toBeDefined()
      expect(view.renderer.currentFocusedRenderable?.id).not.toBe("title-messages.search")
      const panelLayer = env.layers[env.layers.length - 1]?.() as { enabled?: () => boolean } | undefined
      expect(panelLayer?.enabled?.()).toBe(false)
      await settle(view)
      const collapsedAgain = view.captureCharFrame()
      expect(collapsedAgain).not.toContain("Search messages...")
      expect(collapsedAgain).toContain(collapsedLabel(2))
      expect(clockTexts(view)).toEqual(["2", HISTORY_ICON_GLYPH])
      expect(clockIconNode(view).backgroundColor.toInts()).toEqual([40, 40, 40, 255])
      expect(clockNode(view).backgroundColor.toInts()[3]).toBe(0)

      // Header row click opens, second click closes.
      await view.mockMouse.click(1, 0)
      await settle(view)
      expect(clockTexts(view)).toEqual([HISTORY_ICON_GLYPH])
      expectBlankCount(view, 1)
      expect(clockIconNode(view).backgroundColor.toInts()).toEqual([56, 56, 56, 255])
      expect(view.captureCharFrame()).toContain("2 messages")
      expect(view.captureCharFrame()).toContain("Search messages...")
      await view.mockMouse.click(1, 0)
      await settle(view)
      expect(view.captureCharFrame()).not.toContain("Search messages...")
      expect(view.captureCharFrame()).toContain(collapsedLabel(2))
      expect(clockIconNode(view).backgroundColor.toInts()).toEqual([40, 40, 40, 255])
    } finally {
      view.renderer.destroy()
      if (typeof cleanup === "function") cleanup()
    }
  })

  test("press glow brightens the icon in place and settles back without toggling before mouse up", async () => {
    const created = new Date(2026, 11, 30, 9, 0, 0, 0).getTime()
    const { ctx, env } = makePluginCtx({
      titles: { ses_1: "Fix the widget" },
      serverMessages: [user("m1", "alpha", created), user("m2", "beta", created + 1000)],
      localMessagesBySession: { ses_1: [user("m1", "alpha", created), user("m2", "beta", created + 1000)] },
    })
    const cleanup = plugin.setup(ctx)
    const view = await testRender(() => env.slots[0]!.render({ sessionID: "ses_1" }) as never, {
      width: 48,
      height: 24,
    })
    try {
      await tickTwice(view)
      const clock = clockNode(view)
      const icon = clockIconNode(view)
      const glyph = textNodeById(view, "title-messages.clock-glyph")
      const before = {
        clockX: clock.x,
        clockY: clock.y,
        clockWidth: clock.width,
        iconX: icon.x,
        iconY: icon.y,
        iconWidth: icon.width,
        foreground: glyph.fg.toInts(),
      }
      const cx = Math.floor(clock.x + clock.width / 2)
      const cy = Math.floor(clock.y)
      await view.mockMouse.pressDown(cx, cy)
      await sleep(50)
      await tick(view)
      // Press glow uses the icon foreground only while collapsed: the icon stays put and
      // no background block is painted before the button is expanded.
      expect(clockNode(view).x).toBe(before.clockX)
      expect(clockNode(view).width).toBe(before.clockWidth)
      expect(clockIconNode(view).x).toBe(before.iconX)
      expect(clockIconNode(view).y).toBe(before.iconY)
      expect(clockIconNode(view).width).toBe(before.iconWidth)
      expect(textNodeById(view, "title-messages.clock-glyph").fg.toInts()[0]).toBeGreaterThan(before.foreground[0] as number)
      expect(clockIconNode(view).backgroundColor.toInts()).toEqual([40, 40, 40, 255])
      expect(view.captureCharFrame()).not.toContain("Search messages...")
      expect(view.renderer.root.findDescendantById("title-messages.panel")).toBeUndefined()

      await view.mockMouse.release(cx, cy)
      await settle(view)
      expect(view.captureCharFrame()).toContain("Search messages...")
      expect(clockIconNode(view).x).toBe(before.iconX)
      expect(clockIconNode(view).backgroundColor.toInts()).toEqual([56, 56, 56, 255])
    } finally {
      view.renderer.destroy()
      if (typeof cleanup === "function") cleanup()
    }
  })

  test("jump refocuses the search input, selects the old query, and mouse-down on the search box refocuses", async () => {
    const created = new Date(2026, 11, 30, 9, 0, 0, 0).getTime()
    const alpha = user("m1", "alpha old", created)
    const beta = user("m2", "beta newest", created + 60_000)
    let fakeRow: { focus(): void; isDestroyed?: boolean; id?: string } | undefined
    let steals = 0
    const { ctx, env } = makePluginCtx({
      titles: { ses_1: "Focus test" },
      serverMessages: [alpha, beta],
      localMessagesBySession: { ses_1: [alpha, beta] },
      dispatchImpl: (id) => {
        if (id === "session.messages_last_user" || id === "session.message.user.previous") {
          steals++
          // Mimic the host transcript navigation stealing focus to a transcript row.
          if (fakeRow && !fakeRow.isDestroyed) fakeRow.focus()
        }
      },
    })
    const cleanup = plugin.setup(ctx)
    const render = env.slots[0]!.render

    function FocusHost() {
      return (
        <box flexDirection="column" width={64} height={24}>
          <input
            id="fake-transcript-row"
            ref={(value) => {
              fakeRow = value as unknown as typeof fakeRow
            }}
          />
          {render({ sessionID: "ses_1" }) as never}
        </box>
      )
    }

    const view = await testRender(() => <FocusHost />, { width: 64, height: 24 })
    try {
      await tickTwice(view)
      await clickClock(view)
      await settle(view)
      expect(view.renderer.currentFocusedRenderable?.id).toBe("title-messages.search")

      // Filter to alpha, then mouse-click its row to jump.
      await view.mockInput.typeText("alpha")
      await tick(view)
      expect(view.captureCharFrame()).toContain("alpha old")
      expect(view.captureCharFrame()).not.toContain("beta newest")

      const row = view.renderer.root.findDescendantById("title-messages.row.m1") as
        | { x: number; y: number; width: number; height: number }
        | undefined
      expect(row).toBeDefined()
      await view.mockMouse.click(Math.floor(row!.x + row!.width / 2), Math.floor(row!.y + row!.height / 2))
      await sleep(20)
      await tickTwice(view)

      expect(steals).toBeGreaterThan(0)
      expect(env.dispatched[0]).toBe("session.messages_last_user")
      expect(view.renderer.currentFocusedRenderable?.id).toBe("title-messages.search")
      // Jump refocus selected the previous query: typing replaces it instead of appending.
      expect((view.renderer.root.findDescendantById("title-messages.search") as { value?: string }).value).toBe("alpha")

      await view.mockInput.typeText("beta")
      await tick(view)
      expect((view.renderer.root.findDescendantById("title-messages.search") as { value?: string }).value).toBe("beta")
      const filtered = view.captureCharFrame()
      expect(filtered).toContain("beta newest")
      expect(filtered).not.toContain("alpha old")

      // Enter jump also returns focus to the search input while keeping the panel open.
      const dispatchedBefore = env.dispatched.length
      commandFor(env, "return").run()
      await sleep(20)
      await tickTwice(view)
      expect(env.dispatched.length).toBeGreaterThan(dispatchedBefore)
      expect(view.renderer.currentFocusedRenderable?.id).toBe("title-messages.search")
      expect(view.captureCharFrame()).toContain("Session Messages")
      expect(view.captureCharFrame()).toContain("beta newest")

      // Explicit mouse-down on the search box refocuses when focus was stolen elsewhere.
      fakeRow?.focus()
      await tick(view)
      expect(view.renderer.currentFocusedRenderable?.id).toBe("fake-transcript-row")
      const searchBox = view.renderer.root.findDescendantById("title-messages.search-box") as
        | { x: number; y: number }
        | undefined
      expect(searchBox).toBeDefined()
      await view.mockMouse.pressDown(searchBox!.x + 1, searchBox!.y)
      await tickTwice(view)
      expect(view.renderer.currentFocusedRenderable?.id).toBe("title-messages.search")
      await view.mockMouse.release(searchBox!.x + 1, searchBox!.y)
    } finally {
      view.renderer.destroy()
      if (typeof cleanup === "function") cleanup()
    }
  })

  test("sidebar entry falls back to a default title and still shows the clock count label", async () => {
    const created = new Date(2026, 11, 30, 9, 0, 0, 0).getTime()
    const messages = [user("m1", "one", created), user("m2", "two", created + 1)]
    const { ctx, env } = makePluginCtx({
      titles: { ses_1: undefined },
      serverMessages: messages,
      localMessagesBySession: { ses_1: messages },
    })
    const cleanup = plugin.setup(ctx)
    const render = env.slots[0]!.render
    const view = await testRender(() => render({ sessionID: "ses_1" }) as never, {
      width: 48,
      height: 4,
    })
    try {
      await tickTwice(view)
      const frame = view.captureCharFrame()
      const firstLine = frame.split("\n")[0] ?? ""
      expect(firstLine.startsWith("Session")).toBe(true)
      expect(firstLine).toContain(collapsedLabel(2))
      expect(frame).not.toContain("↻")
    } finally {
      view.renderer.destroy()
      if (typeof cleanup === "function") cleanup()
    }
  })

  test("session switch closes the panel and resets query and selection", async () => {
    const created = new Date(2026, 11, 30, 9, 0, 0, 0).getTime()
    const m1 = user("m1", "alpha old", created)
    const m2 = user("m2", "beta newest", created + 60_000)
    const { ctx, env } = makePluginCtx({
      titles: { ses_1: "First session", ses_2: "Second session" },
      serverMessagesBySession: { ses_1: [m1, m2], ses_2: [m1, m2] },
      localMessagesBySession: { ses_1: [m1, m2], ses_2: [m1, m2] },
    })

    let setSession: (sessionID: string) => void = () => {}
    function Host() {
      const [sessionID, setSessionID] = createSignal("ses_1")
      const [open, setOpen] = createSignal(false)
      setSession = setSessionID
      return (
        <MessagesTitleEntry
          context={ctx}
          sessionID={sessionID()}
          open={open}
          toggle={() => setOpen((value) => !value)}
          onClose={() => setOpen(false)}
        />
      )
    }

    const view = await testRender(() => <Host />, { width: 48, height: 24 })
    try {
      await tickTwice(view)
      await clickClock(view)
      await settle(view)
      const opened = view.captureCharFrame()
      expect(opened).toContain("First session")
      expect(clockTexts(view)).toEqual([HISTORY_ICON_GLYPH])
      expectBlankCount(view, 1)
      expect(clockIconNode(view).backgroundColor.toInts()).toEqual([56, 56, 56, 255])
      expect(opened).toContain("2 messages")
      expect(opened).toContain("Search messages...")
      expect(opened).toContain("alpha old")
      expect(opened).toContain("beta newest")

      // Select the second row, then filter with a query.
      commandFor(env, "down").run()
      await tick(view)
      await view.mockInput.typeText("alpha")
      await tick(view)
      const filtered = view.captureCharFrame()
      expect(filtered).toContain("alpha")
      expect(filtered).not.toContain("beta newest")

      // Switching sessions closes the panel, resets the query and the selection.
      setSession("ses_2")
      await settle(view)
      const switched = view.captureCharFrame()
      expect(switched).toContain("Second session")
      expect(switched).toContain(collapsedLabel(2))
      expect(clockTexts(view)).toEqual(["2", HISTORY_ICON_GLYPH])
      expect(clockIconNode(view).backgroundColor.toInts()).toEqual([40, 40, 40, 255])
      expect(switched).not.toContain("Search messages...")
      expect(switched).not.toContain("Session Messages")
      expect(env.listCalls.some((call) => call.sessionID === "ses_2")).toBe(true)

      // Reopening shows the unfiltered list; Enter targets the newest (top) row.
      await clickClock(view)
      await settle(view)
      const reopened = view.captureCharFrame()
      expect(clockTexts(view)).toEqual([HISTORY_ICON_GLYPH])
      expectBlankCount(view, 1)
      expect(reopened).toContain("2 messages")
      expect(reopened).toContain("Search messages...")
      expect(reopened).toContain("alpha old")
      expect(reopened).toContain("beta newest")

      commandFor(env, "return").run()
      for (let i = 0; i < 12; i++) await Promise.resolve()
      expect(env.dispatched).toEqual(["session.messages_last_user"])
      expect(env.toasts).toEqual([])
    } finally {
      view.renderer.destroy()
    }
  })

  test("multiple mounted sidebars keep independent per-session history counts", async () => {
    const created = new Date(2026, 11, 30, 9, 0, 0, 0).getTime()
    const makeMessages = (count: number, prefix: string) =>
      Array.from({ length: count }, (_, index) =>
        user(`${prefix}${index + 1}`, `${prefix} message ${index + 1}`, created + index),
      )
    const alphaServer = makeMessages(11, "a")
    const betaServer = makeMessages(3, "b")
    const gammaServer = makeMessages(4, "c")
    let resolveGamma!: (value: ListResult) => void
    const gammaDeferred = new Promise<ListResult>((resolve) => {
      resolveGamma = resolve
    })

    const { ctx, env, listeners } = makePluginCtx({
      titles: { ses_a: "Alpha", ses_b: "Beta", ses_c: "Gamma" },
      localMessagesBySession: {
        ses_a: alphaServer.slice(0, 5),
        ses_b: betaServer.slice(0, 2),
        ses_c: [],
      },
      listImpl: (input) => {
        if (input.sessionID === "ses_a") return Promise.resolve({ data: alphaServer, cursor: {} })
        if (input.sessionID === "ses_b") return Promise.resolve({ data: betaServer, cursor: {} })
        if (input.sessionID === "ses_c") return gammaDeferred
        return Promise.resolve({ data: [], cursor: {} })
      },
    })
    const cleanup = plugin.setup(ctx)
    const render = env.slots[0]!.render
    const [showAlpha, setShowAlpha] = createSignal(true)
    const [showBeta] = createSignal(true)
    const [showGamma] = createSignal(true)

    function MultiSidebar() {
      return (
        <box flexDirection="column" width={48}>
          <Show when={showAlpha()}>{render({ sessionID: "ses_a" }) as never}</Show>
          <Show when={showBeta()}>{render({ sessionID: "ses_b" }) as never}</Show>
          <Show when={showGamma()}>{render({ sessionID: "ses_c" }) as never}</Show>
        </box>
      )
    }

    const view = await testRender(() => <MultiSidebar />, { width: 48, height: 12 })
    const lineWith = (frame: string, text: string) => frame.split("\n").find((line) => line.includes(text)) ?? ""
    try {
      await tickTwice(view)
      // Each mounted sidebar owns its own store/listener.
      expect(listeners.size).toBe(3)
      expect(env.listCalls.filter((call) => call.sessionID === "ses_a").length).toBeGreaterThan(0)
      expect(env.listCalls.filter((call) => call.sessionID === "ses_b").length).toBeGreaterThan(0)
      const gammaCallsBefore = env.listCalls.filter((call) => call.sessionID === "ses_c").length
      expect(gammaCallsBefore).toBe(1)

      const initial = view.captureCharFrame()
      expect(lineWith(initial, "Alpha")).toContain(collapsedLabel(11))
      expect(lineWith(initial, "Beta")).toContain(collapsedLabel(3))
      expect(lineWith(initial, "Gamma")).toContain(collapsedLabel(0))

      // Unmounting one sidebar disposes only its own store; the other mounted sidebars keep their counts.
      setShowAlpha(false)
      await tickTwice(view)
      expect(listeners.size).toBe(2)
      const afterUnmount = view.captureCharFrame()
      expect(afterUnmount).not.toContain("Alpha")
      expect(lineWith(afterUnmount, "Beta")).toContain(collapsedLabel(3))
      expect(lineWith(afterUnmount, "Gamma")).toContain(collapsedLabel(0))

      // Delayed server history for the third sidebar updates it from 0 ◷ to 4 ◷ independently.
      resolveGamma({ data: gammaServer, cursor: {} })
      await tickTwice(view)
      const afterFetch = view.captureCharFrame()
      expect(lineWith(afterFetch, "Gamma")).toContain(collapsedLabel(4))
      expect(lineWith(afterFetch, "Beta")).toContain(collapsedLabel(3))
      // The delayed label update came from the same mounted sidebar/store (no reopen, no extra fetch).
      expect(env.listCalls.filter((call) => call.sessionID === "ses_c").length).toBe(gammaCallsBefore)
    } finally {
      view.renderer.destroy()
      if (typeof cleanup === "function") cleanup()
    }
    await Promise.resolve()
    expect(listeners.size).toBe(0)
  })

  test("live session update from 9 to 10 messages grows the hidden count slot without remounting", async () => {
    const created = new Date(2026, 11, 30, 9, 0, 0, 0).getTime()
    const messages = Array.from({ length: 9 }, (_, index) =>
      user(`m${index + 1}`, `message ${index + 1}`, created + index * 1000),
    )
    const { ctx, env, listeners } = makePluginCtx({
      serverMessages: messages,
      localMessagesBySession: { ses_1: messages },
    })
    const cleanup = plugin.setup(ctx)
    const render = env.slots[0]!.render
    const command = env.layers[0]!().commands![0]!
    const view = await testRender(() => render({ sessionID: "ses_1" }) as never, {
      width: 56,
      height: 24,
    })
    try {
      await tickTwice(view)
      await tickTwice(view)
      expect(view.captureCharFrame()).toContain(collapsedLabel(9))
      expect(clockTexts(view)).toEqual(["9", HISTORY_ICON_GLYPH])
      expect(listeners.size).toBe(1)

      command.run()
      await settle(view)
      const expandedAtNine = view.captureCharFrame()
      expect(expandedAtNine).toContain("9 messages")
      expect(clockTexts(view)).toEqual([HISTORY_ICON_GLYPH])
      expectBlankCount(view, 1)

      // The same local/server message source gains one valid user message; a real `session.*`
      // event makes the mounted history store merge it without remounting the sidebar entry.
      messages.push(user("m10", "message 10", created + 9000))
      const eventType: string = "session.message.created"
      for (const listener of [...listeners]) {
        listener({ details: { type: eventType } as OpenCodeEvent })
      }
      await tickTwice(view)
      await tickTwice(view)

      const expandedAtTen = view.captureCharFrame()
      expect(expandedAtTen).toContain("10 messages")
      expect(clockTexts(view)).toEqual([HISTORY_ICON_GLYPH])
      expectBlankCount(view, 2)
      const expandedAtTenClock = clockNode(view)
      const expandedAtTenIcon = clockIconNode(view)
      const expandedIconColumn = expandedAtTenIcon.x
      const expandedIconRight = expandedAtTenIcon.x + expandedAtTenIcon.width - 1
      const expandedClock = {
        x: expandedAtTenClock.x,
        width: expandedAtTenClock.width,
        right: expandedAtTenClock.x + expandedAtTenClock.width - 1,
      }

      // Collapsing the same 10-message state restores `10 ◷` and must not move the icon or its
      // right edge compared with the 10-message expanded layout (not the old 9-message baseline).
      command.run()
      await settle(view)
      const collapsedAtTen = view.captureCharFrame()
      expect(collapsedAtTen).toContain(collapsedLabel(10))
      expect(clockTexts(view)).toEqual(["10", HISTORY_ICON_GLYPH])
      const collapsedCount = textNodeById(view, "title-messages.clock-count")
      expect(collapsedCount.plainText).toBe("10")
      expect(collapsedCount.width).toBe(2)
      const collapsedLines = view.captureCharFrame().split("\n")
      const collapsedLine = (collapsedLines[Math.floor(collapsedCount.y)] ?? "").padEnd(
        collapsedCount.x + collapsedCount.width,
        " ",
      )
      expect(collapsedLine.slice(collapsedCount.x, collapsedCount.x + collapsedCount.width)).toBe("10")
      const collapsedIcon = clockIconNode(view)
      expect(collapsedIcon.x).toBe(expandedIconColumn)
      expect(collapsedIcon.x + collapsedIcon.width - 1).toBe(expandedIconRight)
      const collapsedClock = clockNode(view)
      expect(collapsedClock.x).toBe(expandedClock.x)
      expect(collapsedClock.width).toBe(expandedClock.width)
      expect(collapsedClock.x + collapsedClock.width - 1).toBe(expandedClock.right)
    } finally {
      view.renderer.destroy()
      if (typeof cleanup === "function") cleanup()
    }
    await Promise.resolve()
    expect(listeners.size).toBe(0)
  })
})
