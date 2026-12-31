/**
 * Runtime helper for hiding the host sidebar's native title in OpenCode v2.6.7.
 *
 * v2.6.7 has no `sidebar_title` slot. The host sidebar layout is:
 *   outer sidebar box
 *     ├─ title wrapper box   (native title)
 *     ├─ scrollbox
 *     │    └─ content box
 *     │         └─ plugin entry (id="title-messages.entry")
 *     └─ footer box
 *
 * Starting at the plugin entry we ascend to the ancestor scrollbox, read the
 * outer sidebar box from its `parent`, and hide every direct child that comes
 * before the scrollbox (the native title wrapper). Cleanup restores the nodes.
 * Any layout mismatch is a safe no-op.
 */

/** Visual-only scrollbar facade exposed by OpenTUI's ScrollBoxRenderable. */
export interface NativeSidebarScrollbar {
  visible: boolean | null | undefined
  readonly isDestroyed?: boolean
  resetVisibilityControl?: () => void
}

export interface NativeTitleRenderable {
  readonly id?: string
  readonly x?: number
  readonly width?: number
  visible: boolean
  readonly isDestroyed?: boolean
  readonly parent?: NativeTitleRenderable | null
  getChildren?: () => readonly NativeTitleRenderable[]
  add?: (child: any, index?: number) => any
  insertBefore?: (child: any, anchor?: any) => any
  remove?: (child: any) => void
  readonly scrollTop?: number
  readonly scrollHeight?: number
  readonly scrollTo?: (position: number | { x: number; y: number }) => void
  readonly verticalScrollBar?: NativeSidebarScrollbar
}

export interface NativeTitleHandle {
  /** True when the scrollbox + outer sidebar layout was matched. */
  readonly matched: boolean
  /** Direct children before the scrollbox that this call switched to `visible = false`. */
  readonly hidden: readonly NativeTitleRenderable[]
  /** Restores hidden nodes to `visible = true` when still alive. Idempotent. */
  readonly restore: () => void
}

export interface NativeSidebarChrome {
  readonly scrollbox: NativeTitleRenderable
  readonly outer: NativeTitleRenderable
  readonly preceding: readonly NativeTitleRenderable[]
}

export function isSidebarScrollBox(node: NativeTitleRenderable | null | undefined): boolean {
  return (
    !!node &&
    typeof node.scrollTop === "number" &&
    typeof node.scrollHeight === "number" &&
    typeof node.scrollTo === "function"
  )
}

/** Locates the host sidebar scrollbox and the siblings before it from a plugin entry node. */
export function findNativeSidebarChrome(
  entry: NativeTitleRenderable | null | undefined,
): NativeSidebarChrome | undefined {
  if (!entry) return undefined
  let scrollbox: NativeTitleRenderable | null | undefined = entry.parent
  while (scrollbox && !isSidebarScrollBox(scrollbox)) {
    scrollbox = scrollbox.parent
  }
  if (!scrollbox || !isSidebarScrollBox(scrollbox)) return undefined
  const outer = scrollbox.parent
  if (!outer || typeof outer.getChildren !== "function") return undefined
  let children: readonly NativeTitleRenderable[]
  try {
    children = outer.getChildren()
  } catch {
    return undefined
  }
  const index = children.indexOf(scrollbox)
  if (index < 0) return undefined
  return { scrollbox, outer, preceding: children.slice(0, index) }
}

const noop = () => {}

/**
 * Hides only the outer sidebar scrollbox's visual scrollbar indicator (`verticalScrollBar.visible = false`).
 * Wheel/keyboard scrolling still works on the scrollbox; `restore()` returns the bar to auto visibility.
 */
export function hideNativeSidebarScrollbar(
  scrollbox: NativeTitleRenderable | null | undefined,
): () => void {
  const bar = scrollbox?.verticalScrollBar
  if (!bar || typeof bar !== "object") return noop
  try {
    bar.visible = false
  } catch {
    return noop
  }
  let restored = false
  return () => {
    if (restored) return
    restored = true
    if (scrollbox?.isDestroyed === true || bar.isDestroyed === true) return
    try {
      if (typeof bar.resetVisibilityControl === "function") bar.resetVisibilityControl()
      else bar.visible = null
    } catch {
      // The scrollbox may be mid-disposal during cleanup.
    }
  }
}

export interface TitleRelocationHandle {
  /** True when the plugin entry was moved into the host's fixed native-title wrapper. */
  readonly matched: boolean
  readonly wrapper?: NativeTitleRenderable
  /** Native title children (e.g. title_shimmer) hidden while the plugin entry occupies the wrapper. */
  readonly hiddenNativeChildren: readonly NativeTitleRenderable[]
  /** Moves the entry back to its original parent and restores native title children visibility. */
  readonly restore: () => void
}

/**
 * Moves the given renderable (the plugin's title entry or its panel) into the host's fixed
 * native-title wrapper (`chrome.preceding[0]`) so it stays visible above the sidebar scrollbox.
 * The wrapper itself stays visible; only its original native title children are hidden.
 * `preserve` lists already-relocated plugin nodes that must stay visible and in place.
 */
export function relocateEntryIntoNativeTitle(
  entry: NativeTitleRenderable | null | undefined,
  preserve: readonly NativeTitleRenderable[] = [],
): TitleRelocationHandle {
  if (!entry || entry.isDestroyed === true) return { matched: false, hiddenNativeChildren: [], restore: noop }
  const chrome = findNativeSidebarChrome(entry)
  if (!chrome || chrome.preceding.length === 0) return { matched: false, hiddenNativeChildren: [], restore: noop }
  const wrapper = chrome.preceding[0]
  if (
    !wrapper ||
    wrapper.isDestroyed === true ||
    typeof wrapper.add !== "function" ||
    typeof wrapper.getChildren !== "function"
  ) {
    return { matched: false, hiddenNativeChildren: [], restore: noop }
  }
  const originalParent = entry.parent
  if (
    !originalParent ||
    originalParent.isDestroyed === true ||
    (typeof originalParent.insertBefore !== "function" && typeof originalParent.add !== "function")
  ) {
    return { matched: false, hiddenNativeChildren: [], restore: noop }
  }

  let originalAnchor: NativeTitleRenderable | undefined
  try {
    const siblings = originalParent.getChildren?.() ?? []
    const index = siblings.indexOf(entry)
    if (index >= 0 && index + 1 < siblings.length) originalAnchor = siblings[index + 1]
  } catch {
    // Original anchor is optional; restore falls back to append.
  }

  const hiddenNativeChildren: NativeTitleRenderable[] = []
  try {
    for (const child of wrapper.getChildren() ?? []) {
      if (
        !child ||
        child === entry ||
        preserve.includes(child) ||
        child.isDestroyed === true ||
        child.visible === false
      ) {
        continue
      }
      try {
        child.visible = false
        hiddenNativeChildren.push(child)
      } catch {
        // Skip nodes that reject visibility writes.
      }
    }
  } catch {
    // A wrapper that cannot list children is handled by the matched check below.
  }

  try {
    wrapper.add(entry)
  } catch {
    for (const child of hiddenNativeChildren) {
      try {
        child.visible = true
      } catch {
        // Restore is best-effort on failure paths.
      }
    }
    return { matched: false, hiddenNativeChildren: [], restore: noop }
  }

  let restored = false
  const restore = () => {
    if (restored) return
    restored = true
    if (entry.isDestroyed !== true && originalParent.isDestroyed !== true) {
      try {
        const anchorAlive =
          originalAnchor !== undefined &&
          originalAnchor.isDestroyed !== true &&
          (originalParent.getChildren?.()?.indexOf(originalAnchor) ?? -1) >= 0
        if (anchorAlive && typeof originalParent.insertBefore === "function") {
          originalParent.insertBefore(entry, originalAnchor)
        } else if (typeof originalParent.add === "function") {
          originalParent.add(entry)
        }
      } catch {
        // The original parent may already be disposing; native title restoration still proceeds.
      }
    }
    for (const child of hiddenNativeChildren) {
      if (child.isDestroyed === true) continue
      try {
        child.visible = true
      } catch {
        // The title wrapper may be mid-disposal during cleanup.
      }
    }
  }

  return { matched: true, wrapper, hiddenNativeChildren, restore }
}

/**
 * Hides the direct children of the outer sidebar box that precede the sidebar scrollbox
 * (the native title wrapper). Returns a handle whose `restore()` re-shows them.
 */
export function hideNativeSidebarTitle(entry: NativeTitleRenderable | null | undefined): NativeTitleHandle {
  const chrome = findNativeSidebarChrome(entry)
  if (!chrome) return { matched: false, hidden: [], restore: noop }

  const hidden: NativeTitleRenderable[] = []
  for (const node of chrome.preceding) {
    if (!node || node.isDestroyed === true || node.visible === false) continue
    try {
      node.visible = false
      hidden.push(node)
    } catch {
      // The host may be replacing layout nodes; skip nodes that reject writes.
    }
  }

  let restored = false
  const restore = () => {
    if (restored) return
    restored = true
    for (const node of hidden) {
      if (node.isDestroyed === true) continue
      try {
        node.visible = true
      } catch {
        // The node may be mid-disposal during cleanup.
      }
    }
  }
  return { matched: true, hidden, restore }
}
