/** @jsxImportSource @opentui/solid */
import { describe, expect, test } from "bun:test"
import type { MessageListInput, SessionMessageInfo, SessionMessageUser } from "@opencode/client"
import type { Plugin } from "@opencode/plugin/tui"
import type { TestRenderer } from "@opentui/core/testing"
import { For, Show, createSignal } from "solid-js"
import { testRender } from "@opentui/solid"
import { HISTORY_ICON_GLYPH, HISTORY_ICON_SLOT_WIDTH } from "../src/history-icon"

const { default: plugin } = await import("../tui")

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

const user = (id: string, text: string, created: number): SessionMessageUser => ({
  id,
  type: "user",
  text,
  time: { created },
})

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

/** Waits past the 220ms collapse/expand tween plus the 160ms press pulse. */
async function settle(view: Awaited<ReturnType<typeof testRender>>, ms = 320) {
  await sleep(ms)
  await tickTwice(view)
}

const pad = (line: string | undefined, width: number) => (line ?? "").padEnd(width, " ")

function frameLines(view: Awaited<ReturnType<typeof testRender>>, width = 42) {
  return view.captureCharFrame().split("\n").map((line) => pad(line, width))
}

/** Visible text renderables in tree order with their fg color. */
function textNodes(node: any): Array<{ node: any; text: string }> {
  const out: Array<{ node: any; text: string }> = []
  const visit = (child: any) => {
    if (!child || child.isDestroyed || child.visible === false) return
    if (typeof child.plainText === "string" && child.plainText.length > 0) out.push({ node: child, text: child.plainText })
    if (typeof child.getChildren === "function") {
      for (const nested of child.getChildren()) visit(nested)
    }
  }
  for (const child of node.getChildren?.() ?? []) visit(child)
  return out
}

function visibleTexts(node: any): string[] {
  return textNodes(node).map((entry) => entry.text)
}

function nodeById(view: Awaited<ReturnType<typeof testRender>>, id: string): any {
  return view.renderer.root.findDescendantById(id) as any
}

function ancestorIds(node: any): string[] {
  const ids: string[] = []
  for (let current = node?.parent; current; current = current.parent) {
    if (typeof current.id === "string") ids.push(current.id)
  }
  return ids
}

function clockParts(view: Awaited<ReturnType<typeof testRender>>) {
  const clock = nodeById(view, "title-messages.clock")
  const icon = nodeById(view, "title-messages.clock-icon")
  const count = nodeById(view, "title-messages.clock-count")
  const glyph = nodeById(view, "title-messages.clock-glyph")
  if (!clock || !icon || !count || !glyph) throw new Error("clock nodes not found")
  return { clock, icon, count, glyph }
}

/** Resolved cell (character and painted colors) at a screen column/row from captured spans. */
function cellAt(view: Awaited<ReturnType<typeof testRender>>, x: number, y: number) {
  const line = view.captureSpans().lines[y]
  if (!line) return undefined
  let column = 0
  for (const span of line.spans) {
    const width = span.width > 0 ? span.width : span.text.length
    if (x >= column && x < column + width) {
      return {
        char: span.text[x - column],
        fg: span.fg.toInts(),
        bg: span.bg.toInts(),
      }
    }
    column += width
  }
  return undefined
}

function countSlotText(lines: string[], count: any): string {
  return lines[count.y]!.slice(count.x, count.x + count.width)
}

function makeLayoutHarness(options: { title?: string; serverMessages?: SessionMessageUser[] } = {}) {
  const env = {
    slots: [] as SlotClaimLike[],
    layers: [] as Array<() => unknown>,
    toasts: [] as unknown[],
    renderRequests: 0,
    route: { type: "session" as const, sessionID: "ses_1" },
  }
  let real: TestRenderer | undefined
  const pendingOnce: Array<{ event: unknown; callback: (...args: any[]) => void }> = []
  const messages = options.serverMessages ?? []
  const listeners = new Set<(event: unknown) => void>()
  const ctx = {
    options: {},
    location: undefined,
    theme: makeTheme(),
    themeMode: "dark",
    renderer: {
      get currentFocusedRenderable() {
        return real?.currentFocusedRenderable ?? null
      },
      clearSelection: () => real?.clearSelection(),
      requestRender: () => {
        env.renderRequests++
        real?.requestRender()
      },
      once: (event: unknown, callback: (...args: any[]) => void) => {
        if (real) real.once(event as never, callback as never)
        else pendingOnce.push({ event, callback })
      },
      off: (event: unknown, callback: (...args: any[]) => void) => {
        if (real) {
          real.off(event as never, callback as never)
          return
        }
        const index = pendingOnce.findIndex((item) => item.event === event && item.callback === callback)
        if (index >= 0) pendingOnce.splice(index, 1)
      },
      get root() {
        return real!.root
      },
    },
    client: {
      message: {
        list: async (_input: MessageListInput) => ({ data: messages, cursor: {} }),
      },
    },
    data: {
      listen: (handler: (event: unknown) => void) => {
        listeners.add(handler)
        return () => {
          listeners.delete(handler)
        }
      },
      session: {
        get: (sessionID: string) => (sessionID ? { id: sessionID, title: options.title ?? "Fix the widget" } : undefined),
        message: {
          list: () => messages as SessionMessageInfo[],
        },
      },
    },
    keymap: {
      layer: (factory: () => unknown) => {
        env.layers.push(factory)
      },
      dispatch: () => {},
    },
    ui: {
      toast: {
        show: (value: unknown) => {
          env.toasts.push(value)
        },
      },
      router: {
        current: () => env.route,
      },
      slot: (claim: SlotClaimLike) => {
        env.slots.push(claim)
        return () => {}
      },
    },
  } as unknown as Plugin.Context
  return {
    ctx,
    env,
    attach: (renderer: TestRenderer) => {
      real = renderer
      for (const item of pendingOnce.splice(0)) renderer.once(item.event as never, item.callback as never)
    },
  }
}

/** Mirrors the host v2.6.7 sidebar: outer box -> [title wrapper, scrollbox -> content box -> slot, footer]. */
function SimulatedHostSidebar(props: {
  claim: SlotClaimLike
  sessionID: string
  height?: number
  extraSiblingRows?: number
}) {
  const height = () => props.height ?? 28
  const extras = () => Array.from({ length: props.extraSiblingRows ?? 0 }, (_, index) => index)
  return (
    <box
      id="host.outer"
      width={42}
      height={height()}
      flexDirection="column"
      paddingTop={1}
      paddingBottom={1}
      paddingLeft={2}
      paddingRight={2}
      backgroundColor="#282828"
    >
      <box id="host.native-title" flexShrink={0} paddingRight={2} paddingBottom={1}>
        <text id="host.native-title-text" fg="#ffffff">
          <b>Native Title</b>
        </text>
      </box>
      <scrollbox
        id="host.scroll"
        flexGrow={1}
        minHeight={0}
        scrollX={false}
        horizontalScrollbarOptions={{ visible: false }}
        verticalScrollbarOptions={{
          position: "absolute",
          right: 0,
          top: 0,
          width: 1,
          height: "100%",
          trackOptions: { backgroundColor: "#282828", foregroundColor: "#606060" },
        }}
      >
        <box id="host.content" flexShrink={0} flexDirection="column" gap={1} paddingRight={1}>
          {props.claim.render({ sessionID: props.sessionID }) as never}
          <box id="host.context-widget" height={1} flexShrink={0}>
            <text fg="#aaaaaa">other plugin row</text>
          </box>
          <For each={extras()}>
            {(index) => (
              <box height={1} flexShrink={0}>
                <text fg="#aaaaaa">{`extra sidebar row ${index + 1}`}</text>
              </box>
            )}
          </For>
        </box>
      </scrollbox>
      <box id="host.footer" flexShrink={0} paddingTop={1}>
        <text fg="#aaaaaa">footer row</text>
      </box>
    </box>
  )
}

describe("title-messages simulated host sidebar (width 42)", () => {
  test("uses ◷ (U+25F7) in a native single-cell icon slot", () => {
    expect(HISTORY_ICON_GLYPH).toBe("\u25F7")
    expect(HISTORY_ICON_SLOT_WIDTH).toBe(1)
  })

  test("collapsed layout, cross-fade animation, panel reveal and clean collapse", async () => {
    const created = new Date(2026, 11, 30, 9, 0, 0, 0).getTime()
    const alpha = user("m1", "alpha old", created)
    const beta = user("m2", "beta newest", created + 60_000)
    const harness = makeLayoutHarness({ serverMessages: [alpha, beta] })
    const cleanup = plugin.setup(harness.ctx)
    const claim = harness.env.slots[0]!
    expect(claim.before).toBe("sidebar.content")
    expect(claim.prepend).toBeUndefined()
    expect(claim.append).toBeUndefined()

    const view = await testRender(
      () => <SimulatedHostSidebar claim={{ render: claim.render }} sessionID="ses_1" />,
      { width: 42, height: 28 },
    )
    harness.attach(view.renderer)
    try {
      await tickTwice(view)
      await tickTwice(view)
      const cleanCollapsed = view.captureCharFrame()
      const lines = frameLines(view)
      expect(cleanCollapsed).not.toContain("Native Title")
      expect(lines[0]!.trim()).toBe("")
      expect(lines[1]!.slice(0, 2)).toBe("  ")
      expect(lines[1]!.slice(2).startsWith("Fix the widget")).toBe(true)

      // The title row is relocated into the host's fixed native-title wrapper (which stays visible
      // while only its original title text is hidden); the slot root is an empty hidden panel-only box.
      const entryNode = nodeById(view, "title-messages.entry")
      const nativeWrapper = nodeById(view, "host.native-title")
      const nativeTitleText = nodeById(view, "host.native-title-text")
      expect(nativeWrapper).toBeDefined()
      expect(entryNode.parent).toBe(nativeWrapper)
      expect(nativeWrapper.visible).toBe(true)
      expect(nativeTitleText.visible).toBe(false)
      expect(ancestorIds(entryNode)).toContain("host.outer")
      expect(ancestorIds(entryNode)).not.toContain("host.content")
      expect(ancestorIds(entryNode)).not.toContain("host.scroll")
      const slotRoot = nodeById(view, "title-messages.panel-root")
      expect(slotRoot).toBeDefined()
      expect(slotRoot.visible).toBe(false)

      const collapsedLabel = `2 ${HISTORY_ICON_GLYPH}`
      const { clock, icon, count, glyph } = clockParts(view)
      const collapsed = {
        clockX: clock.x as number,
        clockY: clock.y as number,
        clockWidth: clock.width as number,
        clockRight: (clock.x + clock.width - 1) as number,
        iconX: icon.x as number,
        iconY: icon.y as number,
        iconWidth: icon.width as number,
        iconRight: (icon.x + icon.width - 1) as number,
        glyphColumn: lines[1]!.indexOf(HISTORY_ICON_GLYPH),
        countX: count.x as number,
        countWidth: count.width as number,
      }
      expect(collapsed.clockY).toBe(1)
      expect(clock.height).toBe(1)
      expect(collapsed.countWidth).toBe(1)
      expect(countSlotText(lines, count)).toBe("2")
      expect(collapsed.clockRight).toBe(37)
      expect(collapsed.iconWidth).toBe(HISTORY_ICON_SLOT_WIDTH)
      // The icon slot's right edge matches the MCP/SKILL settings gear column (col 37).
      expect(collapsed.iconRight).toBe(37)
      expect(icon.height).toBe(1)
      expect(collapsed.iconY).toBe(1)
      // Two text nodes remain in layout order: count first, icon last.
      expect(visibleTexts(clock)).toEqual(["2", HISTORY_ICON_GLYPH])
      expect(count.x).toBeLessThan(icon.x)
      expect(count.x + count.width).toBeLessThanOrEqual(icon.x)
      expect(glyph.x).toBeGreaterThanOrEqual(icon.x)
      expect(glyph.x + glyph.width).toBeLessThanOrEqual(icon.x + icon.width)
      expect(lines[1]!).toContain(collapsedLabel)
      expect(icon.backgroundColor.toInts()).toEqual([40, 40, 40, 255])
      expect(clock.backgroundColor.toInts()[3]).toBe(0)
      expect(count.fg.toInts()).toEqual([170, 170, 170, 255])
      expect(glyph.fg.toInts()).toEqual([170, 170, 170, 255])
      expect(lines[2]!.trim()).toBe("")
      expect(lines[3]!.slice(2).startsWith("other plugin row")).toBe(true)

      // Collapsed hover changes foreground only; no background fill appears.
      await view.mockMouse.moveTo(Math.floor(collapsed.clockX + collapsed.clockWidth / 2), collapsed.clockY)
      await tickTwice(view)
      expect(count.fg.toInts()).toEqual([255, 255, 255, 255])
      expect(icon.backgroundColor.toInts()).toEqual([40, 40, 40, 255])
      expect(clock.backgroundColor.toInts()[3]).toBe(0)

      // Clicking opens immediately, then animates progress/height/colors.
      await view.mockMouse.click(Math.floor(collapsed.clockX + collapsed.clockWidth / 2), collapsed.clockY)
      await tickTwice(view)
      expect(nodeById(view, "title-messages.panel-reveal")).toBeDefined()
      expect(nodeById(view, "title-messages.panel")).toBeDefined()

      await sleep(90)
      await tick(view)
      const revealMid = nodeById(view, "title-messages.panel-reveal")
      const panelMid = nodeById(view, "title-messages.panel")
      expect(revealMid).toBeDefined()
      expect(panelMid).toBeDefined()
      const { icon: iconMid } = clockParts(view)
      expect(revealMid.height).toBeGreaterThan(0)
      expect(revealMid.height).toBeLessThan(panelMid.height)
      const midBg = iconMid.backgroundColor.toInts()
      expect(midBg).not.toEqual([40, 40, 40, 255])
      expect(midBg).not.toEqual([56, 56, 56, 255])
      expect(midBg[0]).toBeGreaterThan(40)
      expect(midBg[0]).toBeLessThan(56)
      expect(midBg[3]).toBe(255)

      await settle(view)
      const expanded = view.captureCharFrame()
      const expandedLines = frameLines(view)
      const {
        clock: clockExpanded,
        icon: iconExpanded,
        count: countExpanded,
        glyph: glyphExpanded,
      } = clockParts(view)
      // Icon slot and outer control keep the same position/width in both states.
      expect(clockExpanded.x).toBe(collapsed.clockX)
      expect(clockExpanded.width).toBe(collapsed.clockWidth)
      expect(clockExpanded.x + clockExpanded.width - 1).toBe(collapsed.clockRight)
      expect(clockExpanded.y).toBe(1)
      expect(clockExpanded.height).toBe(1)
      expect(iconExpanded.x).toBe(collapsed.iconX)
      expect(iconExpanded.width).toBe(collapsed.iconWidth)
      expect(iconExpanded.x + iconExpanded.width - 1).toBe(collapsed.iconRight)
      expect(iconExpanded.y).toBe(1)
      expect(iconExpanded.height).toBe(1)
      expect(expandedLines[1]!.indexOf(HISTORY_ICON_GLYPH)).toBe(collapsed.glyphColumn)
      // Count stays mounted in its layout slot as blank cells; digits are not drawn when expanded.
      expect(countExpanded.x).toBe(collapsed.countX)
      expect(countExpanded.width).toBe(collapsed.countWidth)
      expect(countExpanded.width).toBe(1)
      expect(countExpanded.plainText).toBe(" ")
      expect(visibleTexts(clockExpanded)).toEqual([" ", HISTORY_ICON_GLYPH])
      expect(countSlotText(expandedLines, countExpanded)).toBe(" ")
      expect(countSlotText(expandedLines, countExpanded)).toHaveLength(1)
      const expandedCell = cellAt(view, countExpanded.x, 1)
      expect(expandedCell?.char).toBe(" ")
      expect(expandedCell?.fg).not.toEqual(expandedCell?.bg)
      expect(expandedCell?.bg).toEqual([40, 40, 40, 255])
      // Pointer is still over the clock after the click, so the visible-color rule uses text.base.
      expect(countExpanded.fg.toInts()).toEqual([255, 255, 255, 255])
      expect(glyphExpanded.fg.toInts()).toEqual([255, 255, 255, 255])
      // Only the inner icon box gets the active background.
      expect(iconExpanded.backgroundColor.toInts()).toEqual([56, 56, 56, 255])
      expect(clockExpanded.backgroundColor.toInts()[3]).toBe(0)
      // Reveal container is fully open at the measured natural panel height.
      const revealOpen = nodeById(view, "title-messages.panel-reveal")
      const panelOpen = nodeById(view, "title-messages.panel")
      expect(revealOpen).toBeDefined()
      expect(revealOpen.height).toBe(panelOpen.height)
      // The expanded panel lives in the fixed native-title wrapper under the title row, so it cannot
      // scroll away with the sidebar content.
      expect(ancestorIds(panelOpen)).toContain("title-messages.panel-reveal")
      expect(ancestorIds(panelOpen)).toContain("host.native-title")
      expect(ancestorIds(panelOpen)).not.toContain("host.content")
      expect(ancestorIds(entryNode)).toContain("host.native-title")
      expect(expandedLines[3]!.slice(2).startsWith("Session Messages")).toBe(true)
      expect(expanded).toContain("2 messages")
      expect(expanded).toContain("Search messages...")
      expect(expanded).toContain("alpha old")
      expect(expanded).toContain("beta newest")
      expect(expanded.indexOf("beta newest")).toBeLessThan(expanded.indexOf("alpha old"))
      expect(expandedLines[1]!).not.toContain("2")
      expect(expandedLines[1]!).toContain(HISTORY_ICON_GLYPH)

      // Hovering out and back in while expanded changes only the hidden count foreground: the slot
      // stays blank, the clock geometry does not move and the active icon fill stays untouched.
      await view.mockMouse.moveTo(10, 8)
      await tickTwice(view)
      const outParts = clockParts(view)
      const outLines = frameLines(view)
      expect(outParts.count.plainText).toBe(" ")
      expect(outParts.count.width).toBe(collapsed.countWidth)
      expect(countSlotText(outLines, outParts.count)).toBe(" ")
      expect(outParts.count.fg.toInts()).toEqual([170, 170, 170, 255])
      expect(outParts.clock.x).toBe(collapsed.clockX)
      expect(outParts.clock.width).toBe(collapsed.clockWidth)
      expect(outParts.icon.x).toBe(collapsed.iconX)
      expect(outParts.icon.x + outParts.icon.width - 1).toBe(collapsed.iconRight)
      expect(outParts.clock.backgroundColor.toInts()[3]).toBe(0)
      expect(outParts.icon.backgroundColor.toInts()).toEqual([56, 56, 56, 255])
      const outCell = cellAt(view, outParts.count.x, 1)
      expect(outCell?.char).toBe(" ")
      expect(outCell?.fg).not.toEqual(outCell?.bg)

      await view.mockMouse.moveTo(Math.floor(collapsed.clockX + collapsed.clockWidth / 2), collapsed.clockY)
      await tickTwice(view)
      const hoverParts = clockParts(view)
      expect(hoverParts.count.plainText).toBe(" ")
      expect(hoverParts.count.fg.toInts()).toEqual([255, 255, 255, 255])
      expect(countSlotText(frameLines(view), hoverParts.count)).toBe(" ")
      expect(hoverParts.clock.x).toBe(collapsed.clockX)
      expect(hoverParts.icon.x).toBe(collapsed.iconX)
      expect(hoverParts.icon.x + hoverParts.icon.width - 1).toBe(collapsed.iconRight)
      expect(hoverParts.icon.backgroundColor.toInts()).toEqual([56, 56, 56, 255])

      // Collapse: panel remains mounted during the exit tween, then unmounts.
      await view.mockMouse.click(Math.floor(collapsed.clockX + collapsed.clockWidth / 2), collapsed.clockY)
      await tickTwice(view)
      expect(nodeById(view, "title-messages.panel-reveal")).toBeDefined()
      await sleep(70)
      await tick(view)
      const revealClosing = nodeById(view, "title-messages.panel-reveal")
      expect(revealClosing).toBeDefined()
      expect(revealClosing.height).toBeGreaterThan(0)
      await settle(view)
      expect(nodeById(view, "title-messages.panel")).toBeUndefined()
      expect(nodeById(view, "title-messages.panel-reveal").visible).toBe(false)

      // Move the pointer away; final collapsed frame equals the clean initial frame and has no residual background.
      await view.mockMouse.moveTo(10, 8)
      await tickTwice(view)
      const finalCollapsed = view.captureCharFrame()
      expect(finalCollapsed).toBe(cleanCollapsed)
      const finalParts = clockParts(view)
      expect(visibleTexts(finalParts.clock)).toEqual(["2", HISTORY_ICON_GLYPH])
      expect(finalParts.icon.x).toBe(collapsed.iconX)
      expect(finalParts.icon.width).toBe(collapsed.iconWidth)
      expect(finalParts.icon.x + finalParts.icon.width - 1).toBe(collapsed.iconRight)
      expect(finalParts.icon.backgroundColor.toInts()).toEqual([40, 40, 40, 255])
      expect(finalParts.clock.backgroundColor.toInts()[3]).toBe(0)
      expect(finalParts.count.fg.toInts()).toEqual([170, 170, 170, 255])
      expect(finalParts.count.plainText).toBe("2")
      expect(finalParts.count.width).toBe(collapsed.countWidth)
      expect(countSlotText(frameLines(view), finalParts.count)).toBe("2")
      expect(finalParts.clock.x).toBe(collapsed.clockX)
      expect(finalParts.clock.width).toBe(collapsed.clockWidth)
      expect(finalParts.count.x).toBe(collapsed.countX)
      expect(finalParts.icon.x).toBe(collapsed.iconX)
      expect(finalParts.icon.x + finalParts.icon.width - 1).toBe(collapsed.iconRight)

      // The single animation timer stops once the tween and press pulse settle.
      const requestsAfterSettle = harness.env.renderRequests
      await sleep(120)
      expect(harness.env.renderRequests).toBe(requestsAfterSettle)
    } finally {
      view.renderer.destroy()
      if (typeof cleanup === "function") cleanup()
    }
  })

  test("rapid toggles reverse from current progress and settle to the last click", async () => {
    const created = new Date(2026, 11, 30, 9, 0, 0, 0).getTime()
    const harness = makeLayoutHarness({
      serverMessages: [user("m1", "alpha", created), user("m2", "beta", created + 1000)],
    })
    const cleanup = plugin.setup(harness.ctx)
    const claim = harness.env.slots[0]!
    const view = await testRender(
      () => <SimulatedHostSidebar claim={{ render: claim.render }} sessionID="ses_1" />,
      { width: 42, height: 28 },
    )
    harness.attach(view.renderer)
    try {
      await tickTwice(view)
      const initial = view.captureCharFrame()
      const clickClock = async () => {
        const { clock } = clockParts(view)
        await view.mockMouse.click(Math.floor(clock.x + clock.width / 2), clock.y)
      }

      await clickClock()
      await sleep(70)
      await clickClock()
      await sleep(70)
      await clickClock()
      await settle(view)
      // Last click opened: panel fully mounted and icon active.
      const opened = view.captureCharFrame()
      expect(opened).toContain("Session Messages")
      expect(opened).toContain("Search messages...")
      const { icon: iconOpen, count: countOpen } = clockParts(view)
      expect(iconOpen.backgroundColor.toInts()).toEqual([56, 56, 56, 255])
      expect(countOpen.plainText).toBe(" ")
      expect(countOpen.width).toBe(1)
      expect(visibleTexts(clockParts(view).clock)).toEqual([" ", HISTORY_ICON_GLYPH])
      expect(countSlotText(frameLines(view), countOpen)).toBe(" ")
      expect(countOpen.fg.toInts()).not.toEqual([40, 40, 40, 255])

      // Now close; final state matches the last click.
      await clickClock()
      await settle(view)
      await view.mockMouse.moveTo(10, 8)
      await tickTwice(view)
      expect(nodeById(view, "title-messages.panel")).toBeUndefined()
      expect(nodeById(view, "title-messages.panel-reveal").visible).toBe(false)
      expect(view.captureCharFrame()).toBe(initial)
      const { icon: iconClosed } = clockParts(view)
      expect(iconClosed.backgroundColor.toInts()).toEqual([40, 40, 40, 255])
    } finally {
      view.renderer.destroy()
      if (typeof cleanup === "function") cleanup()
    }
  })

  test("scrollable host sidebar: expand/collapse keeps the glyph slot clear of the scrollbar without residual backgrounds", async () => {
    const created = new Date(2026, 11, 30, 9, 0, 0, 0).getTime()
    const messages = Array.from({ length: 19 }, (_, index) =>
      user(`m${index + 1}`, `message ${index + 1}`, created + index * 1000),
    )
    const harness = makeLayoutHarness({ serverMessages: messages })
    const cleanup = plugin.setup(harness.ctx)
    const claim = harness.env.slots[0]!
    const view = await testRender(
      () => <SimulatedHostSidebar claim={{ render: claim.render }} sessionID="ses_1" extraSiblingRows={40} />,
      { width: 42, height: 28 },
    )
    harness.attach(view.renderer)
    try {
      await tickTwice(view)
      await sleep(20)
      await tickTwice(view)

      const hostScroll = nodeById(view, "host.scroll")
      expect(hostScroll).toBeDefined()
      const bar = hostScroll.verticalScrollBar
      // The host sidebar content overflows, so the outer scrollbox is scrollable; the plugin hides
      // only the visual bar indicator and leaves scrolling intact.
      expect(hostScroll.scrollHeight).toBeGreaterThan(hostScroll.viewport.height)
      expect(bar.width).toBe(1)
      expect(bar.visible).toBe(false)

      const cleanCollapsed = view.captureCharFrame()
      const lines = frameLines(view)
      const initial = clockParts(view)
      const initialIcon = {
        x: initial.icon.x as number,
        width: initial.icon.width as number,
        right: (initial.icon.x + initial.icon.width - 1) as number,
      }
      expect(initialIcon.width).toBe(HISTORY_ICON_SLOT_WIDTH)
      expect(visibleTexts(initial.clock)).toEqual(["19", HISTORY_ICON_GLYPH])
      expect(initial.count.plainText).toBe("19")
      expect(initial.count.width).toBe(2)
      expect(countSlotText(lines, initial.count)).toBe("19")
      expect(initial.count.x).toBeLessThan(initial.icon.x)
      expect(initial.glyph.plainText).toBe(HISTORY_ICON_GLYPH)
      expect(initial.icon.width).toBe(HISTORY_ICON_SLOT_WIDTH)
      expect(initial.glyph.width).toBeLessThanOrEqual(HISTORY_ICON_SLOT_WIDTH)
      expect(initial.glyph.x).toBe(initial.icon.x)
      expect(initial.glyph.x + initial.glyph.width - 1).toBe(initialIcon.right)
      expect(lines[1]!).toContain(`19 ${HISTORY_ICON_GLYPH}`)
      // The icon slot's reserved 2 cells end before the scrollbar overlay column.
      expect(initialIcon.right).toBeLessThan(bar.x)
      // Title row lives in the fixed native wrapper above the scrollbox.
      expect(nodeById(view, "title-messages.entry").parent?.id).toBe("host.native-title")
      expect(nodeById(view, "host.native-title").visible).toBe(true)
      expect(nodeById(view, "host.native-title-text").visible).toBe(false)

      // Scrolling the sidebar content moves the siblings, but not the fixed title header.
      hostScroll.scrollTo(6)
      await tickTwice(view)
      expect(hostScroll.scrollTop).toBeGreaterThan(0)
      expect(clockParts(view).clock.y).toBe(1)
      expect(frameLines(view)[1]!).toContain(`19 ${HISTORY_ICON_GLYPH}`)

      const clickClock = async () => {
        const { clock } = clockParts(view)
        await view.mockMouse.click(Math.floor(clock.x + clock.width / 2), clock.y)
      }
      // Deep-scrolled sidebar: the first click must bring the scrollbox back to the top so the
      // panel is immediately visible; it must not require a second click.
      hostScroll.scrollTo(30)
      await tickTwice(view)
      expect(hostScroll.scrollTop).toBeGreaterThan(10)
      expect(view.captureCharFrame()).not.toContain("Session Messages")
      await clickClock()
      await settle(view)
      expect(hostScroll.scrollTop).toBe(0)
      expect(view.captureCharFrame()).toContain("Session Messages")
      expect(view.captureCharFrame()).toContain("19 messages")
      expect(ancestorIds(nodeById(view, "title-messages.panel"))).toContain("host.native-title")
      expect(ancestorIds(nodeById(view, "title-messages.panel"))).not.toContain("host.content")
      const opened = clockParts(view)
      expect(opened.icon.x).toBe(initialIcon.x)
      expect(opened.icon.width).toBe(initialIcon.width)
      expect(opened.icon.x + opened.icon.width - 1).toBe(initialIcon.right)
      expect(opened.icon.backgroundColor.toInts()).toEqual([56, 56, 56, 255])
      const openedLines = frameLines(view)
      expect(opened.count.plainText).toBe("  ")
      expect(opened.count.width).toBe(2)
      expect(opened.count.fg.toInts()).not.toEqual([40, 40, 40, 255])
      expect(countSlotText(openedLines, opened.count)).toBe("  ")

      // Scrolling the sidebar while the panel is open moves only the sidebar content: the title
      // and expanded panel stay pinned in the native-title wrapper above the scrollbox.
      const panelBeforeScroll = nodeById(view, "title-messages.panel")
      const panelYBeforeScroll = panelBeforeScroll.y
      hostScroll.scrollTo(5)
      await tickTwice(view)
      expect(hostScroll.scrollTop).toBeGreaterThan(0)
      expect(panelBeforeScroll.y).toBe(panelYBeforeScroll)
      expect(clockParts(view).clock.y).toBe(1)
      expect(view.captureCharFrame()).toContain("Session Messages")
      expect(view.captureCharFrame()).toContain("Search messages...")
      await clickClock()
      await settle(view)
      expect(hostScroll.scrollTop).toBe(0)
      await view.mockMouse.moveTo(10, 8)
      await tickTwice(view)

      expect(nodeById(view, "title-messages.panel")).toBeUndefined()
      expect(nodeById(view, "title-messages.panel-reveal").visible).toBe(false)
      const finalCollapsed = view.captureCharFrame()
      expect(finalCollapsed).toBe(cleanCollapsed)
      const finalParts = clockParts(view)
      expect(visibleTexts(finalParts.clock)).toEqual(["19", HISTORY_ICON_GLYPH])
      expect(finalParts.icon.x).toBe(initialIcon.x)
      expect(finalParts.icon.width).toBe(initialIcon.width)
      expect(finalParts.icon.x + finalParts.icon.width - 1).toBe(initialIcon.right)
      // No residual plugin-drawn background cell on or around the icon.
      expect(finalParts.icon.backgroundColor.toInts()).toEqual([40, 40, 40, 255])
      expect(finalParts.clock.backgroundColor.toInts()[3]).toBe(0)
      expect(hostScroll.scrollTop).toBe(0)
      expect(bar.visible).toBe(false)
    } finally {
      view.renderer.destroy()
      if (typeof cleanup === "function") cleanup()
    }
  })

  test("unmounting restores the native title wrapper and moves the entry out of it", async () => {
    const harness = makeLayoutHarness({ serverMessages: [] })
    const cleanup = plugin.setup(harness.ctx)
    const claim = harness.env.slots[0]!
    const [show, setShow] = createSignal(true)
    const view = await testRender(
      () => (
        <SimulatedHostSidebar
          claim={{ render: (input) => <Show when={show()}>{claim.render(input) as never}</Show> }}
          sessionID="ses_1"
          extraSiblingRows={30}
        />
      ),
      { width: 42, height: 28 },
    )
    harness.attach(view.renderer)
    try {
      await tickTwice(view)
      await sleep(20)
      await tickTwice(view)
      const wrapper = nodeById(view, "host.native-title")
      const nativeText = nodeById(view, "host.native-title-text")
      const entry = nodeById(view, "title-messages.entry")
      const bar = nodeById(view, "host.scroll").verticalScrollBar
      expect(wrapper.visible).toBe(true)
      expect(nativeText.visible).toBe(false)
      expect(entry.parent).toBe(wrapper)
      expect(bar.visible).toBe(false)

      setShow(false)
      await tickTwice(view)
      expect(wrapper.visible).toBe(true)
      expect(nativeText.visible).toBe(true)
      expect(wrapper.getChildren().some((child: any) => child?.id === "title-messages.entry")).toBe(false)
      expect(wrapper.getChildren().some((child: any) => child?.id === "title-messages.panel-reveal")).toBe(false)
      expect(view.captureCharFrame()).toContain("Native Title")
      // Scrollbar returns to automatic visibility (scrollable content shows it again).
      expect(bar.visible).not.toBe(false)
    } finally {
      view.renderer.destroy()
      if (typeof cleanup === "function") cleanup()
    }
  })

  test("long titles truncate before the icon slot and never overlap it", async () => {
    const harness = makeLayoutHarness({ title: "A very long session title that should truncate before the history icon" })
    const cleanup = plugin.setup(harness.ctx)
    const claim = harness.env.slots[0]!
    const view = await testRender(
      () => <SimulatedHostSidebar claim={{ render: claim.render }} sessionID="ses_1" />,
      { width: 42, height: 28 },
    )
    harness.attach(view.renderer)
    try {
      await tickTwice(view)
      await tickTwice(view)
      const lines = frameLines(view)
      const { clock, icon, glyph } = clockParts(view)
      expect(clock.y).toBe(1)
      expect(clock.height).toBe(1)
      expect(icon.width).toBe(HISTORY_ICON_SLOT_WIDTH)
      expect(lines[1]!.slice(0, 2)).toBe("  ")
      // The truncated title fills its columns up to the gap before the clock control.
      expect(lines[1]!.slice(2, clock.x).trim().length).toBeGreaterThan(0)
      expect(lines[1]!.slice(0, clock.x)).not.toContain(HISTORY_ICON_GLYPH)
      expect(lines[1]!.slice(clock.x - 1, clock.x)).toBe(" ")
      expect(visibleTexts(clock)).toEqual(["0", HISTORY_ICON_GLYPH])
      expect(glyph.x).toBeGreaterThanOrEqual(icon.x)
      expect(glyph.x + glyph.width).toBeLessThanOrEqual(icon.x + icon.width)
      expect(lines[1]!).toContain(`0 ${HISTORY_ICON_GLYPH}`)
      expect(lines[2]!.trim()).toBe("")
    } finally {
      view.renderer.destroy()
      if (typeof cleanup === "function") cleanup()
    }
  })
})
