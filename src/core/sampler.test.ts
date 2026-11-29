import { describe, expect, it } from 'vitest'
import { samplerPresets } from './presets'
import { createSamplerState, getSamplerSamplePoints, normalizeSamplerState } from './sampler'

const round = (value: number) => Number(value.toFixed(6))

describe('sampler presets', () => {
  it('loads every named preset deterministically', () => {
    expect(samplerPresets).toHaveLength(9)
    samplerPresets.forEach((preset) => {
      const first = getSamplerSamplePoints(preset.sampler)
      const second = getSamplerSamplePoints(preset.sampler)
      expect(first).toHaveLength(preset.sampler.sampling.count)
      expect(first).toEqual(second)
      expect(first.every((point) => point.every(Number.isFinite))).toBe(true)
      expect(preset.description.length).toBeGreaterThan(10)
    })
  })

  it('supports every allowed marker count', () => {
    ;([3, 5, 7, 9] as const).forEach((count) => {
      const sampler = createSamplerState('star', {
        params: { rOuter: 1.2, rInner: 0.45, points: 5 },
        sampling: { count, distribution: 'arc-length', phase: 0.17 },
      })
      expect(getSamplerSamplePoints(sampler)).toHaveLength(count)
    })
  })

  it('matches the golden five-point ring samples', () => {
    const sampler = createSamplerState('ring', {
      params: { radius: 1 },
      sampling: { count: 5, distribution: 'arc-length', phase: 0 },
    })
    const samples = getSamplerSamplePoints(sampler).map((point) => point.map(round))
    expect(samples).toEqual([
      [1, 0, 0],
      [0.309017, 0.951057, 0],
      [-0.809017, 0.587785, 0],
      [-0.809017, -0.587785, 0],
      [0.309017, -0.951057, 0],
    ])
  })

  it('shifts the start point with sampling phase', () => {
    const sampler = createSamplerState('ring', {
      params: { radius: 1 },
      sampling: { count: 5, distribution: 'arc-length', phase: 0.2 },
    })
    const samples = getSamplerSamplePoints(sampler)
    expect(round(samples[0][0])).toBe(0.309017)
    expect(round(samples[0][1])).toBe(0.951057)
  })

  it('applies position, rotation, and uniform scale', () => {
    const sampler = createSamplerState('line', {
      params: { length: 2 },
      transform: {
        position: [1, 2, 3],
        rotation: [0, 0, 90],
        scale: 2,
      },
      sampling: { count: 3, distribution: 'uniform-t', phase: 0 },
    })
    const samples = getSamplerSamplePoints(sampler)
    expect(samples[0].map(round)).toEqual([1, 0, 3])
    expect(samples[1].map(round)).toEqual([1, 2, 3])
    expect(samples[2].map(round)).toEqual([1, 4, 3])
  })

  it('uses arc-length spacing for a non-uniform helix', () => {
    const sampler = createSamplerState('helix', {
      params: { radius: 0.8, turns: 2, height: 2 },
      sampling: { count: 9, distribution: 'arc-length', phase: 0 },
    })
    const points = getSamplerSamplePoints(sampler)
    const distances = points
      .slice(1)
      .map((point, index) =>
        Math.hypot(
          point[0] - points[index][0],
          point[1] - points[index][1],
          point[2] - points[index][2],
        ),
      )
    expect(Math.max(...distances) / Math.min(...distances)).toBeLessThan(1.05)
  })

  it('normalizes hostile or out-of-range parameters', () => {
    const sampler = normalizeSamplerState({
      kind: 'star',
      space: 'oklab',
      params: { rOuter: 999, rInner: -10, points: 2.7 },
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: 0 },
      sampling: { count: 99, distribution: 'arc-length', phase: 4.2 },
      gamutPolicy: 'css',
    })
    expect(sampler).toBeNull()

    const normalized = normalizeSamplerState({
      kind: 'star',
      space: 'oklab',
      params: { rOuter: 999, rInner: -10, points: 2.7 },
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: 0 },
      sampling: { count: 5, distribution: 'arc-length', phase: 4.2 },
      gamutPolicy: 'css',
    })
    expect(normalized?.params.rOuter).toBe(3)
    expect(normalized?.params.rInner).toBe(0.05)
    expect(normalized?.params.points).toBe(3)
    expect(normalized?.transform.scale).toBe(0.1)
    expect(normalized?.sampling.phase).toBeCloseTo(0.2)
  })

  it('defaults new samplers to the volume and preserves the selected field', () => {
    expect(createSamplerState('ring').field).toBe('volume')
    const sampler = createSamplerState('ring', { field: 'graph' })
    expect(normalizeSamplerState(JSON.parse(JSON.stringify(sampler)))).toEqual(sampler)
  })

  it('treats missing fields as graph mode and legacy plane fields as volume mode', () => {
    const sampler = createSamplerState('ring', { field: 'graph' })
    const legacy = { ...sampler, field: undefined }
    expect(normalizeSamplerState(legacy)?.field).toBe('graph')
    expect(normalizeSamplerState({ ...sampler, field: 'plane' })?.field).toBe('volume')
    expect(normalizeSamplerState({ ...sampler, field: 'surface' })).toBeNull()
  })

  it('preserves the selected coordinate space through creation and normalization', () => {
    const sampler = createSamplerState('ring', { space: 'oklch' })
    expect(sampler.space).toBe('oklch')
    expect(normalizeSamplerState(JSON.parse(JSON.stringify(sampler)))).toEqual(sampler)
  })

  it('defers custom formulas without evaluating them', () => {
    const sampler = createSamplerState('custom', {
      formula: { x: 'globalThis.pwned = true', y: '0', z: '0' },
    })
    expect(getSamplerSamplePoints(sampler)).toEqual([])
  })
})
