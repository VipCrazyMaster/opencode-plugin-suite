/** @jsxImportSource @opentui/solid */
import { CliRenderEvents } from "@opentui/core"
import type { BoxRenderable } from "@opentui/core"
import type { Plugin } from "@opencode/plugin/tui"
import {
  Show,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
  untrack,
} from "solid-js"
import type { Accessor } from "solid-js"
import {
  PRESS_DURATION_MS,
  brightenColor,
  displayProgress,
  fadeColor,
  mixColor,
  pressPulse,
  stepProgress,
} from "./animation"
import { leftClick } from "./click"
import { createHistoryStore } from "./history"
import { HISTORY_ICON_GLYPH, HISTORY_ICON_SLOT_WIDTH } from "./history-icon"
import {
  findNativeSidebarChrome,
  hideNativeSidebarScrollbar,
  relocateEntryIntoNativeTitle,
  type NativeSidebarScrollbar,
  type NativeTitleRenderable,
} from "./sidebar-chrome"
import { MessagesPanel } from "./panel"

export interface TitleMessagesEntryProps {
  readonly context: Plugin.Context
  readonly sessionID: string | undefined
  readonly open: Accessor<boolean>
  readonly toggle: () => void
  readonly onClose: () => void
}

/**
 * Title row pinned before `sidebar.content` (above all prepend claims) plus the animated inline panel.
 * The count stays mounted left of the stopwatch icon and cross-fades into the sidebar background as
 * the icon-only box gains its active background. Default collapsed.
 */
export function MessagesTitleEntry(props: TitleMessagesEntryProps) {
  const theme = () => props.context.theme
  const sessionID = () => (typeof props.sessionID === "string" ? props.sessionID : "")
  // Each mounted sidebar/tab owns its history store so multiple session tabs never reset each other.
  const history = createHistoryStore({ client: props.context.client, data: props.context.data })
  // The store is framework-agnostic; bridge its notifications into this component's Solid runtime.
  const [revision, setRevision] = createSignal(0)
  const unsubscribeHistory = history.subscribe(() => setRevision((value) => value + 1))
  const count = () => {
    revision()
    return history.count()
  }
  const nodes = () => {
    revision()
    return history.nodes()
  }
  const loading = () => {
    revision()
    return history.loading()
  }
  const [clockHovered, setClockHovered] = createSignal(false)
  /** True once the title row has been moved into the host's fixed native-title wrapper. */
  const [entryRelocated, setEntryRelocated] = createSignal(false)
  /** Right inset for the clock so the icon right edge matches the MCP/SKILL gear column. */
  const [clockRightInset, setClockRightInset] = createSignal(1)

  let entryNode: NativeTitleRenderable | undefined
  let panelRevealNode: NativeTitleRenderable | undefined
  let restoreTitleRelocation: (() => void) | undefined
  let restorePanelRelocation: (() => void) | undefined
  let restoreSidebarScrollbar: (() => void) | undefined
  let hostScrollBox: NativeTitleRenderable | undefined
  let hostScrollBar: NativeSidebarScrollbar | undefined
  let disposed = false

  // ---- Animation state: one timer/frame driver per entry ----

  /** Eased visual progress: 0 collapsed, 1 expanded. */
  const [progress, setProgress] = createSignal(0)
  /** Ease-out-back press glow level (0 at rest). */
  const [pressLevel, setPressLevel] = createSignal(0)
  // Color props are derived from these signals. Request a render after the reactive updates
  // have been applied too, so the final collapsed frame (undefined background) is always
  // painted even when a title-row click stops the animation without a press pulse.
  createEffect(() => {
    progress()
    pressLevel()
    props.context.renderer.requestRender()
  })
  /** Measured natural height of the panel content, used for the clipped reveal. */
  const [panelHeight, setPanelHeight] = createSignal(0)

  let rawProgress = 0
  let targetProgress: 0 | 1 = 0
  let pressing = false
  let pressElapsed = 0
  let animationTimer: ReturnType<typeof setTimeout> | undefined
  let lastTickAt = 0
  let panelNode: BoxRenderable | undefined

  const stopAnimationTimer = () => {
    if (animationTimer !== undefined) {
      clearTimeout(animationTimer)
      animationTimer = undefined
    }
  }

  const measurePanelHeight = () => {
    const node = panelNode
    if (!node || node.isDestroyed) return
    const height = Math.floor(node.height)
    if (height > 0 && height !== panelHeight()) setPanelHeight(height)
  }

  const tickAnimation = () => {
    animationTimer = undefined
    if (disposed) return
    const now = Date.now()
    const delta = Math.max(0, Math.min(64, now - lastTickAt))
    lastTickAt = now
    rawProgress = stepProgress(rawProgress, targetProgress, delta)
    if (pressing) {
      pressElapsed = Math.min(1, pressElapsed + delta / PRESS_DURATION_MS)
      if (pressElapsed >= 1) {
        pressing = false
        setPressLevel(0)
      } else {
        setPressLevel(pressPulse(pressElapsed))
      }
    }
    setProgress(displayProgress(rawProgress))
    measurePanelHeight()
    if (!props.open() && rawProgress === 0) resetHostSidebarScroll()
    syncHostChrome()
    props.context.renderer.requestRender()
    if (rawProgress !== targetProgress || pressing) {
      lastTickAt = Date.now()
      animationTimer = setTimeout(tickAnimation, 16)
    } else {
      // The timer is stopping; ensure the settled reactive props get one more frame.
      queueMicrotask(() => {
        if (!disposed) props.context.renderer.requestRender()
      })
    }
  }

  const restartAnimation = () => {
    stopAnimationTimer()
    if (disposed) return
    lastTickAt = Date.now()
    animationTimer = setTimeout(tickAnimation, 16)
  }

  const setAnimationTarget = (open: boolean) => {
    const target: 0 | 1 = open ? 1 : 0
    targetProgress = target
    // The panel lives at the top of the host sidebar scroll content. If the sidebar was
    // scrolled down before opening, bring the viewport back to the top immediately so the
    // first click shows the panel instead of leaving it off-screen above the viewport.
    if (open) resetHostSidebarScroll()
    // Cancel the prior timer and continue from the current rendered progress.
    stopAnimationTimer()
    if (rawProgress === target && !pressing) {
      setProgress(displayProgress(rawProgress))
      props.context.renderer.requestRender()
      return
    }
    restartAnimation()
  }

  const triggerPress = () => {
    if (disposed) return
    pressing = true
    pressElapsed = 0
    setPressLevel(pressPulse(0))
    restartAnimation()
  }

  let lastOpen: boolean | undefined
  createEffect(() => {
    const open = props.open()
    if (lastOpen === open) return
    lastOpen = open
    untrack(() => setAnimationTarget(open))
  })

  const panelMounted = () => props.open() || progress() > 0
  const revealHeight = () => {
    if (!panelMounted()) return 0
    const natural = panelHeight()
    if (natural <= 0) return 0
    return Math.max(0, Math.min(natural, Math.round(natural * progress())))
  }

  // ---- Title / history wiring ----

  const title = createMemo(() => {
    const id = sessionID()
    if (!id) return "Session"
    try {
      const value = props.context.data.session.get(id)?.title?.trim()
      return value && value.length > 0 ? value : "Session"
    } catch {
      return "Session"
    }
  })

  let lastSessionID: string | undefined
  createEffect(() => {
    const id = sessionID()
    untrack(() => {
      if (lastSessionID !== undefined && lastSessionID !== id) props.onClose()
      lastSessionID = id
      history.watch(id)
    })
  })

  const togglePanel = () => {
    const id = sessionID()
    if (!id) return
    history.watch(id)
    props.toggle()
  }

  // ---- Runtime native-title hiding (v2.6.7 has no sidebar_title slot) ----

  const findEntryNode = () => {
    if (entryNode) return entryNode
    try {
      return props.context.renderer.root.findDescendantById("title-messages.entry") as unknown as
        | NativeTitleRenderable
        | undefined
    } catch {
      return undefined
    }
  }

  const findPanelRevealNode = () => {
    if (panelRevealNode) return panelRevealNode
    try {
      return props.context.renderer.root.findDescendantById("title-messages.panel-reveal") as unknown as
        | NativeTitleRenderable
        | undefined
    } catch {
      return undefined
    }
  }

  const applyNativeChrome = () => {
    if (disposed || restoreTitleRelocation) return
    const entry = findEntryNode()
    if (!entry) return
    const chrome = findNativeSidebarChrome(entry)
    if (chrome && !restoreSidebarScrollbar) {
      hostScrollBox = chrome.scrollbox
      hostScrollBar = chrome.scrollbox.verticalScrollBar
      // Keep host sidebar scrolling intact but hide only its visual scrollbar indicator; the
      // persistent thumb at the title-row edge is a host scrollbar overlay, not our button.
      restoreSidebarScrollbar = hideNativeSidebarScrollbar(chrome.scrollbox)
    }
    // Move the title row into the host's fixed native-title wrapper above the scrollbox;
    // the wrapper stays visible and only its original native title children are hidden.
    const relocation = relocateEntryIntoNativeTitle(entry)
    if (!relocation.matched) return
    // Also move the panel reveal container into the same fixed wrapper so an expanded history
    // panel stays pinned under the title while the sidebar content scrolls independently.
    // Relocate atomically: if the panel container is not ready yet, restore the title and retry.
    const reveal = findPanelRevealNode()
    if (!reveal) {
      relocation.restore()
      return
    }
    const revealRelocation = relocateEntryIntoNativeTitle(reveal, [entry])
    if (!revealRelocation.matched) {
      relocation.restore()
      return
    }
    restoreTitleRelocation = relocation.restore
    restorePanelRelocation = revealRelocation.restore
    setEntryRelocated(true)
    setClockRightInset(0)
  }

  const hideHostScrollbarVisual = () => {
    const bar = hostScrollBar
    if (!bar || bar.isDestroyed === true || bar.visible === false) return
    try {
      bar.visible = false
    } catch {
      // The scrollbox may be mid-replacement; retry on the next frame.
    }
  }

  const syncHostChrome = () => {
    if (disposed) return
    // Some native layout/scroll updates can restore the scrollbar visibility policy;
    // keep the visual bar hidden while this plugin owns the fixed title row.
    hideHostScrollbarVisual()
    const entry = findEntryNode()
    if (!entry || typeof entry.x !== "number" || typeof entry.width !== "number") return
    let gear: NativeTitleRenderable | undefined
    try {
      gear = props.context.renderer.root.findDescendantById("mcp-skill-bar.manage") as unknown as
        | NativeTitleRenderable
        | undefined
    } catch {
      gear = undefined
    }
    if (!gear || typeof gear.x !== "number" || typeof gear.width !== "number") return
    const entryRight = entry.x + entry.width - 1
    const gearRight = gear.x + gear.width - 1
    const inset = Math.max(0, Math.min(4, Math.round(entryRight - gearRight)))
    if (inset !== clockRightInset()) {
      setClockRightInset(inset)
      props.context.renderer.requestRender()
    }
  }

  const resetHostSidebarScroll = () => {
    const box = hostScrollBox
    if (!box || box.isDestroyed === true) return
    try {
      if (typeof box.scrollTop === "number" && box.scrollTop > 0 && typeof box.scrollTo === "function") {
        box.scrollTo(0)
      }
    } catch {
      // A host scrollbox being replaced must not break collapse.
    }
  }

  onMount(() => {
    applyNativeChrome()
    const retry = () => {
      if (!disposed) applyNativeChrome()
    }
    // The sidebar tree may finish attaching after this component mounts; retry on the next frame.
    props.context.renderer.once(CliRenderEvents.FRAME, retry)
    const renderer = props.context.renderer as unknown as {
      on?: (event: unknown, callback: () => void) => void
      off?: (event: unknown, callback: () => void) => void
    }
    if (typeof renderer.on === "function") renderer.on(CliRenderEvents.FRAME, syncHostChrome)
    props.context.renderer.requestRender()
    onCleanup(() => {
      props.context.renderer.off(CliRenderEvents.FRAME, retry)
      if (typeof renderer.off === "function") renderer.off(CliRenderEvents.FRAME, syncHostChrome)
    })
  })

  onCleanup(() => {
    disposed = true
    stopAnimationTimer()
    pressing = false
    setPressLevel(0)
    props.onClose()
    unsubscribeHistory()
    history.dispose()
    // Move the panel and title row back before Solid disposes this component, then restore host chrome.
    restorePanelRelocation?.()
    restorePanelRelocation = undefined
    restoreTitleRelocation?.()
    restoreTitleRelocation = undefined
    restoreSidebarScrollbar?.()
    restoreSidebarScrollbar = undefined
    hostScrollBox = undefined
    hostScrollBar = undefined
    entryNode = undefined
    panelRevealNode = undefined
    panelNode = undefined
  })

  // ---- Cross-fade colors ----

  const sidebarBackground = () => theme().background.raised.base
  const countColor = () =>
    mixColor(clockHovered() ? theme().text.base : theme().text.muted, sidebarBackground(), progress())
  const iconForeground = () =>
    brightenColor(props.open() || clockHovered() ? theme().text.base : theme().text.muted, pressLevel() * 0.35)
  const iconBackground = () =>
    // Interpolate RGB from the sidebar background to the active highlight. Collapsed settles
    // exactly on the sidebar background (invisible), avoiding alpha-only fills that some
    // host renderers keep painting as a solid block after a transition.
    mixColor(sidebarBackground(), theme().background.raised.max, progress())

  return (
    // Slot root: hidden once its children have moved into the fixed native-title wrapper, so it
    // contributes no blank row or gap to the sidebar content.
    <box
      id="title-messages.panel-root"
      visible={!entryRelocated()}
      width="100%"
      flexDirection="column"
      flexShrink={0}
      gap={panelMounted() ? 1 : 0}
    >
      {/* Inside the native-title wrapper its paddingRight=2 already matches the content edge;
          keep paddingRight=1 only in the un-relocated fallback position. */}
      <box
        id="title-messages.entry"
        ref={(value) => {
          entryNode = value as unknown as NativeTitleRenderable
        }}
        width="100%"
        flexDirection="row"
        alignItems="center"
        height={1}
        flexShrink={0}
        gap={1}
        paddingRight={entryRelocated() ? 0 : 1}
        onMouseUp={(event) => leftClick(event, togglePanel)}
      >
        <text flexGrow={1} flexShrink={1} minWidth={0} wrapMode="none" truncate fg={theme().text.base}>
          <b>{title()}</b>
        </text>
        <box
          id="title-messages.clock"
          flexShrink={0}
          flexDirection="row"
          alignItems="center"
          gap={1}
          height={1}
          paddingLeft={1}
          paddingRight={entryRelocated() ? clockRightInset() : 1}
          onMouseOver={() => setClockHovered(true)}
          onMouseOut={() => setClockHovered(false)}
          onMouseDown={() => triggerPress()}
          onMouseUp={(event) =>
            leftClick(event, () => {
              triggerPress()
              togglePanel()
            })
          }
        >
          {/* Count stays mounted to keep layout width stable; it fades into the sidebar background. */}
          <text
            id="title-messages.clock-count"
            wrapMode="none"
            flexShrink={0}
            fg={countColor()}
            selectable={false}
          >
            {String(count())}
          </text>
          {/* Active background wraps only the icon so the faded count keeps its layout slot outside it. */}
          <box
            id="title-messages.clock-icon"
            flexShrink={0}
            width={HISTORY_ICON_SLOT_WIDTH}
            height={1}
            backgroundColor={iconBackground()}
          >
            <text
              id="title-messages.clock-glyph"
              wrapMode="none"
              flexShrink={0}
              fg={iconForeground()}
              selectable={false}
            >
              {HISTORY_ICON_GLYPH}
            </text>
          </box>
        </box>
      </box>

      <box
        id="title-messages.panel-reveal"
        ref={(value) => {
          panelRevealNode = value as unknown as NativeTitleRenderable
        }}
        width="100%"
        visible={panelMounted()}
        height={panelMounted() ? revealHeight() : 0}
        marginTop={panelMounted() ? 1 : 0}
        flexShrink={0}
        overflow="hidden"
      >
        <Show when={panelMounted()}>
          <MessagesPanel
            ctx={props.context}
            sessionID={sessionID()}
            nodes={nodes}
            loading={loading}
            open={props.open}
            onClose={props.onClose}
            revealProgress={progress}
            rootRef={(value) => {
              panelNode = value
              if (value && !value.isDestroyed) {
                const height = Math.floor(value.height)
                if (height > 0) setPanelHeight(height)
              }
            }}
            onHeightChange={(height) => {
              if (Number.isFinite(height) && height > 0) setPanelHeight(Math.floor(height))
            }}
          />
        </Show>
      </box>
    </box>
  )
}
