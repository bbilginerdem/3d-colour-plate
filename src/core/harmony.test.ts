import { describe, expect, it } from 'vitest'
import { deltaEOk, oklchToOklab } from './color'
import {
  applyOptimalChoice,
  type HarmonyId,
  matchHarmony,
  scorePalette,
  scorePlateColors,
  scoreWeights,
  suggestOptimalChoices,
} from './harmony'
import { createDefaultPlate, generatePalette } from './plate'
import { samplerPresets } from './presets'
import { createSamplerState } from './sampler'
import type { OklchTuple } from './types'
import { constrainSamplerToVolume } from './volume'

const hues = (values: number[], chroma = 0.14): OklchTuple[] =>
  values.map((hue, index) => [0.35 + (0.5 * index) / Math.max(1, values.length - 1), chroma, hue])

describe('deltaEOk', () => {
  it('matches the Euclidean distance in OKLab', () => {
    const first: OklchTuple = [0.62, 0.17, 35]
    const second: OklchTuple = [0.48, 0.09, 250]
    const a = oklchToOklab(first)
    const b = oklchToOklab(second)
    expect(deltaEOk(first, second)).toBeCloseTo(
      Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
      6,
    )
    expect(deltaEOk(first, first)).toBe(0)
  })
})

describe('matchHarmony', () => {
  const cases: Array<[HarmonyId, number[]]> = [
    ['monochromatic', [40, 42, 44, 41, 43]],
    ['analogous', [10, 25, 40, 55, 70]],
    ['complementary', [20, 22, 200, 201, 199]],
    ['split', [30, 180, 240, 31, 181]],
    ['triadic', [5, 125, 245, 6, 126]],
    ['tetradic', [0, 60, 180, 240, 1]],
    ['square', [15, 105, 195, 285, 16]],
    ['accented', [0, 20, 40, 60, 210]],
    ['pentadic', [0, 72, 144, 216, 288]],
    ['hexadic', [0, 60, 120, 180, 240, 300]],
  ]

  it.each(cases)('recognises a %s palette', (id, values) => {
    const match = matchHarmony(hues(values))
    expect(match.id).toBe(id)
    expect(match.deviation).toBeLessThan(1)
  })

  it('is invariant under rotation of the whole palette', () => {
    for (const offset of [0, 37, 181, 299]) {
      expect(matchHarmony(hues([5, 125, 245].map((hue) => hue + offset))).id).toBe('triadic')
    }
  })

  it('ignores the hue of near-neutral colours', () => {
    const palette: OklchTuple[] = [
      [0.2, 0.004, 300],
      [0.95, 0.006, 80],
      [0.6, 0.16, 25],
      [0.5, 0.15, 205],
    ]
    expect(matchHarmony(palette).id).toBe('complementary')
    expect(matchHarmony(hues([10, 130, 250], 0.005)).id).toBe('neutral')
  })

  it('reports how far an off-template palette is', () => {
    const match = matchHarmony(hues([0, 100, 200, 250, 330]))
    expect(match.deviation).toBeGreaterThan(5)
  })
})

describe('scorePalette', () => {
  it('weights sum to one and the total stays within 0–1', () => {
    const sum = Object.values(scoreWeights).reduce((total, weight) => total + weight, 0)
    expect(sum).toBeCloseTo(1, 10)
    const score = scorePalette(hues([5, 125, 245, 6, 126]))
    expect(score.total).toBeGreaterThan(0)
    expect(score.total).toBeLessThanOrEqual(1)
  })

  it('prefers a harmonic, separated palette over a muddled one', () => {
    const coherent = scorePalette(hues([5, 125, 245, 6, 126]))
    const muddled = scorePalette([
      [0.6, 0.02, 10],
      [0.61, 0.3, 95],
      [0.6, 0.12, 170],
      [0.61, 0.3, 97],
      [0.62, 0.05, 290],
    ])
    expect(coherent.total).toBeGreaterThan(muddled.total + 0.2)
    expect(coherent.parts.distinct).toBeGreaterThan(muddled.parts.distinct)
  })

  it('penalises colours outside the sRGB gamut', () => {
    const palette = hues([5, 125, 245, 6, 126])
    const inside = scorePalette(
      palette,
      palette.map(() => true),
    )
    const outside = scorePalette(
      palette,
      palette.map(() => false),
    )
    expect(inside.total - outside.total).toBeCloseTo(scoreWeights.gamut, 10)
    expect(scorePalette([[0.6, 0.4, 150]]).parts.gamut).toBe(0)
  })
})

describe('suggestOptimalChoices', () => {
  it('keeps the current 2D shape first and never scores below the current plate', () => {
    const state = createDefaultPlate({ shape2d: 'triad', colorCount: 5 })
    const current = scorePlateColors(generatePalette(state))
    const choices = suggestOptimalChoices(state)

    expect(choices.length).toBeGreaterThan(1)
    expect(choices[0].keepsShape).toBe(true)
    expect(choices[0].patch).toMatchObject({ workspace: '2d', shape2d: 'triad' })
    expect(choices[0].score.total).toBeGreaterThanOrEqual(current.total - 0.02)
    expect(choices[0].swatches).toHaveLength(5)
  })

  it('offers one suggestion per harmony method, inside the disc', () => {
    const choices = suggestOptimalChoices(createDefaultPlate({ colorCount: 7 }), 4)
    const methods = choices.map((choice) => choice.score.harmony.id)
    expect(new Set(methods).size).toBe(methods.length)
    for (const choice of choices) {
      if (choice.patch.workspace !== '2d') throw new Error('expected a 2D patch')
      for (const handle of choice.patch.handles2d) {
        expect(Math.hypot(handle.x, handle.y)).toBeLessThanOrEqual(0.92 + 1e-9)
      }
    }
  })

  it('is deterministic', () => {
    const state = createDefaultPlate({ workspace: '3d', hue: { min: 185, max: 285 } })
    expect(suggestOptimalChoices(state)).toEqual(suggestOptimalChoices(state))
  })

  it('improves a 3D volume placement and keeps the shape inside the volume', () => {
    const state = createDefaultPlate({
      workspace: '3d',
      sampler: createSamplerState('ring', {
        transform: { position: [1.4, -1.2, 0.8], rotation: [0, 0, 0], scale: 0.6 },
      }),
    })
    const current = scorePlateColors(generatePalette(state))
    const [best] = suggestOptimalChoices(state)
    if (best.patch.workspace !== '3d') throw new Error('expected a 3D patch')

    expect(best.score.total).toBeGreaterThanOrEqual(current.total - 0.02)
    const next = applyOptimalChoice(state, best.patch)
    const constrained = constrainSamplerToVolume(next.sampler)
    constrained.position.forEach((value, axis) => {
      expect(value).toBeCloseTo(next.sampler.transform.position[axis], 6)
    })
    expect(constrained.scale).toBeCloseTo(next.sampler.transform.scale, 6)
  })

  it('covers every sampler preset in both 3D fields', () => {
    for (const preset of samplerPresets) {
      for (const field of ['volume', 'graph'] as const) {
        const state = createDefaultPlate({
          workspace: '3d',
          sampler: createSamplerState(preset.kind, { ...preset.sampler, field }),
        })
        const choices = suggestOptimalChoices(state, 3)
        expect(choices.length).toBeGreaterThan(0)
        expect(choices[0].swatches).toHaveLength(state.colorCount)
      }
    }
  })

  it('returns nothing for an invalid custom formula', () => {
    const state = createDefaultPlate({
      workspace: '3d',
      sampler: { ...createSamplerState('custom'), formula: { x: 'nope(', y: 't', z: '0' } },
    })
    expect(suggestOptimalChoices(state)).toEqual([])
  })
})

describe('applyOptimalChoice', () => {
  it('applies the patch, clears manual roles, and leaves the source untouched', () => {
    const state = createDefaultPlate({
      roles: ['Primary', 'Text', 'Accent', 'Extra', 'Background'],
    })
    const [choice] = suggestOptimalChoices(state)
    const next = applyOptimalChoice(state, choice.patch)
    expect(next.roles).toEqual([])
    expect(state.roles).toHaveLength(5)
    expect(generatePalette(next).map((color) => color.hex)).toEqual(choice.swatches)
  })
})
