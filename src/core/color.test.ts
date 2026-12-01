import { describe, expect, it } from 'vitest'
import {
  accessibleTextColor,
  hexToOklch,
  isOklchInSrgbGamut,
  mapOklchColor,
  oklchToHex,
  oklchToOklab,
} from './color'
import { createDefaultPlate, generatePalette, presets, withWorkspace } from './plate'
import type { GamutPolicy, OklchTuple } from './types'

// 8-bit hex quantisation moves a colour by at most about 0.004 in OKLab.
const ROUND_TRIP_TOLERANCE = 0.006

function oklabDistance(first: OklchTuple, second: OklchTuple) {
  const a = oklchToOklab(first)
  const b = oklchToOklab(second)
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

function hueDifference(first: number, second: number) {
  const distance = Math.abs(first - second) % 360
  return Math.min(distance, 360 - distance)
}

describe('accessible text colours', () => {
  it('chooses the higher-contrast dark or light foreground', () => {
    expect(accessibleTextColor('#00a28b')).toBe('#151417')
    expect(accessibleTextColor('#ffffff')).toBe('#151417')
    expect(accessibleTextColor('#000000')).toBe('#f7f4ee')
  })
})

describe('colour round-trips', () => {
  it('returns in-gamut OKLCH colours from hex within the quantisation tolerance', () => {
    let checked = 0
    for (let lightness = 0.2; lightness <= 0.95; lightness += 0.15) {
      for (const chroma of [0.02, 0.06, 0.1, 0.14, 0.2]) {
        for (let hue = 0; hue < 360; hue += 30) {
          const source: OklchTuple = [lightness, chroma, hue]
          if (!isOklchInSrgbGamut(source)) continue
          const restored = hexToOklch(oklchToHex(...source))
          expect(oklabDistance(source, restored)).toBeLessThan(ROUND_TRIP_TOLERANCE)
          if (chroma >= 0.06) expect(hueDifference(source[2], restored[2])).toBeLessThan(3)
          checked += 1
        }
      }
    }
    expect(checked).toBeGreaterThan(150)
  })

  it('returns hex colours unchanged after a trip through OKLCH', () => {
    for (const hex of [
      '#000000',
      '#ffffff',
      '#808080',
      '#ff0000',
      '#00ff00',
      '#0000ff',
      '#00a28b',
      '#3366cc',
      '#f7f4ee',
      '#151417',
    ]) {
      expect(oklchToHex(...hexToOklch(hex))).toBe(hex)
    }
  })

  it('treats hues that differ by whole turns as the same colour', () => {
    const reference = oklchToHex(0.7, 0.12, 0)
    expect(oklchToHex(0.7, 0.12, 360)).toBe(reference)
    expect(oklchToHex(0.7, 0.12, 720)).toBe(reference)
    expect(oklchToHex(0.7, 0.12, -360)).toBe(reference)
    expect(oklchToHex(0.62, 0.1, 359.9)).toBe(oklchToHex(0.62, 0.1, -0.1))

    const restored = hexToOklch(oklchToHex(0.65, 0.12, 359))
    expect(restored[2]).toBeGreaterThanOrEqual(0)
    expect(restored[2]).toBeLessThan(360)
    expect(hueDifference(restored[2], 359)).toBeLessThan(3)
  })

  it('keeps achromatic colours neutral regardless of hue', () => {
    for (const lightness of [0, 0.25, 0.5, 0.75, 1]) {
      const grey = oklchToHex(lightness, 0, 0)
      for (const hue of [45, 120, 270]) expect(oklchToHex(lightness, 0, hue)).toBe(grey)
      const [restoredLightness, restoredChroma, restoredHue] = hexToOklch(grey)
      expect(restoredLightness).toBeCloseTo(lightness, 2)
      expect(restoredChroma).toBeLessThan(0.001)
      expect(restoredHue).toBe(0)
    }
  })

  it('round-trips the mapped colour of out-of-gamut samples under both policies', () => {
    const policies: GamutPolicy[] = ['css', 'clip']
    for (const policy of policies) {
      for (const source of [
        [0.7, 0.35, 150],
        [0.55, 0.32, 265],
        [0.9, 0.25, 30],
      ] as OklchTuple[]) {
        const mapped = mapOklchColor(source, policy)
        expect(mapped.corrected).toBe(true)
        expect(oklabDistance(mapped.mappedOklch, hexToOklch(mapped.hex))).toBeLessThan(
          ROUND_TRIP_TOLERANCE,
        )
      }
    }
  })

  it('round-trips every generated palette colour from its hex value', () => {
    const plates = [createDefaultPlate(), ...presets].flatMap((plate) => [
      withWorkspace(plate, '2d'),
      withWorkspace(plate, '3d'),
    ])
    for (const plate of plates) {
      for (const color of generatePalette(plate)) {
        expect(oklabDistance(color.mappedOklch, hexToOklch(color.hex))).toBeLessThan(
          ROUND_TRIP_TOLERANCE,
        )
      }
    }
  })
})
