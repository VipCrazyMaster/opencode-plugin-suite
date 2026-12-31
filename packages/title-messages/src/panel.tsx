/** @jsxImportSource @opentui/solid */
import { CliRenderEvents } from "@opentui/core"
import type { BoxRenderable, InputRenderable, Renderable, ScrollBoxRenderable } from "@opentui/core"
import type { Plugin } from "@opencode/plugin/tui"
import { For, Show, createEffect, createMemo, createSignal, onCleanup } from "solid-js"
import type { Accessor } from "solid-js"
import { mixColor } from "./animation"
import { leftClick } from "./click"
import { jumpToMessage } from "./jump"
import { buildMessageList, type MessageRow, type UserMessageNode } from "./timeline"

const PAGE_STEP = 10
export const PANEL_LIST_MAX_ROWS = 10
export const PANEL_FOOTER_HINT = "↑↓ Select   ↵ Jump   Esc Close"

export interface MessagesPanelProps {
  readonly ctx: Plugin.Context
  readonly sessionID: string
  readonly nodes: Accessor<readonly UserMessageNode[]>
  readonly loading: Accessor<boolean>
  readonly open: Accessor<boolean>
  readonly onClose: () => void
  /** Eased reveal progress: 0 = transparent at the sidebar background, 1 = fully visible. */
  readonly revealProgress?: Accessor<number>
  /** Receives the panel root for natural-height measurement by the reveal container. */
  readonly rootRef?: (value: BoxRenderable) => void
  /** Reports the panel root's measured height changes. */
  readonly onHeightChange?: (height: number) => void
}

/**
 * Inline message history panel rendered in the sidebar under the title row while open.
 * Jumping keeps the panel open; Esc or toggling the clock closes it and restores focus.
 */
export function MessagesPanel(props: MessagesPanelProps) {
  const theme = () => props.ctx.theme
  const [query, setQuery] = createSignal("")
  const [selected, setSelected] = createSignal(0)
  const [searchInputRef, setSearchInputRef] = createSignal<InputRenderable | null>(null)
  // "Today" / "Yesterday" are evaluated against the moment the panel opened.
  const openedAt = Date.now()
  const model = createMemo(() => buildMessageList(props.nodes(), query(), openedAt))
  const rows = () => model().rows
  const reveal = () => props.revealProgress?.() ?? 1
  const headerTitleColor = () => mixColor(theme().background.raised.base, theme().text.base, reveal())
  const headerCountColor = () => mixColor(theme().background.raised.base, theme().text.muted, reveal())
  let scroll: ScrollBoxRenderable | undefined
  let root: BoxRenderable | undefined
  let unmounted = false
  let focusRestoreTimer: ReturnType<typeof setTimeout> | undefined
  // Captured before this panel focuses its search input.
  const previousFocus: Renderable | null = props.ctx.renderer.currentFocusedRenderable

  const currentIndex = () => {
    const count = rows().length
    if (count === 0) return -1
    return Math.max(0, Math.min(selected(), count - 1))
  }
  const selectedRow = () => rows()[currentIndex()]

  const close = () => {
    if (unmounted) return
    props.onClose()
  }

  const selectRow = (index: number) => {
    const count = rows().length
    if (count === 0) return
    setSelected(Math.max(0, Math.min(index, count - 1)))
  }

  const move = (delta: number) => {
    const index = currentIndex()
    if (index < 0) return
    selectRow(index + delta)
  }

  /** After a jump the host may move focus to the transcript; return it to the search input once. */
  const refocusSearchAfterJump = () => {
    if (unmounted || !props.open()) return
    const focus = () => {
      if (unmounted || !props.open()) return
      const input = searchInputRef()
      if (!input || input.isDestroyed) return
      try {
        input.focus()
        // Select-all only for jump-triggered refocus so typing replaces the previous query.
        const selectAll = (input as unknown as { selectAll?: () => void }).selectAll
        if (typeof selectAll === "function") selectAll.call(input)
      } catch {
        // Focus/selection is best-effort while the host settles navigation.
      }
    }
    queueMicrotask(focus)
    // Bounded fallback if the host finishes its focus handoff one tick later (no recurring trap).
    setTimeout(focus, 0)
  }

  const jump = (row?: MessageRow) => {
    const target = row ?? selectedRow()
    if (!target) return
    // The panel stays open so the transcript can be browsed with the list still visible.
    void (async () => {
      try {
        await jumpToMessage(props.ctx, props.sessionID, target.id)
      } finally {
        refocusSearchAfterJump()
      }
    })()
  }

  const onSearchInput = (value: string) => {
    setQuery(value)
    setSelected(0)
  }

  // Keep the selection valid when the pool or the filtered rows change.
  createEffect(() => {
    const count = rows().length
    if (count === 0) {
      if (selected() !== 0) setSelected(0)
      return
    }
    if (selected() > count - 1) setSelected(count - 1)
    else if (selected() < 0) setSelected(0)
  })

  // Keep the selected row visible inside the capped inner scrollbox.
  createEffect(() => {
    const row = selectedRow()
    if (!row) return
    const targetID = `title-messages.row.${row.id}`
    const reveal = () => {
      if (!scroll || scroll.isDestroyed) return
      // Keep the first date header visible when the top (newest) row is selected.
      if (row.index === 0) scroll.scrollTo(0)
      else scroll.scrollChildIntoView(targetID)
    }
    props.ctx.renderer.once(CliRenderEvents.FRAME, reveal)
    props.ctx.renderer.requestRender()
    onCleanup(() => props.ctx.renderer.off(CliRenderEvents.FRAME, reveal))
  })

  // Focus management: focus on open; release focus / restore previous focus as soon as close starts
  // (the panel may stay mounted briefly for its exit animation).
  const focusSearch = () => {
    queueMicrotask(() => {
      if (unmounted || !props.open()) return
      const input = searchInputRef()
      if (!input || input.isDestroyed) return
      try {
        input.focus()
      } catch {
        // Focus is best-effort while the renderer mounts.
      }
    })
  }

  const releaseFocus = () => {
    const input = searchInputRef()
    if (input && !input.isDestroyed) {
      try {
        input.blur()
      } catch {
        // The input may already be detaching.
      }
    }
    const restore = previousFocus
    if (!restore) return
    if (focusRestoreTimer) clearTimeout(focusRestoreTimer)
    focusRestoreTimer = setTimeout(() => {
      focusRestoreTimer = undefined
      if (restore.isDestroyed) return
      try {
        const current = props.ctx.renderer.currentFocusedRenderable
        // Restore only when nothing else took focus (the search input itself does not count).
        if (current && current !== input && current !== restore) return
        restore.focus()
      } catch {
        // Focus restoration is best-effort.
      }
    }, 1)
  }

  createEffect(() => {
    if (props.open()) {
      if (focusRestoreTimer) {
        clearTimeout(focusRestoreTimer)
        focusRestoreTimer = undefined
      }
      focusSearch()
    } else if (!unmounted) {
      releaseFocus()
    }
  })

  onCleanup(() => {
    unmounted = true
    if (focusRestoreTimer) {
      clearTimeout(focusRestoreTimer)
      focusRestoreTimer = undefined
    }
    releaseFocus()
  })

  // Only active while the search input (or a descendant) is focused, so prompt typing is never hijacked.
  props.ctx.keymap.layer(() => ({
    mode: "global",
    priority: 10,
    enabled: () => props.open(),
    target: () => searchInputRef() ?? undefined,
    commands: [
      { bind: "escape", run: () => close() },
      { bind: "up,ctrl+p", run: () => move(-1) },
      { bind: "down,ctrl+n", run: () => move(1) },
      { bind: "home", run: () => selectRow(0) },
      { bind: "end", run: () => selectRow(rows().length - 1) },
      { bind: "pageup", run: () => move(-PAGE_STEP) },
      { bind: "pagedown", run: () => move(PAGE_STEP) },
      { bind: "return", run: () => jump() },
    ],
  }))

  const selectedBg = () => theme().background.action.primary.focused
  const selectedFg = () => theme().text.action.primary.focused
  const numberFg = (isSelected: boolean) => (isSelected ? selectedFg() : theme().hue.accent[200])
  const summaryFg = (isSelected: boolean) => (isSelected ? selectedFg() : theme().text.base)
  const metaFg = (isSelected: boolean) => (isSelected ? selectedFg() : theme().text.muted)
  const emptyText = () => (query().trim().length > 0 ? "No matching messages" : "No messages")

  // The inner list is capped so the header, search box and footer stay visible in the sidebar.
  const listLineCount = () => {
    const itemCount = model().items.length
    if (props.loading()) return itemCount + 1
    if (rows().length === 0) return 1
    return itemCount
  }
  const listHeight = () => Math.max(1, Math.min(PANEL_LIST_MAX_ROWS, listLineCount()))

  return (
    <box
      id="title-messages.panel"
      ref={(value) => {
        root = value
        props.rootRef?.(value)
      }}
      onSizeChange={() => {
        if (root && !root.isDestroyed) props.onHeightChange?.(root.height)
      }}
      width="100%"
      flexDirection="column"
      flexShrink={0}
      gap={1}
      paddingRight={1}
      paddingBottom={1}
    >
      <box flexDirection="row" height={1} flexShrink={0} justifyContent="space-between">
        <text fg={headerTitleColor()}>
          <b>Session Messages</b>
        </text>
        <text fg={headerCountColor()}>{`${model().total} messages`}</text>
      </box>

      <box
        id="title-messages.search-box"
        width="100%"
        flexShrink={0}
        height={3}
        border
        borderStyle="single"
        borderColor={theme().border.base}
        backgroundColor={theme().background.raised.base}
        paddingX={1}
        onMouseDown={(event) => {
          if (!props.open()) {
            event.stopPropagation()
            return
          }
          // Runs on the box after the input's own mouse/cursor handling; don't preventDefault.
          const input = searchInputRef()
          if (input && !input.isDestroyed) {
            try {
              input.focus()
            } catch {
              // Focus is best-effort.
            }
          }
          event.stopPropagation()
        }}
      >
        <input
          id="title-messages.search"
          value={query()}
          placeholder="Search messages..."
          width="100%"
          onInput={onSearchInput}
          ref={(value) => setSearchInputRef(value)}
        />
      </box>

      <scrollbox
        id="title-messages.list"
        ref={(value) => {
          scroll = value
        }}
        width="100%"
        height={listHeight()}
        flexShrink={0}
        minHeight={0}
        scrollX={false}
        focusable={false}
        verticalScrollbarOptions={{ visible: false }}
        horizontalScrollbarOptions={{ visible: false }}
        onMouseScroll={(event) => event.stopPropagation()}
      >
        <Show when={props.loading()}>
          <box id="title-messages.loading" width="100%" height={1} flexShrink={0} paddingX={1}>
            <text fg={theme().text.muted}>Loading session history…</text>
          </box>
        </Show>
        <Show when={!props.loading() && rows().length === 0}>
          <box id="title-messages.empty" width="100%" height={1} flexShrink={0} paddingX={1}>
            <text fg={theme().text.muted}>{emptyText()}</text>
          </box>
        </Show>
        <For each={model().items}>
          {(item) => {
            if (item.kind === "header") {
              return (
                <box width="100%" height={1} flexShrink={0} paddingX={1}>
                  <text fg={theme().text.muted}>
                    <b>{item.label}</b>
                  </text>
                </box>
              )
            }
            const row = item.row
            const isSelected = () => currentIndex() === row.index
            return (
              <box
                id={`title-messages.row.${row.id}`}
                width="100%"
                height={1}
                flexShrink={0}
                flexDirection="row"
                gap={1}
                paddingX={1}
                backgroundColor={isSelected() ? selectedBg() : undefined}
                onMouseMove={() => {
                  if (props.open()) selectRow(row.index)
                }}
                onMouseDown={(event) =>
                  leftClick(event, () => {
                    if (props.open()) selectRow(row.index)
                  })
                }
                onMouseUp={(event) =>
                  leftClick(event, () => {
                    if (!props.open()) return
                    selectRow(row.index)
                    jump(row)
                  })
                }
              >
                <text flexShrink={0} fg={numberFg(isSelected())}>
                  {String(row.number)}
                </text>
                <text flexGrow={1} minWidth={0} wrapMode="none" truncate fg={summaryFg(isSelected())}>
                  {row.summary}
                </text>
                <text flexShrink={0} fg={metaFg(isSelected())}>
                  {row.time}
                </text>
              </box>
            )
          }}
        </For>
      </scrollbox>

      <box height={1} flexShrink={0} paddingX={1}>
        <text fg={theme().text.muted}>{PANEL_FOOTER_HINT}</text>
      </box>
    </box>
  )
}
