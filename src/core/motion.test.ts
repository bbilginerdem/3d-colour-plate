import { describe, expect, it } from 'vitest'
import {
  advancePhase,
  motionSpeeds,
  normalizeMotionSpeed,
  normalizePhase,
  paletteIndexForSeed,
} from './motion'

describe('motion helpers', () => {
  it('normalizes and wraps phase values', () => {
    expect(normalizePhase(-0.25)).toBe(0.75)
    expect(normalizePhase(1.25)).toBe(0.25)
    expect(normalizePhase(Number.NaN)).toBe(0)
  })

  it('advances phase deterministically and wraps at one', () => {
    expect(advancePhase(0, 1, 1)).toBeCloseTo(0.12)
    expect(advancePhase(0.95, 1, 1)).toBeCloseTo(0.07)
    expect(advancePhase(0.5, 1, 2)).toBeCloseTo(0.74)
  })

  it('ignores invalid or negative frame deltas', () => {
    expect(advancePhase(0.4, -1, 1)).toBeCloseTo(0.4)
    expect(advancePhase(0.4, Number.NaN, 1)).toBeCloseTo(0.4)
    expect(advancePhase(0.4, Number.POSITIVE_INFINITY, 1)).toBeCloseTo(0.4)
  })

  it('clamps speeds and exposes only supported UI values', () => {
    expect(normalizeMotionSpeed(0)).toBe(0.25)
    expect(normalizeMotionSpeed(9)).toBe(2)
    expect(normalizeMotionSpeed(Number.NaN)).toBe(1)
    expect(motionSpeeds).toEqual([0.25, 0.5, 1, 2])
  })

  it('maps stable particle seeds into the current palette size', () => {
    expect(paletteIndexForSeed(0, 5)).toBe(0)
    expect(paletteIndexForSeed(0.2, 5)).toBe(1)
    expect(paletteIndexForSeed(0.99, 5)).toBe(4)
    expect(paletteIndexForSeed(0.6, 3)).toBe(1)
    expect(paletteIndexForSeed(Number.NaN, 5)).toBe(0)
    expect(paletteIndexForSeed(0.5, 0)).toBe(0)
  })
})
