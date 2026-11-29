import { describe, expect, it } from 'vitest'
import { mapOklchColor } from './color'
import { createDefaultPlate, generatePalette } from './plate'
import { createSamplerState, getSamplerBounds } from './sampler'
import {
  constrainSamplerToVolume,
  getVolumeSamplePoints,
  sampleVolumeOklch,
  translateSamplerOnVolume,
  VOLUME_LIMIT,
  VOLUME_SHAPE_SCALE,
} from './volume'

describe('volumetric colour sampling', () => {
  it('maps X to hue, Y to lightness, and Z to chroma', () => {
    const ranges = createDefaultPlate()

    expect(sampleVolumeOklch(ranges, 0, 0, 0)).toEqual([0.57, 0.14, 180])
    expect(sampleVolumeOklch(ranges, -1, 0, 0)[2]).toBe(0)
    expect(sampleVolumeOklch(ranges, 1, 0, 0)[2]).toBe(0)
    expect(sampleVolumeOklch(ranges, 0, 1, 0)[0]).toBeCloseTo(0.82)
    expect(sampleVolumeOklch(ranges, 0, -1, 0)[0]).toBeCloseTo(0.32)
    expect(sampleVolumeOklch(ranges, 0, 0, 1)[1]).toBeCloseTo(0.28)
    expect(sampleVolumeOklch(ranges, 0, 0, -1)[1]).toBeCloseTo(0)
    expect(sampleVolumeOklch(ranges, 4, -4, 4)).toEqual(sampleVolumeOklch(ranges, 1, -1, 1))
  })

  it('generates the volume palette from transformed 3D shape samples', () => {
    const state = createDefaultPlate({
      workspace: '3d',
      sampler: createSamplerState('ring', {
        field: 'volume',
        params: { radius: 1 },
        transform: { position: [0, 0, 0.4], rotation: [0, 0, 0], scale: 1 },
        sampling: { count: 5, distribution: 'uniform-t', phase: 0 },
      }),
    })
    const points = getVolumeSamplePoints(state)
    const palette = generatePalette(state)

    expect(points).toHaveLength(5)
    expect(points.every((point) => point[2] > 0)).toBe(true)
    expect(palette.map((color) => color.rawOklch)).toEqual(
      points.map((point) => sampleVolumeOklch(state, point[0], point[1], point[2])),
    )
    expect(palette.map((color) => color.hex)).toEqual(
      points.map(
        (point) => mapOklchColor(sampleVolumeOklch(state, point[0], point[1], point[2])).hex,
      ),
    )
  })

  it('translates in three dimensions without accumulating pointer deltas', () => {
    const sampler = createSamplerState('ring', { field: 'volume', params: { radius: 1 } })
    const first = translateSamplerOnVolume(sampler, 0.2, 0.1, -0.15)
    const second = translateSamplerOnVolume({ ...sampler, transform: first }, 0.2, 0.1, -0.15)

    expect(first.position[0]).toBeCloseTo(0.2)
    expect(first.position[1]).toBeCloseTo(0.1)
    expect(first.position[2]).toBeCloseTo(-0.15)
    expect(second.position[0]).toBeCloseTo(0.4)
    expect(second.position[1]).toBeCloseTo(0.2)
    expect(second.position[2]).toBeCloseTo(-0.3)
  })

  it('keeps a rigid shape inside the volume and preserves 3D rotation', () => {
    const sampler = createSamplerState('line', {
      field: 'volume',
      params: { length: 4 },
      transform: {
        position: [5, -5, 3],
        rotation: [35, 40, 25],
        scale: 2,
      },
    })
    const transform = constrainSamplerToVolume(sampler)
    const constrained = { ...sampler, transform }
    const bounds = getSamplerBounds(constrained, 64)

    expect(transform.rotation).toEqual([35, 40, 25])
    expect(transform.scale).toBeLessThanOrEqual(4)
    expect(bounds.min[0] * VOLUME_SHAPE_SCALE).toBeGreaterThanOrEqual(-VOLUME_LIMIT - 0.0001)
    expect(bounds.max[0] * VOLUME_SHAPE_SCALE).toBeLessThanOrEqual(VOLUME_LIMIT + 0.0001)
    expect(bounds.min[1] * VOLUME_SHAPE_SCALE).toBeGreaterThanOrEqual(-VOLUME_LIMIT - 0.0001)
    expect(bounds.max[1] * VOLUME_SHAPE_SCALE).toBeLessThanOrEqual(VOLUME_LIMIT + 0.0001)
    expect(bounds.min[2] * VOLUME_SHAPE_SCALE).toBeGreaterThanOrEqual(-VOLUME_LIMIT - 0.0001)
    expect(bounds.max[2] * VOLUME_SHAPE_SCALE).toBeLessThanOrEqual(VOLUME_LIMIT + 0.0001)
  })
})
