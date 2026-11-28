import { describe, expect, it } from 'vitest'
import { isOklchInSrgbGamut, mapOklchColor } from './color'
import { generateCorrectionVectors, generateGamutSlices } from './gamut'
import { createDefaultPlate, generatePalette } from './plate'
import { createSamplerState, getSamplerCentroid } from './sampler'

const divergentOklch: [number, number, number] = [0.65, 0.8, 250]

describe('gamut mapping', () => {
  it('classifies raw sRGB gamut membership', () => {
    expect(isOklchInSrgbGamut(divergentOklch)).toBe(false)
    expect(isOklchInSrgbGamut([0.5, 0, 0])).toBe(true)
  })

  it('maps CSS and clip policies deterministically and differently', () => {
    const css = mapOklchColor(divergentOklch, 'css')
    const clip = mapOklchColor(divergentOklch, 'clip')
    expect(css.hex).toBe('#0090ff')
    expect(clip.hex).toBe('#0000ff')
    expect(css.corrected).toBe(true)
    expect(clip.corrected).toBe(true)
    expect(css.mappedOklch).not.toEqual(clip.mappedOklch)
    expect(css.correction.every(Number.isFinite)).toBe(true)
  })

  it('leaves in-gamut colours unchanged', () => {
    const mapped = mapOklchColor([0.5, 0, 0], 'css')
    expect(mapped.corrected).toBe(false)
    expect(mapped.rawOklch).toEqual(mapped.mappedOklch)
    expect(mapped.correction).toEqual([0, 0, 0])
  })

  it('changes generated palettes when the policy changes', () => {
    const base = createDefaultPlate({
      workspace: '3d',
      chroma: { min: 0.08, max: 0.35 },
      sampler: createSamplerState('ring', {
        params: { radius: 1.2 },
        sampling: { count: 9, distribution: 'arc-length', phase: 0 },
      }),
    })
    const css = generatePalette({ ...base, sampler: { ...base.sampler, gamutPolicy: 'css' } })
    const clip = generatePalette({ ...base, sampler: { ...base.sampler, gamutPolicy: 'clip' } })
    expect(css.map((color) => color.hex)).not.toEqual(clip.map((color) => color.hex))
    expect(
      css.every(
        (color) =>
          color.corrected === Boolean(color.correction.some((value) => Math.abs(value) > 0.000001)),
      ),
    ).toBe(true)
  })
})

describe('gamut slices and correction vectors', () => {
  it('builds three orthogonal planes through the local sampler centroid', () => {
    const state = createDefaultPlate({
      workspace: '3d',
      sampler: createSamplerState('helix', {
        params: { radius: 0.8, turns: 2, height: 1.8 },
      }),
    })
    const centroid = getSamplerCentroid(state.sampler, 128)
    const slices = generateGamutSlices(state, 8)
    expect(slices.map((slice) => slice.id)).toEqual(['xy', 'xz', 'yz'])
    slices.forEach((slice) => {
      expect(slice.positions).toHaveLength(81)
      expect(slice.colors).toHaveLength(81)
      expect(slice.inGamut).toHaveLength(81)
      expect(slice.indices).toHaveLength(8 * 8 * 6)
      expect(slice.center).toEqual(centroid)
      expect(slice.positions.every((point) => point.every(Number.isFinite))).toBe(true)
    })
    expect(slices[0].positions.every((point) => point[2] === centroid[2])).toBe(true)
    expect(slices[1].positions.every((point) => point[1] === centroid[1])).toBe(true)
    expect(slices[2].positions.every((point) => point[0] === centroid[0])).toBe(true)
  })

  it('emits vectors only for corrected samples', () => {
    const state = createDefaultPlate({
      workspace: '3d',
      chroma: { min: 0.05, max: 0.35 },
      sampler: createSamplerState('ring', {
        params: { radius: 1.2 },
        sampling: { count: 9, distribution: 'arc-length', phase: 0 },
      }),
    })
    const colors = generatePalette(state)
    const vectors = generateCorrectionVectors(state, colors)
    expect(vectors).toHaveLength(colors.filter((color) => color.corrected).length)
    expect(vectors.length).toBeGreaterThan(0)
    vectors.forEach((vector) => {
      expect(vector.from.every(Number.isFinite)).toBe(true)
      expect(vector.to.every(Number.isFinite)).toBe(true)
      expect(vector.from).not.toEqual(vector.to)
    })
  })

  it('produces no corrections for neutral colours', () => {
    const state = createDefaultPlate({
      workspace: '3d',
      chroma: { min: 0, max: 0 },
    })
    const colors = generatePalette(state)
    expect(colors.every((color) => !color.corrected)).toBe(true)
    expect(generateCorrectionVectors(state, colors)).toEqual([])
  })
})
