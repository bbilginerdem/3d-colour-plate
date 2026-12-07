import { Euler, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { applySamplerTransform } from '../core/sampler'
import type { Vec3 } from '../core/types'
import { SAMPLER_EULER_ORDER } from './samplerPose'

const radians = (degrees: number) => (degrees * Math.PI) / 180

describe('sampler pose', () => {
  it('rotates points in the scene exactly as core samples them', () => {
    const rotations: Vec3[] = [
      [0, 0, 25],
      [35, 40, 25],
      [-70, 15, 120],
      [90, 90, 90],
    ]
    const point: Vec3 = [0.8, -0.35, 0.5]
    for (const rotation of rotations) {
      const expected = applySamplerTransform(point, { position: [0, 0, 0], rotation, scale: 1 })
      const euler = new Euler(
        radians(rotation[0]),
        radians(rotation[1]),
        radians(rotation[2]),
        SAMPLER_EULER_ORDER,
      )
      const actual = new Vector3(...point).applyEuler(euler)
      expect(actual.x).toBeCloseTo(expected[0], 6)
      expect(actual.y).toBeCloseTo(expected[1], 6)
      expect(actual.z).toBeCloseTo(expected[2], 6)
    }
  })

  it('differs from the three.js default order for multi-axis rotations', () => {
    const rotation: Vec3 = [35, 40, 25]
    const expected = applySamplerTransform([0.8, -0.35, 0.5], {
      position: [0, 0, 0],
      rotation,
      scale: 1,
    })
    const wrong = new Vector3(0.8, -0.35, 0.5).applyEuler(
      new Euler(radians(35), radians(40), radians(25), 'XYZ'),
    )
    expect(
      Math.hypot(wrong.x - expected[0], wrong.y - expected[1], wrong.z - expected[2]),
    ).toBeGreaterThan(0.1)
  })
})
