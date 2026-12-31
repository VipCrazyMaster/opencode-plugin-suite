import { describe, expect, test } from "bun:test"
import type { SessionMessageInfo, SessionMessageUser, PromptFileAttachment } from "@opencode/client"
import {
  buildMessageList,
  compareNodes,
  dayKey,
  dayLabel,
  filterByQuery,
  formatTime,
  isUserMessage,
  summary,
  toNode,
  type UserMessageNode,
} from "../src/timeline"

const attachment = (): PromptFileAttachment => ({
  data: "",
  mime: "text/plain",
  source: { type: "inline" },
})

function userMessage(
  id: string,
  text: string,
  created: number,
  files?: PromptFileAttachment[],
): SessionMessageUser {
  return {
    id,
    type: "user",
    text,
    time: { created },
    ...(files ? { files } : {}),
  }
}

function makeNode(id: string, created: number, text: string, files = 0): UserMessageNode {
  return toNode(userMessage(id, text, created, files > 0 ? Array.from({ length: files }, attachment) : undefined))
}

const local = (year: number, month: number, day: number, hour = 0, minute = 0) =>
  new Date(year, month, day, hour, minute, 0, 0).getTime()

describe("summary", () => {
  test("uses the first non-empty trimmed line with whitespace collapsed", () => {
    expect(summary("\n   First   line\t with spaces  \nsecond line")).toBe("First line with spaces")
    expect(summary("single line")).toBe("single line")
    expect(summary("   leading and trailing   ")).toBe("leading and trailing")
  })

  test("falls back to attachment count, then empty message placeholder", () => {
    expect(summary("", 2)).toBe("[attachment ×2]")
    expect(summary("  \n\t ", 1)).toBe("[attachment ×1]")
    expect(summary("")).toBe("(empty message)")
    expect(summary("   \n  ")).toBe("(empty message)")
  })
})

describe("message helpers", () => {
  test("formatTime renders local HH:mm", () => {
    expect(formatTime(local(2026, 11, 30, 9, 5))).toBe("09:05")
    expect(formatTime(local(2026, 0, 2, 23, 59))).toBe("23:59")
  })

  test("dayKey renders the local YYYY-MM-DD date", () => {
    expect(dayKey(local(2026, 11, 30, 9, 5))).toBe("2026-12-30")
    expect(dayKey(local(2026, 0, 2, 0, 0))).toBe("2026-01-02")
  })

  test("dayLabel distinguishes Today, Yesterday and older dates", () => {
    const now = local(2026, 11, 30, 12, 0)
    expect(dayLabel(local(2026, 11, 30, 0, 0), now)).toBe("Today")
    expect(dayLabel(local(2026, 11, 29, 23, 59), now)).toBe("Yesterday")
    expect(dayLabel(local(2026, 11, 28, 12, 0), now)).toBe("2026-12-28")
  })

  test("dayLabel handles month and year boundaries", () => {
    const newYear = local(2027, 0, 1, 0, 30)
    expect(dayLabel(local(2026, 11, 31, 23, 59), newYear)).toBe("Yesterday")
    expect(dayLabel(local(2026, 11, 30, 12, 0), newYear)).toBe("2026-12-30")

    const marchFirst = local(2026, 2, 1, 8, 0)
    expect(dayLabel(local(2026, 1, 28, 12, 0), marchFirst)).toBe("Yesterday")
    expect(dayLabel(local(2026, 1, 27, 12, 0), marchFirst)).toBe("2026-02-27")
  })

  test("isUserMessage narrows only user messages", () => {
    const user = userMessage("m1", "hi", 1)
    const assistant = { id: "a1", type: "assistant", time: { created: 2 } } as unknown as SessionMessageInfo
    expect(isUserMessage(user)).toBe(true)
    expect(isUserMessage(assistant)).toBe(false)
  })

  test("toNode stores summary, searchable text and navigability", () => {
    const node = toNode(userMessage("m1", "First line\nSecond NEEDLE line", 100))
    expect(node.id).toBe("m1")
    expect(node.created).toBe(100)
    expect(node.summary).toBe("First line")
    expect(node.searchText).toContain("needle")
    expect(node.searchText).toContain("first line")
    expect(node.navigable).toBe(true)
  })

  test("whitespace-only and attachment messages are not navigable", () => {
    expect(toNode(userMessage("m1", "   \n\t", 1)).navigable).toBe(false)
    const attachmentNode = toNode(userMessage("m2", "", 2, [attachment(), attachment()]))
    expect(attachmentNode.summary).toBe("[attachment ×2]")
    expect(attachmentNode.navigable).toBe(false)
    expect(attachmentNode.searchText).toContain("[attachment ×2]")
    expect(toNode(userMessage("m3", "  ", 3)).summary).toBe("(empty message)")
  })

  test("compareNodes orders chronologically with id tie-break", () => {
    const a = makeNode("b", 10, "b")
    const b = makeNode("a", 10, "a")
    const c = makeNode("c", 5, "c")
    expect([a, b, c].sort(compareNodes).map((node) => node.id)).toEqual(["c", "a", "b"])
  })
})

describe("buildMessageList", () => {
  const now = local(2026, 11, 30, 12, 0)
  const nodes = [
    makeNode("m1", local(2026, 11, 29, 10, 0), "alpha first"),
    makeNode("m2", local(2026, 11, 29, 11, 0), "beta second"),
    makeNode("m3", local(2026, 11, 30, 9, 0), "gamma third"),
    makeNode("m4", local(2026, 11, 30, 10, 0), "delta fourth"),
  ]

  test("lists newest first with date headers and descending numbers", () => {
    const model = buildMessageList(nodes, "", now)
    expect(model.total).toBe(4)
    expect(model.rows.map((row) => row.id)).toEqual(["m4", "m3", "m2", "m1"])
    expect(model.rows.map((row) => row.number)).toEqual([4, 3, 2, 1])
    expect(model.rows.map((row) => row.time)).toEqual(["10:00", "09:00", "11:00", "10:00"])
    expect(model.rows.map((row) => row.index)).toEqual([0, 1, 2, 3])
    expect(
      model.items.map((item) => (item.kind === "header" ? `#${item.label}` : `${item.row.number}:${item.row.id}`)),
    ).toEqual(["#Today", "4:m4", "3:m3", "#Yesterday", "2:m2", "1:m1"])
  })

  test("filtering is case-insensitive and keeps original chronological numbers", () => {
    const model = buildMessageList(nodes, "  ALPHA ", now)
    expect(model.total).toBe(4)
    expect(model.rows.map((row) => row.id)).toEqual(["m1"])
    expect(model.rows[0]?.number).toBe(1)
    expect(model.rows[0]?.index).toBe(0)
    expect(model.items.map((item) => item.kind)).toEqual(["header", "row"])
    if (model.items[0]?.kind === "header") expect(model.items[0].label).toBe("Yesterday")

    const grouped = buildMessageList(nodes, "a", now)
    // m4 "delta" (Today), m3 "gamma" (Today), m2 "beta" (Yesterday), m1 "alpha" (Yesterday)
    expect(grouped.rows.map((row) => row.id)).toEqual(["m4", "m3", "m2", "m1"])
    expect(grouped.rows.map((row) => row.number)).toEqual([4, 3, 2, 1])
  })

  test("filtered rows only show headers for the dates they cover", () => {
    const model = buildMessageList(nodes, "third", now)
    expect(
      model.items.map((item) => (item.kind === "header" ? `#${item.label}` : `${item.row.number}:${item.row.id}`)),
    ).toEqual(["#Today", "3:m3"])
    expect(model.total).toBe(4)
  })

  test("search matches full text beyond the summary line", () => {
    const long: UserMessageNode[] = [
      makeNode("m1", local(2026, 11, 30, 9, 0), "first summary line\nsecond NEEDLE line"),
      makeNode("m2", local(2026, 11, 30, 10, 0), "unrelated"),
    ]
    const model = buildMessageList(long, "needle", now)
    expect(model.rows.map((row) => row.id)).toEqual(["m1"])
    expect(model.rows[0]?.number).toBe(1)
  })

  test("no matches gives an empty list but keeps the total", () => {
    const model = buildMessageList(nodes, "does-not-exist", now)
    expect(model.rows).toEqual([])
    expect(model.items).toEqual([])
    expect(model.total).toBe(4)
  })

  test("filterByQuery preserves pool order and does case-insensitive matching", () => {
    const ordered = [nodes[0]!, nodes[3]!]
    expect(filterByQuery(ordered, "").map((node) => node.id)).toEqual(["m1", "m4"])
    expect(filterByQuery(ordered, "FOURTH").map((node) => node.id)).toEqual(["m4"])
    expect(filterByQuery(ordered, "missing")).toEqual([])
  })
})
