import {
  ColorSpace,
  contrastWCAG21,
  getColor,
  inGamut,
  type PlainColorObject,
  to,
  toGamut,
} from 'colorjs.io/fn'
import OKLab from 'colorjs.io/src/spaces/oklab.js'
import OKLCH from 'colorjs.io/src/spaces/oklch.js'
import sRGB from 'colorjs.io/src/spaces/srgb.js'
import type { ColourRole, GamutPolicy, OklchTuple, PlateColor, Vec3 } from './types'

ColorSpace.register(sRGB)
ColorSpace.register(OKLab)
ColorSpace.register(OKLCH)

export interface MappedColor {
  rawOklch: OklchTuple
  mappedOklch: OklchTuple
  hex: string
  rgb: [number, number, number]
  corrected: boolean
  correction: OklchTuple
}

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value))

export const lerp = (start: number, end: number, amount: number) => start + (end - start) * amount

export const normalizeHue = (hue: number) => ((hue % 360) + 360) % 360

function normalizeOklch(oklch: OklchTuple): OklchTuple {
  return [clamp(oklch[0], 0, 1), Math.max(0, oklch[1]), normalizeHue(oklch[2])]
}

function getOklchColor(oklch: OklchTuple) {
  return getColor({ space: 'oklch', coords: oklch })
}

function rgbTuple(color: PlainColorObject): [number, number, number] {
  const coords = to(color, 'srgb').coords
  return [clamp(coords[0] ?? 0, 0, 1), clamp(coords[1] ?? 0, 0, 1), clamp(coords[2] ?? 0, 0, 1)]
}

function hexTuple(rgb: [number, number, number]) {
  const channel = (value: number) =>
    Math.round(value * 255)
      .toString(16)
      .padStart(2, '0')
  return `#${channel(rgb[0])}${channel(rgb[1])}${channel(rgb[2])}`
}

export function isOklchInSrgbGamut(oklch: OklchTuple) {
  return inGamut(getOklchColor(normalizeOklch(oklch)), 'srgb')
}

function getMappedSource(rawOklch: OklchTuple, gamutPolicy: GamutPolicy) {
  const source = getOklchColor(rawOklch)
  const corrected = !inGamut(source, 'srgb')
  const mapped = corrected ? toGamut(source, { space: 'srgb', method: gamutPolicy }) : source
  return { mapped, corrected }
}

export function mapOklchColor(oklch: OklchTuple, gamutPolicy: GamutPolicy = 'css'): MappedColor {
  const rawOklch = normalizeOklch(oklch)
  const { mapped, corrected } = getMappedSource(rawOklch, gamutPolicy)
  const rgb = rgbTuple(mapped)
  const mappedCoords = to(mapped, 'oklch').coords
  const mappedOklch: OklchTuple = [
    clamp(mappedCoords[0] ?? rawOklch[0], 0, 1),
    Math.max(0, mappedCoords[1] ?? rawOklch[1]),
    normalizeHue(mappedCoords[2] ?? rawOklch[2]),
  ]
  let hueCorrection = mappedOklch[2] - rawOklch[2]
  if (hueCorrection > 180) hueCorrection -= 360
  if (hueCorrection < -180) hueCorrection += 360

  return {
    rawOklch,
    mappedOklch,
    hex: hexTuple(rgb),
    rgb,
    corrected,
    correction: [mappedOklch[0] - rawOklch[0], mappedOklch[1] - rawOklch[1], hueCorrection],
  }
}

export function oklchToRgb(
  lightness: number,
  chroma: number,
  hue: number,
  gamutPolicy: GamutPolicy = 'css',
): [number, number, number] {
  return rgbTuple(getMappedSource(normalizeOklch([lightness, chroma, hue]), gamutPolicy).mapped)
}

export function oklchToHex(
  lightness: number,
  chroma: number,
  hue: number,
  gamutPolicy: GamutPolicy = 'css',
) {
  return hexTuple(oklchToRgb(lightness, chroma, hue, gamutPolicy))
}

/** Parses a CSS hex colour into OKLCH; achromatic colours report hue 0. */
export function hexToOklch(hex: string): OklchTuple {
  const coords = to(getColor(hex), 'oklch').coords
  const lightness = coords[0] ?? 0
  const chroma = Math.max(0, coords[1] ?? 0)
  const hue = coords[2]
  return [
    lightness,
    chroma,
    typeof hue === 'number' && Number.isFinite(hue) ? normalizeHue(hue) : 0,
  ]
}

export function oklchToOklab(oklch: OklchTuple): Vec3 {
  const coords = to(getOklchColor(normalizeOklch(oklch)), 'oklab').coords
  return [coords[0] ?? 0, coords[1] ?? 0, coords[2] ?? oklch[0]]
}

/** Rec. 709 luma (0–255) of gamma-encoded sRGB bytes; the tonal value an image pixel maps from. */
export function srgbLuma(red: number, green: number, blue: number) {
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

export function textColorFor(lightness: number) {
  return lightness > 0.62 ? '#151417' : '#f7f4ee'
}

export function accessibleTextColor(background: string) {
  return contrastWCAG21(background, '#151417') >= contrastWCAG21(background, '#f7f4ee')
    ? '#151417'
    : '#f7f4ee'
}

export function mixOklch(first: OklchTuple, second: OklchTuple, amount: number): OklchTuple {
  const mixed = clamp(amount, 0, 1)
  let hueDelta = second[2] - first[2]
  if (hueDelta > 180) hueDelta -= 360
  if (hueDelta < -180) hueDelta += 360
  return [
    lerp(first[0], second[0], mixed),
    lerp(first[1], second[1], mixed),
    normalizeHue(first[2] + hueDelta * mixed),
  ]
}

export function shiftLightness(color: OklchTuple, amount: number): OklchTuple {
  return [clamp(color[0] + amount, 0, 1), color[1], color[2]]
}

/** Shortest angular distance between two hues, in degrees (0–180). */
export function hueDistance(first: number, second: number) {
  const distance = Math.abs(normalizeHue(first) - normalizeHue(second))
  return Math.min(distance, 360 - distance)
}

/** Euclidean OKLab distance between two OKLCH colours (law of cosines on the hue angle). */
export function deltaEOk(first: OklchTuple, second: OklchTuple) {
  const hue = ((first[2] - second[2]) * Math.PI) / 180
  const chromaSquared = first[1] ** 2 + second[1] ** 2 - 2 * first[1] * second[1] * Math.cos(hue)
  return Math.hypot(first[0] - second[0], Math.sqrt(Math.max(0, chromaSquared)))
}

export function assignRoles(colors: MappedColor[]): PlateColor[] {
  const roles: ColourRole[] = Array.from({ length: colors.length }, () => 'Extra')
  const available = new Set(colors.map((_, index) => index))

  const take = (predicate: (index: number) => number, role: ColourRole) => {
    let selected = -1
    let best = Number.NEGATIVE_INFINITY
    available.forEach((index) => {
      const score = predicate(index)
      if (score > best) {
        best = score
        selected = index
      }
    })
    if (selected >= 0) {
      roles[selected] = role
      available.delete(selected)
    }
    return selected
  }

  take((index) => -colors[index].rawOklch[0], 'Background')
  take((index) => colors[index].rawOklch[0], 'Text')

  const primary = take(
    (index) => colors[index].rawOklch[1] * (1 - Math.abs(colors[index].rawOklch[0] - 0.58)),
    'Primary',
  )

  if (colors.length >= 4) {
    take(
      (index) => colors[index].rawOklch[1] * (1 - Math.abs(colors[index].rawOklch[0] - 0.48)),
      'Secondary',
    )
  }

  if (colors.length >= 5) {
    take(
      (index) =>
        primary >= 0
          ? hueDistance(colors[index].rawOklch[2], colors[primary].rawOklch[2]) *
            (0.4 + colors[index].rawOklch[1])
          : colors[index].rawOklch[1],
      'Accent',
    )
  }

  return colors.map((color, index) => ({
    ...color,
    id: `sample-${index}`,
    oklch: color.rawOklch,
    role: roles[index],
  }))
}
