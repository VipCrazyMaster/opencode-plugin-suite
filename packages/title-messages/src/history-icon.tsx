/**
 * Clock/stopwatch control glyph: U+23F1 STOPWATCH followed by U+FE0E VARIATION SELECTOR-15
 * (text presentation). Width handling for this grapheme is inconsistent across layout paths and
 * terminals (some measure it as one cell, wide glyphs paint two); the icon slot therefore reserves
 * a fixed two cells so the glyph's right half is never clipped or overlapped by adjacent UI.
 */
export const HISTORY_ICON_GLYPH = "\u23F1\uFE0E"

/**
 * Fixed 2-cell slot for the stopwatch glyph. macOS Terminal.app falls back from Menlo to
 * STIXTwoMath for U+23F1, where the glyph is ~1.3 cells wide; reserving two cells keeps it
 * unclipped. Runtime right-edge alignment keeps this slot's right edge on the MCP gear column.
 */
export const HISTORY_ICON_SLOT_WIDTH = 2
