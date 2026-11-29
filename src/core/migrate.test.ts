import { describe, expect, it } from 'vitest'
import { migratePlateState, migrateV1Ellipse } from './migrate'
import { createDefaultPlate } from './plate'
import { createSamplerState } from './sampler'

const legacyState = {
  version: 1,
  name: 'Legacy ellipse',
  workspace: '3d',
  shape: 'symmetric-ellipse',
  mapping: 'lightness',
  colorCount: 5,
  hue: { min: 0, max: 360 },
  chroma: { min: 0, max: 0.28 },
  lightness: { min: 0.32, max: 0.82 },
  symmetry: true,
  handles2d: [
    { x: 0.74, y: 0 },
    { x: 0, y: 0.74 },
    { x: -0.74, y: 0 },
    { x: 0, y: -0.74 },
  ],
  handles3d: [
    { x: 0.8, y: 0, z: 0.2 },
    { x: 0, y: 0.6, z: -0.2 },
    { x: -0.8, y: 0, z: 0.2 },
    { x: 0, y: -0.6, z: -0.2 },
  ],
  background: 'dark',
  showLegend: true,
  roles: [],
}

describe('PlateState migration', () => {
  it('migrates a v1 ellipse to a v4 graph ring with equivalent centre and radius', () => {
    const migrated = migratePlateState(legacyState)
    expect(migrated?.schemaVersion).toBe(4)
    expect(migrated?.sampler.kind).toBe('ring')
    expect(migrated?.sampler.field).toBe('graph')
    expect(migrated?.sampler.transform.position).toEqual([0, 0, 0])
    expect(migrated?.sampler.params.radius).toBeCloseTo(0.7)
    expect(migrated?.sampler.sampling.count).toBe(5)
    expect(migrated?.workspace).toBe('3d')
  })

  it('round-trips a valid v4 volume state', () => {
    const state = createDefaultPlate({
      workspace: '3d',
      sampler: {
        ...createDefaultPlate().sampler,
        field: 'volume',
        kind: 'star',
        params: { rOuter: 1.2, rInner: 0.4, points: 6 },
      },
    })
    expect(migratePlateState(JSON.parse(JSON.stringify(state)))).toEqual(state)
  })

  it('migrates v3 plane state to the volumetric field', () => {
    const state = createDefaultPlate({ workspace: '3d' })
    const legacyV3 = {
      ...state,
      schemaVersion: 3,
      sampler: { ...state.sampler, field: 'plane' },
    }
    const migrated = migratePlateState(JSON.parse(JSON.stringify(legacyV3)))
    expect(migrated?.schemaVersion).toBe(4)
    expect(migrated?.sampler.field).toBe('volume')
  })

  it('migrates v2 graph state without switching its field', () => {
    const state = createDefaultPlate({ workspace: '3d' })
    const legacyV2 = {
      ...state,
      schemaVersion: 2,
      sampler: { ...state.sampler, field: undefined },
    }
    const migrated = migratePlateState(JSON.parse(JSON.stringify(legacyV2)))
    expect(migrated?.schemaVersion).toBe(4)
    expect(migrated?.sampler.field).toBe('graph')
  })

  it('constrains imported volume transforms to all three axes', () => {
    const state = createDefaultPlate({
      workspace: '3d',
      sampler: createSamplerState('ring', {
        field: 'volume',
        transform: {
          position: [5, -5, 3],
          rotation: [20, 30, 40],
          scale: 2,
        },
      }),
    })
    const migrated = migratePlateState(JSON.parse(JSON.stringify(state)))
    expect(migrated?.sampler.transform.rotation).toEqual([20, 30, 40])
  })

  it('rejects malformed and unsupported states', () => {
    expect(migratePlateState(null)).toBeNull()
    expect(migratePlateState({ version: 5 })).toBeNull()
    expect(migratePlateState({ ...legacyState, handles3d: [] })).toBeNull()
    expect(migratePlateState({ ...legacyState, hue: { min: 'x', max: 360 } })).toBeNull()
  })

  it('computes a stable ring transform from legacy anchors', () => {
    const sampler = migrateV1Ellipse(
      [
        [0.8, 0, 0.2],
        [0, 0.6, -0.2],
        [-0.8, 0, 0.2],
        [0, -0.6, -0.2],
      ],
      7,
    )
    expect(sampler.transform.position).toEqual([0, 0, 0])
    expect(sampler.params.radius).toBeCloseTo(0.7)
    expect(sampler.sampling.count).toBe(7)
  })
})
