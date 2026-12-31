import { parseColor, RGBA, type ColorInput } from "@opentui/core"

/** Full expand/collapse duration for the header cross-fade and panel height reveal. */
export const ANIMATION_DURATION_MS = 220
/** Duration of the icon press glow pulse. */
export const PRESS_DURATION_MS = 160
/** Standard ease-out-back overshoot constants. */
export const BACK_C1 = 1.70158
export const BACK_C3 = BACK_C1 + 1

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return value > 0 ? 1 : 0
  return Math.max(0, Math.min(1, value))
}

export function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t
}

export function easeOutCubic(t: number): number {
  const x = clamp01(t)
  return 1 - Math.pow(1 - x, 3)
}

/** Ease-out-back with the standard overshoot constants (peaks slightly above 1 before settling at 1). */
export function easeOutBack(t: number, c1: number = BACK_C1): number {
  const c3 = c1 + 1
  const x = clamp01(t)
  if (x <= 0) return 0
  if (x >= 1) return 1
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2)
}

/** Brief glow pulse built from easeOutBack: rises with overshoot, then settles back to 0. */
export function pressPulse(t: number): number {
  const x = clamp01(t)
  return easeOutBack(x) * (1 - x)
}

/**
 * Advances linear animation progress toward `target` (0 or 1) by `deltaMs`.
 * A full 0→1 (or 1→0) traversal takes `durationMs`, and reversing starts from the current value.
 */
export function stepProgress(
  current: number,
  target: number,
  deltaMs: number,
  durationMs: number = ANIMATION_DURATION_MS,
): number {
  const from = clamp01(current)
  const to = clamp01(target)
  const step = durationMs > 0 ? Math.max(0, deltaMs) / durationMs : 1
  return to >= from ? Math.min(to, from + step) : Math.max(to, from - step)
}

/** Maps linear timeline progress to the eased visual progress used for colors/reveal. */
export function displayProgress(raw: number): number {
  return easeOutCubic(clamp01(raw))
}

/** Linear RGBA interpolation (including alpha) using OpenTUI's native color parser/RGBA values. */
export function mixColor(from: ColorInput, to: ColorInput, t: number): RGBA {
  const a = parseColor(from)
  const b = parseColor(to)
  const k = clamp01(t)
  const [ar, ag, ab, aa] = a.toInts()
  const [br, bg, bb, ba] = b.toInts()
  return RGBA.fromInts(
    Math.round(lerp(ar, br, k)),
    Math.round(lerp(ag, bg, k)),
    Math.round(lerp(ab, bb, k)),
    Math.round(lerp(aa, ba, k)),
  )
}

/** Keeps a color's RGB but scales its alpha by `progress` (0 = transparent, 1 = original). */
export function fadeColor(color: ColorInput, progress: number): RGBA {
  const [r, g, b, a] = parseColor(color).toInts()
  return RGBA.fromInts(r, g, b, Math.round(a * clamp01(progress)))
}

/** Scales RGB channels upward (clamped to 255) while keeping alpha; used for press glow brightness. */
export function brightenColor(color: ColorInput, amount: number): RGBA {
  const [r, g, b, a] = parseColor(color).toInts()
  const boost = 1 + Math.max(0, amount)
  return RGBA.fromInts(
    Math.min(255, Math.round(r * boost)),
    Math.min(255, Math.round(g * boost)),
    Math.min(255, Math.round(b * boost)),
    a,
  )
}
