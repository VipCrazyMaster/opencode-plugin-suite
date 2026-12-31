import { describe, expect, test } from "bun:test"
import {
  findNativeSidebarChrome,
  hideNativeSidebarScrollbar,
  hideNativeSidebarTitle,
  isSidebarScrollBox,
  relocateEntryIntoNativeTitle,
  type NativeTitleRenderable,
} from "../src/sidebar-chrome"

class FakeNode implements NativeTitleRenderable {
  readonly id?: string
  visible = true
  isDestroyed = false
  parent: FakeNode | null = null
  children: FakeNode[] = []
  scrollTop?: number
  scrollHeight?: number
  scrollTo?: (...args: unknown[]) => void

  constructor(id?: string) {
    this.id = id
  }

  append(child: FakeNode): FakeNode {
    child.parent = this
    this.children.push(child)
    return child
  }

  add(child: FakeNode, index?: number): number {
    if (child.parent) {
      const previous = child.parent
      previous.children = previous.children.filter((item) => item !== child)
    }
    child.parent = this
    if (index !== undefined) this.children.splice(index, 0, child)
    else this.children.push(child)
    return this.children.indexOf(child)
  }

  insertBefore(child: FakeNode, anchor?: FakeNode): number {
    if (!anchor) return this.add(child)
    const index = this.children.indexOf(anchor)
    if (index < 0) return -1
    return this.add(child, index)
  }

  getChildren(): readonly NativeTitleRenderable[] {
    return this.children
  }
}

function makeScrollBox(id = "sidebar.scroll"): FakeNode {
  const box = new FakeNode(id)
  box.scrollTop = 0
  box.scrollHeight = 200
  box.scrollTo = () => {}
  return box
}

function makeTree(options: { footer?: boolean; after?: boolean } = {}) {
  const outer = new FakeNode("sidebar.outer")
  const title = outer.append(new FakeNode("native-title"))
  const extra = outer.append(new FakeNode("extra-before"))
  const scrollbox = outer.append(makeScrollBox())
  const content = scrollbox.append(new FakeNode("sidebar.content-box"))
  const entry = content.append(new FakeNode("title-messages.entry"))
  const footer = options.footer === false ? undefined : outer.append(new FakeNode("sidebar.footer"))
  const after = options.after === false ? undefined : outer.append(new FakeNode("after-footer"))
  return { outer, title, extra, scrollbox, content, entry, footer, after }
}

describe("isSidebarScrollBox", () => {
  test("recognizes scrollboxes by numeric scrollTop/scrollHeight and scrollTo function", () => {
    expect(isSidebarScrollBox(makeScrollBox())).toBe(true)
    expect(isSidebarScrollBox(new FakeNode("plain"))).toBe(false)
    const partial = new FakeNode("partial")
    partial.scrollTop = 0
    partial.scrollHeight = 10
    expect(isSidebarScrollBox(partial)).toBe(false)
    expect(isSidebarScrollBox(null)).toBe(false)
    expect(isSidebarScrollBox(undefined)).toBe(false)
  })
})

describe("findNativeSidebarChrome", () => {
  test("ascends from the entry to the scrollbox and returns preceding outer siblings", () => {
    const tree = makeTree()
    const chrome = findNativeSidebarChrome(tree.entry)
    expect(chrome?.scrollbox).toBe(tree.scrollbox)
    expect(chrome?.outer).toBe(tree.outer)
    expect(chrome?.preceding).toEqual([tree.title, tree.extra])
  })

  test("returns undefined when the entry has no scrollbox ancestor or outer children", () => {
    expect(findNativeSidebarChrome(undefined)).toBeUndefined()
    expect(findNativeSidebarChrome(null)).toBeUndefined()

    const detached = new FakeNode("detached")
    expect(findNativeSidebarChrome(detached)).toBeUndefined()

    // Scrollbox without an outer parent.
    const scrollboxOnly = makeScrollBox()
    const entry = scrollboxOnly.append(new FakeNode("content")).append(new FakeNode("title-messages.entry"))
    expect(findNativeSidebarChrome(entry)).toBeUndefined()
  })

  test("returns undefined when outer.getChildren throws", () => {
    const scrollbox = makeScrollBox()
    const entry = scrollbox.append(new FakeNode("content")).append(new FakeNode("entry"))
    const outer = new FakeNode("outer")
    outer.append(scrollbox)
    outer.getChildren = () => {
      throw new Error("tree busy")
    }
    expect(findNativeSidebarChrome(entry)).toBeUndefined()
  })
})

describe("hideNativeSidebarTitle", () => {
  test("hides preceding siblings and leaves footer/after siblings visible", () => {
    const tree = makeTree()
    const handle = hideNativeSidebarTitle(tree.entry)
    expect(handle.matched).toBe(true)
    expect(handle.hidden).toEqual([tree.title, tree.extra])
    expect(tree.title.visible).toBe(false)
    expect(tree.extra?.visible).toBe(false)
    expect(tree.scrollbox.visible).toBe(true)
    expect(tree.footer?.visible).toBe(true)
    expect(tree.after?.visible).toBe(true)
    expect(tree.content.visible).toBe(true)
    expect(tree.entry.visible).toBe(true)
  })

  test("restore re-shows hidden nodes and is idempotent", () => {
    const tree = makeTree()
    const handle = hideNativeSidebarTitle(tree.entry)
    handle.restore()
    expect(tree.title.visible).toBe(true)
    expect(tree.extra?.visible).toBe(true)
    expect(tree.footer?.visible).toBe(true)
    expect(tree.after?.visible).toBe(true)

    // Calling restore again does not change anything, even if the node was hidden again externally.
    tree.title.visible = false
    handle.restore()
    expect(tree.title.visible).toBe(false)
  })

  test("restore skips destroyed nodes", () => {
    const tree = makeTree()
    const handle = hideNativeSidebarTitle(tree.entry)
    tree.title.isDestroyed = true
    handle.restore()
    expect(tree.title.visible).toBe(false)
    expect(tree.extra?.visible).toBe(true)
  })

  test("already hidden preceding siblings are left alone and not stored", () => {
    const tree = makeTree()
    tree.title.visible = false
    const handle = hideNativeSidebarTitle(tree.entry)
    expect(handle.matched).toBe(true)
    expect(handle.hidden).toEqual([tree.extra])
    expect(tree.extra?.visible).toBe(false)
    handle.restore()
    expect(tree.title.visible).toBe(false)
    expect(tree.extra?.visible).toBe(true)
  })

  test("scrollbox as the first child has nothing to hide", () => {
    const outer = new FakeNode("outer")
    const scrollbox = outer.append(makeScrollBox())
    const entry = scrollbox.append(new FakeNode("content")).append(new FakeNode("title-messages.entry"))
    const footer = outer.append(new FakeNode("footer"))
    const handle = hideNativeSidebarTitle(entry)
    expect(handle.matched).toBe(true)
    expect(handle.hidden).toEqual([])
    expect(footer.visible).toBe(true)
    handle.restore()
    expect(footer.visible).toBe(true)
  })

  test("no-op when entry or scrollbox is missing, or outer does not list the scrollbox", () => {
    expect(hideNativeSidebarTitle(undefined).matched).toBe(false)
    expect(hideNativeSidebarTitle(undefined).hidden).toEqual([])
    expect(() => hideNativeSidebarTitle(undefined).restore()).not.toThrow()

    const title = new FakeNode("title")
    const noScroll = new FakeNode("outer")
    noScroll.append(title)
    const entry = noScroll.append(new FakeNode("content")).append(new FakeNode("entry"))
    const missing = hideNativeSidebarTitle(entry)
    expect(missing.matched).toBe(false)
    expect(title.visible).toBe(true)
    expect(() => missing.restore()).not.toThrow()

    const scrollbox = makeScrollBox()
    const content = scrollbox.append(new FakeNode("content"))
    const orphanEntry = content.append(new FakeNode("entry"))
    const orphan = hideNativeSidebarTitle(orphanEntry)
    expect(orphan.matched).toBe(false)
    expect(orphan.hidden).toEqual([])
    expect(() => orphan.restore()).not.toThrow()
  })

  test("no-op when the scrollbox is not among outer's direct children", () => {
    const outer = new FakeNode("outer")
    const title = outer.append(new FakeNode("title"))
    const scrollbox = makeScrollBox()
    scrollbox.parent = outer
    // Not appended to outer.children.
    const entry = scrollbox.append(new FakeNode("content")).append(new FakeNode("entry"))
    const handle = hideNativeSidebarTitle(entry)
    expect(handle.matched).toBe(false)
    expect(title.visible).toBe(true)
  })
})

describe("relocateEntryIntoNativeTitle", () => {
  test("preserve keeps an already relocated node visible and in place", () => {
    const outer = new FakeNode("outer")
    const wrapper = outer.append(new FakeNode("native-wrapper"))
    const nativeChild = wrapper.append(new FakeNode("title-shimmer"))
    const scrollbox = outer.append(makeScrollBox())
    const content = scrollbox.append(new FakeNode("content"))
    const panelRoot = content.append(new FakeNode("panel-root"))
    const entry = panelRoot.append(new FakeNode("title-messages.entry"))
    const reveal = panelRoot.append(new FakeNode("title-messages.panel-reveal"))

    const first = relocateEntryIntoNativeTitle(entry)
    expect(first.matched).toBe(true)
    const second = relocateEntryIntoNativeTitle(reveal, [entry])
    expect(second.matched).toBe(true)
    expect(entry.visible).toBe(true)
    expect(reveal.visible).toBe(true)
    expect(wrapper.getChildren()).toEqual([nativeChild, entry, reveal])
    expect(second.hiddenNativeChildren).toEqual([])

    second.restore()
    first.restore()
    expect(panelRoot.getChildren()).toEqual([entry, reveal])
    expect(nativeChild.visible).toBe(true)
  })

  test("moves the entry into the visible wrapper, hides native children and restores both", () => {
    const outer = new FakeNode("outer")
    const wrapper = outer.append(new FakeNode("native-wrapper"))
    const nativeChild = wrapper.append(new FakeNode("title-shimmer"))
    const scrollbox = outer.append(makeScrollBox())
    const content = scrollbox.append(new FakeNode("content"))
    const originalParent = content.append(new FakeNode("panel-root"))
    const entry = originalParent.append(new FakeNode("title-messages.entry"))
    const nextSibling = originalParent.append(new FakeNode("next-sibling"))
    outer.append(new FakeNode("footer"))

    const handle = relocateEntryIntoNativeTitle(entry)
    expect(handle.matched).toBe(true)
    expect(handle.wrapper).toBe(wrapper)
    expect(wrapper.visible).toBe(true)
    expect(nativeChild.visible).toBe(false)
    expect(handle.hiddenNativeChildren).toEqual([nativeChild])
    expect(entry.parent).toBe(wrapper)
    expect(wrapper.getChildren()).toEqual([nativeChild, entry])

    handle.restore()
    expect(entry.parent).toBe(originalParent)
    expect(originalParent.getChildren()).toEqual([entry, nextSibling])
    expect(nativeChild.visible).toBe(true)
    expect(wrapper.visible).toBe(true)

    // Idempotent restore.
    handle.restore()
    expect(nativeChild.visible).toBe(true)
  })

  test("no-ops when the entry, wrapper or movable parent is missing", () => {
    expect(relocateEntryIntoNativeTitle(undefined).matched).toBe(false)

    const detached = new FakeNode("entry")
    expect(relocateEntryIntoNativeTitle(detached).matched).toBe(false)

    // Scrollbox as first outer child means no preceding native-title wrapper.
    const outer = new FakeNode("outer")
    const scrollbox = outer.append(makeScrollBox())
    const entry = scrollbox.append(new FakeNode("content")).append(new FakeNode("entry"))
    const noWrapper = relocateEntryIntoNativeTitle(entry)
    expect(noWrapper.matched).toBe(false)
    expect(entry.parent?.id).toBe("content")
  })
})

describe("hideNativeSidebarScrollbar", () => {
  test("hides only the visual scrollbar and restores automatic visibility", () => {
    const scrollbox = makeScrollBox()
    let resets = 0
    const bar = {
      visible: true as boolean | null,
      resetVisibilityControl: () => {
        resets++
        bar.visible = null
      },
    }
    ;(scrollbox as unknown as { verticalScrollBar: typeof bar }).verticalScrollBar = bar
    const restore = hideNativeSidebarScrollbar(scrollbox)
    expect(bar.visible).toBe(false)
    expect(scrollbox.scrollTop).toBe(0)
    restore()
    expect(bar.visible).toBeNull()
    expect(resets).toBe(1)
    restore()
    expect(resets).toBe(1)
  })

  test("falls back to nullable visible and no-ops without a scrollbar", () => {
    const plain = makeScrollBox()
    expect(() => hideNativeSidebarScrollbar(plain)()).not.toThrow()

    const scrollbox = makeScrollBox()
    const bar = { visible: true as boolean | null }
    ;(scrollbox as unknown as { verticalScrollBar: typeof bar }).verticalScrollBar = bar
    const restore = hideNativeSidebarScrollbar(scrollbox)
    expect(bar.visible).toBe(false)
    restore()
    expect(bar.visible).toBeNull()
  })
})
