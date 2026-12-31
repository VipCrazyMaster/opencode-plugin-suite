import type { SessionMessageInfo, SessionMessageUser } from "@opencode/client"

/** Compact user-message record kept in the reactive pool. */
export interface UserMessageNode {
  readonly id: string
  readonly created: number
  readonly summary: string
  /** Lower-cased text used by the panel's case-insensitive search. */
  readonly searchText: string
  /** The host's navigation commands only recognize non-empty text. */
  readonly navigable: boolean
}

export function pad(value: number): string {
  return value.toString().padStart(2, "0")
}

/** `HH:mm` in local time. */
export function formatTime(created: number): string {
  const date = new Date(created)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Local calendar day in `YYYY-MM-DD` form. */
export function dayKey(created: number): string {
  const date = new Date(created)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function sameLocalDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

/** Date header label: Today / Yesterday / YYYY-MM-DD, relative to `now` in local time. */
export function dayLabel(created: number, now: number): string {
  const date = new Date(created)
  const current = new Date(now)
  if (sameLocalDay(date, current)) return "Today"
  const yesterday = new Date(current)
  yesterday.setDate(yesterday.getDate() - 1)
  if (sameLocalDay(date, yesterday)) return "Yesterday"
  return dayKey(created)
}

/** First non-empty trimmed line with whitespace collapsed; readable placeholders otherwise. */
export function summary(text: string, files = 0): string {
  const line = (text ?? "")
    .split("\n")
    .map((item) => item.trim())
    .find((item) => item.length > 0)
  if (line) return line.replace(/\s+/g, " ")
  if (files > 0) return `[attachment ×${files}]`
  return "(empty message)"
}

export function isUserMessage(message: SessionMessageInfo): message is SessionMessageUser {
  return message.type === "user"
}

export function toNode(message: SessionMessageUser): UserMessageNode {
  const text = message.text ?? ""
  const label = summary(text, message.files?.length ?? 0)
  return {
    id: message.id,
    created: message.time.created,
    summary: label,
    searchText: `${label}\n${text}`.toLowerCase(),
    navigable: text.trim().length > 0,
  }
}

/** Chronological ascending order used internally. */
export function compareNodes(a: UserMessageNode, b: UserMessageNode): number {
  return a.created - b.created || a.id.localeCompare(b.id)
}

export interface MessageRow {
  readonly id: string
  readonly created: number
  readonly summary: string
  readonly time: string
  /** Chronological number over the full (unfiltered) pool: oldest = 1, newest = total. */
  readonly number: number
  readonly navigable: boolean
  readonly searchText: string
  /** Index among visible rows (newest first), used for selection. */
  readonly index: number
}

export interface MessageDateHeader {
  readonly kind: "header"
  readonly key: string
  readonly label: string
}

export interface MessageRowItem {
  readonly kind: "row"
  readonly row: MessageRow
}

export type MessageListItem = MessageDateHeader | MessageRowItem

export interface MessageListModel {
  readonly items: readonly MessageListItem[]
  readonly rows: readonly MessageRow[]
  /** Total number of user messages in the pool, independent of the search query. */
  readonly total: number
}

/** Case-insensitive query filter over `searchText`. */
export function filterByQuery(nodes: readonly UserMessageNode[], query: string): UserMessageNode[] {
  const needle = query.trim().toLowerCase()
  if (needle.length === 0) return [...nodes]
  return nodes.filter((node) => node.searchText.includes(needle))
}

/**
 * Builds the flat panel list (date headers + rows) newest-first.
 * Row numbers always come from the full chronological pool so filtering keeps
 * each message's original number (newest = total, oldest = 1).
 */
export function buildMessageList(nodes: readonly UserMessageNode[], query: string, now: number): MessageListModel {
  const sorted = [...nodes].sort(compareNodes)
  const numbered = sorted.map((node, index) => ({ node, number: index + 1 }))
  const needle = query.trim().toLowerCase()
  const matched = needle.length === 0 ? numbered : numbered.filter((entry) => entry.node.searchText.includes(needle))
  const descending = [...matched].reverse()
  const rows = descending.map((entry, index): MessageRow => ({
    id: entry.node.id,
    created: entry.node.created,
    summary: entry.node.summary,
    time: formatTime(entry.node.created),
    number: entry.number,
    navigable: entry.node.navigable,
    searchText: entry.node.searchText,
    index,
  }))
  const items: MessageListItem[] = []
  let lastDay: string | undefined
  for (const row of rows) {
    const key = dayKey(row.created)
    if (key !== lastDay) {
      items.push({ kind: "header", key, label: dayLabel(row.created, now) })
      lastDay = key
    }
    items.push({ kind: "row", row })
  }
  return { items, rows, total: sorted.length }
}
