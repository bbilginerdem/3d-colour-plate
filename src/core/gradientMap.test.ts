import { describe, expect, it } from 'vitest'
import { hexToOklch } from './color'
import {
  approachBuffer,
  buildGradientLut,
  buildRipplePhase,
  fillRippleWave,
  LUT_SIZE,
  LUT_TONES,
  paintGradientMap,
  rgbaToLuma,
  smoothLuma,
  stretchLuma,
} from './gradientMap'

const palette = ['#101a3c', '#c2410c', '#f6e7a1'].map(hexToOklch)
const flatWave = new Int16Array(256)

function entry(lut: Float32Array, tone: number) {
  return [0, 1, 2].map((channel) => Math.round(lut[tone * 3 + channel]))
}

describe('rgbaToLuma', () => {
  it('weights channels by Rec. 709 and keeps black and white at the ends', () => {
    const rgba = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 0, 255, 0, 255])
    expect([...rgbaToLuma(rgba, new Uint8Array(3))]).toEqual([0, 255, 182])
  })
})

describe('stretchLuma', () => {
  it('expands a narrow tonal range to the full ramp', () => {
    const luma = new Uint8Array(200).map((_, index) => 60 + (index % 80))
    stretchLuma(luma)
    expect(Math.min(...luma)).toBe(0)
    expect(Math.max(...luma)).toBe(255)
  })

  it('leaves a flat image untouched', () => {
    expect([...stretchLuma(new Uint8Array([90, 90, 90]))]).toEqual([90, 90, 90])
  })
})

describe('smoothLuma', () => {
  it('spreads an isolated speck and keeps flat areas flat', () => {
    const luma = new Uint8Array(25).fill(100)
    luma[12] = 255
    smoothLuma(luma, 5, 5, 1)
    expect(luma[12]).toBeLessThan(140)
    expect(luma[11]).toBeGreaterThan(100)
    expect([...smoothLuma(new Uint8Array(25).fill(77), 5, 5)]).toEqual(Array(25).fill(77))
  })

  it('ignores buffers that do not match the dimensions', () => {
    expect([...smoothLuma(new Uint8Array([1, 2, 3]), 5, 5)]).toEqual([1, 2, 3])
  })
})

describe('buildGradientLut', () => {
  it('maps the darkest tone to the darkest colour and the lightest to the lightest', () => {
    const shuffled = [palette[2], palette[0], palette[1]]
    const lut = buildGradientLut(shuffled)
    expect(lut).toHaveLength(LUT_SIZE * 3)
    expect(entry(lut, 0)).toEqual([0x10, 0x1a, 0x3c])
    expect(entry(lut, LUT_TONES - 1)).toEqual([0xf6, 0xe7, 0xa1])
  })

  it('passes through the middle colour and mirrors the ramp without a seam', () => {
    const lut = buildGradientLut(palette)
    const middle = entry(lut, 128)
    expect(Math.abs(middle[0] - 0xc2)).toBeLessThanOrEqual(3)
    expect(Math.abs(middle[1] - 0x41)).toBeLessThanOrEqual(3)
    for (const tone of [0, 40, 128, 255]) {
      expect(entry(lut, LUT_SIZE - 1 - tone)).toEqual(entry(lut, tone))
    }
    // Neighbouring entries stay close everywhere, including across the wrap.
    for (let tone = 0; tone < LUT_SIZE; tone += 1) {
      const next = (tone + 1) % LUT_SIZE
      for (let channel = 0; channel < 3; channel += 1) {
        expect(Math.abs(lut[tone * 3 + channel] - lut[next * 3 + channel])).toBeLessThan(8)
      }
    }
  })

  it('handles a single colour and an empty palette', () => {
    const single = buildGradientLut([palette[1]])
    expect(entry(single, 0)).toEqual(entry(single, 255))
    expect(buildGradientLut([]).every((value) => value === 0)).toBe(true)
  })
})

describe('approachBuffer', () => {
  it('converges on the target and reports the remaining distance', () => {
    const current = new Float32Array([0, 100])
    const target = new Float32Array([10, 0])
    expect(approachBuffer(current, target, 0.5)).toBe(50)
    expect([...current]).toEqual([5, 50])
    expect(approachBuffer(current, target, 1)).toBe(0)
    expect([...current]).toEqual([10, 0])
  })
})

describe('paintGradientMap', () => {
  const lut = buildGradientLut(palette)
  const luma = new Uint8Array([0, 128, 255, 64])
  const phase = buildRipplePhase(2, 2, 0, 0, 16)

  it('is a plain gradient map at rest', () => {
    const out = new Uint8ClampedArray(16)
    paintGradientMap(out, luma, lut, 0, phase, flatWave, 0)
    expect([...out.slice(0, 4)]).toEqual([0x10, 0x1a, 0x3c, 255])
    expect([...out.slice(8, 12)]).toEqual([0xf6, 0xe7, 0xa1, 255])
  })

  it('returns to the same image after one full cycle and inverts at half', () => {
    const rest = new Uint8ClampedArray(16)
    const cycled = new Uint8ClampedArray(16)
    const half = new Uint8ClampedArray(16)
    paintGradientMap(rest, luma, lut, 0, phase, flatWave, 0)
    paintGradientMap(cycled, luma, lut, LUT_SIZE, phase, flatWave, 0)
    paintGradientMap(half, luma, lut, LUT_SIZE / 2, phase, flatWave, 0)
    expect([...cycled]).toEqual([...rest])
    // Half a cycle shows the mirrored ramp: the darkest tone takes the lightest colour.
    expect([...half.slice(0, 3)]).toEqual([...rest.slice(8, 11)])
  })

  it('offsets tones by the ripple wave', () => {
    const wave = fillRippleWave(new Int16Array(256), 40)
    expect(Math.max(...wave)).toBe(40)
    expect(Math.min(...wave)).toBe(-40)
    const rest = new Uint8ClampedArray(16)
    const rippled = new Uint8ClampedArray(16)
    paintGradientMap(rest, luma, lut, 0, phase, flatWave, 0)
    paintGradientMap(rippled, luma, lut, 0, phase, wave, 64)
    expect([...rippled]).not.toEqual([...rest])
  })
})

describe('buildRipplePhase', () => {
  it('is zero at the focus and wraps once per ring', () => {
    const phase = buildRipplePhase(40, 1, 0, 0, 20)
    expect(phase[0]).toBe(0)
    expect(phase[10]).toBe(128)
    expect(phase[20]).toBe(0)
  })
})
