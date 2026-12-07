import { describe, expect, it } from 'vitest'
import {
  advancePhase,
  buffersDiffer,
  easeInOutCubic,
  lerpInto,
  motionSpeeds,
  normalizeMotionSpeed,
  normalizePhase,
  paletteIndexForSeed,
  tweenProgress,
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

describe('tween helpers', () => {
  it('eases from 0 to 1 symmetrically and clamps out-of-range input', () => {
    expect(easeInOutCubic(0)).toBe(0)
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5)
    expect(easeInOutCubic(1)).toBe(1)
    expect(easeInOutCubic(0.25) + easeInOutCubic(0.75)).toBeCloseTo(1)
    expect(easeInOutCubic(-2)).toBe(0)
    expect(easeInOutCubic(9)).toBe(1)
    expect(easeInOutCubic(Number.NaN)).toBe(1)
  })

  it('reports linear tween progress and finishes zero-length tweens at once', () => {
    expect(tweenProgress(100, 100, 400)).toBe(0)
    expect(tweenProgress(300, 100, 400)).toBeCloseTo(0.5)
    expect(tweenProgress(900, 100, 400)).toBe(1)
    expect(tweenProgress(50, 100, 400)).toBe(0)
    expect(tweenProgress(100, 100, 0)).toBe(1)
  })

  it('blends buffers in place over the requested length only', () => {
    const out = new Float32Array([9, 9, 9])
    lerpInto(out, new Float32Array([0, 10, 0]), new Float32Array([4, 20, 8]), 0.25, 2)
    expect([...out]).toEqual([1, 12.5, 9])
  })

  it('detects buffer differences beyond the tolerance', () => {
    const first = new Float32Array([0, 1, 2])
    expect(buffersDiffer(first, new Float32Array([0, 1, 2]), 3)).toBe(false)
    expect(buffersDiffer(first, new Float32Array([0, 1, 2.5]), 3)).toBe(true)
    expect(buffersDiffer(first, new Float32Array([0, 1, 2.5]), 2)).toBe(false)
    expect(buffersDiffer(first, new Float32Array([0, 1.00001, 2]), 3)).toBe(false)
  })
})
