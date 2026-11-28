import Color from 'colorjs.io'
import type { ColourRole, GamutPolicy, PlateColor } from './types'

export interface RawColor {
  hex: string
  oklch: [number, number, number]
}

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value))

export const lerp = (start: number, end: number, amount: number) => start + (end - start) * amount

export const normalizeHue = (hue: number) => ((hue % 360) + 360) % 360

export function oklchToRgb(
  lightness: number,
  chroma: number,
  hue: number,
  gamutPolicy: GamutPolicy = 'css',
): [number, number, number] {
  const color = new Color('oklch', [clamp(lightness, 0, 1), Math.max(0, chroma), normalizeHue(hue)])
  const mapped = color.inGamut('srgb')
    ? color
    : color.toGamut({ space: 'srgb', method: gamutPolicy })
  const coords = mapped.to('srgb').coords
  return [clamp(coords[0] ?? 0, 0, 1), clamp(coords[1] ?? 0, 0, 1), clamp(coords[2] ?? 0, 0, 1)]
}

export function oklchToHex(
  lightness: number,
  chroma: number,
  hue: number,
  gamutPolicy: GamutPolicy = 'css',
) {
  const [red, green, blue] = oklchToRgb(lightness, chroma, hue, gamutPolicy)
  const channel = (value: number) =>
    Math.round(value * 255)
      .toString(16)
      .padStart(2, '0')
  return `#${channel(red)}${channel(green)}${channel(blue)}`
}

export function textColorFor(lightness: number) {
  return lightness > 0.62 ? '#151417' : '#f7f4ee'
}

function hueDistance(first: number, second: number) {
  const distance = Math.abs(normalizeHue(first) - normalizeHue(second))
  return Math.min(distance, 360 - distance)
}

export function assignRoles(colors: RawColor[]): PlateColor[] {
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

  take((index) => -colors[index].oklch[0], 'Background')
  take((index) => colors[index].oklch[0], 'Text')

  const primary = take(
    (index) => colors[index].oklch[1] * (1 - Math.abs(colors[index].oklch[0] - 0.58)),
    'Primary',
  )

  if (colors.length >= 4) {
    take(
      (index) => colors[index].oklch[1] * (1 - Math.abs(colors[index].oklch[0] - 0.48)),
      'Secondary',
    )
  }

  if (colors.length >= 5) {
    take(
      (index) =>
        primary >= 0
          ? hueDistance(colors[index].oklch[2], colors[primary].oklch[2]) *
            (0.4 + colors[index].oklch[1])
          : colors[index].oklch[1],
      'Accent',
    )
  }

  return colors.map((color, index) => ({
    ...color,
    id: `sample-${index}`,
    role: roles[index],
  }))
}
