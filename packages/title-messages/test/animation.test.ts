import { describe, expect, test } from "bun:test"
import { RGBA } from "@opentui/core"
import {
  ANIMATION_DURATION_MS,
  BACK_C1,
  BACK_C3,
  brightenColor,
  clamp01,
  displayProgress,
  easeOutBack,
  easeOutCubic,
  fadeColor,
  lerp,
  mixColor,
  pressPulse,
  stepProgress,
} from "../src/animation"
import { HISTORY_ICON_GLYPH, HISTORY_ICON_SLOT_WIDTH } from "../src/history-icon"

describe("animation helpers", () => {
  test("clamp01 and lerp handle bounds and interpolation", () => {
    expect(clamp01(-1)).toBe(0)
    expect(clamp01(0.25)).toBe(0.25)
    expect(clamp01(2)).toBe(1)
    expect(lerp(10, 20, 0.25)).toBe(12.5)
    expect(lerp(-4, 4, 0.5)).toBe(0)
  })

  test("easeOutCubic starts at 0, ends at 1 and eases out", () => {
    expect(easeOutCubic(0)).toBe(0)
    expect(easeOutCubic(1)).toBe(1)
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 6)
    expect(easeOutCubic(0.25)).toBeGreaterThan(0.25)
    expect(easeOutCubic(-1)).toBe(0)
    expect(easeOutCubic(2)).toBe(1)
  })

  test("easeOutBack uses standard constants and overshoots above 1 before settling", () => {
    expect(BACK_C1).toBe(1.70158)
    expect(BACK_C3).toBe(BACK_C1 + 1)
    expect(easeOutBack(0)).toBeCloseTo(0, 10)
    expect(easeOutBack(1)).toBeCloseTo(1, 10)
    expect(easeOutBack(0.6)).toBeGreaterThan(1)
    expect(easeOutBack(0.6, 1.70158)).toBe(easeOutBack(0.6))
  })

  test("pressPulse rises with the back overshoot and settles back to zero", () => {
    expect(pressPulse(0)).toBe(0)
    expect(pressPulse(1)).toBe(0)
    expect(pressPulse(0.5)).toBeGreaterThan(0)
    expect(pressPulse(0.9)).toBeGreaterThan(0)
  })

  test("stepProgress takes 220ms for a full transition and reverses from the current value", () => {
    expect(ANIMATION_DURATION_MS).toBe(220)
    let raw = 0
    raw = stepProgress(raw, 1, 110)
    expect(raw).toBeCloseTo(0.5, 6)
    expect(displayProgress(raw)).toBeCloseTo(easeOutCubic(0.5), 6)

    // A new toggle toward collapsed reverses from the current progress instead of restarting at 1.
    raw = stepProgress(raw, 0, 55)
    expect(raw).toBeCloseTo(0.25, 6)
    raw = stepProgress(raw, 1, 1000)
    expect(raw).toBe(1)
    raw = stepProgress(raw, 0, 1000)
    expect(raw).toBe(0)
  })

  test("mixColor interpolates RGBA channels including alpha", () => {
    const mid = mixColor("#000000", "#ffffff", 0.5)
    expect(mid.toInts()).toEqual([128, 128, 128, 255])
    const transparentToOpaque = mixColor(
      RGBA.fromInts(10, 20, 30, 0),
      RGBA.fromInts(10, 20, 30, 255),
      0.5,
    )
    expect(transparentToOpaque.toInts()).toEqual([10, 20, 30, 128])
  })

  test("fadeColor scales alpha and brightenColor lifts RGB without changing alpha", () => {
    const faded = fadeColor("#383838", 0)
    expect(faded.toInts()).toEqual([56, 56, 56, 0])
    expect(fadeColor("#383838", 1).toInts()).toEqual([56, 56, 56, 255])

    const bright = brightenColor("#808080", 0.25)
    expect(bright.toInts()[0]).toBeGreaterThan(128)
    expect(bright.toInts()[3]).toBe(255)
    expect(brightenColor("#ffffff", 1).toInts()).toEqual([255, 255, 255, 255])
  })

  test("stopwatch glyph uses the text-presentation stopwatch code points in a two-cell slot", () => {
    expect(HISTORY_ICON_GLYPH).toBe("\u23F1\uFE0E")
    expect(HISTORY_ICON_SLOT_WIDTH).toBe(2)
  })
})
