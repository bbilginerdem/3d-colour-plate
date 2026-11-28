import { describe, expect, it } from 'vitest'
import {
  defaultFrameBounds,
  getCameraPreset,
  getFrameCameraPosition,
} from './cameraPresets'

describe('camera presets', () => {
  it('provides distinct top, front, and iso positions', () => {
    expect(getCameraPreset('top')).toEqual([0, 0, 6])
    expect(getCameraPreset('front')).toEqual([0, -6, 0.001])
    expect(getCameraPreset('iso')).toEqual([4.2, 3.1, 5.2])
  })

  it('returns a copy instead of exposing shared preset arrays', () => {
    const preset = getCameraPreset('iso')
    preset[0] = 0
    expect(getCameraPreset('iso')[0]).toBe(4.2)
  })

  it('frames the default bounds along the requested direction', () => {
    const position = getFrameCameraPosition(
      defaultFrameBounds,
      [4, 3, 5],
      45,
      16 / 9,
    )

    expect(position.every(Number.isFinite)).toBe(true)
    expect(Math.hypot(...position)).toBeGreaterThan(5)
    expect(position[0]).toBeGreaterThan(0)
    expect(position[1]).toBeGreaterThan(0)
    expect(position[2]).toBeGreaterThan(0)
  })
})
