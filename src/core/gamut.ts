import { clamp, mapOklchColor, oklchToOklab } from './color'
import { sampleSamplerPoint } from './plate'
import { getSamplerCentroid } from './sampler'
import type {
  CorrectionVector,
  GamutSlicePlane,
  OklchTuple,
  PlateColor,
  PlateState,
  Vec3,
} from './types'

const SLICE_SIZE = 3.2

function buildSlice(
  id: GamutSlicePlane['id'],
  center: Vec3,
  pointAt: (u: number, v: number) => Vec3,
  state: PlateState,
  segments: number,
): GamutSlicePlane {
  const positions: Vec3[] = []
  const colors: [number, number, number][] = []
  const inGamut: boolean[] = []
  const indices: number[] = []
  const halfSize = SLICE_SIZE / 2

  for (let row = 0; row <= segments; row += 1) {
    const v = (row / segments) * 2 - 1
    for (let column = 0; column <= segments; column += 1) {
      const u = (column / segments) * 2 - 1
      const point = pointAt(u * halfSize, v * halfSize)
      const mapped = mapOklchColor(sampleSamplerPoint(state, point), 'css')
      positions.push(point)
      inGamut.push(!mapped.corrected)
      colors.push(mapped.corrected ? [0.22, 0.015, 0.035] : mapped.rgb)
    }
  }

  const rowSize = segments + 1
  for (let row = 0; row < segments; row += 1) {
    for (let column = 0; column < segments; column += 1) {
      const topLeft = row * rowSize + column
      const topRight = topLeft + 1
      const bottomLeft = topLeft + rowSize
      const bottomRight = bottomLeft + 1
      indices.push(topLeft, bottomLeft, topRight, topRight, bottomLeft, bottomRight)
    }
  }

  return { id, center: [...center], positions, colors, inGamut, indices }
}

export function generateGamutSlices(state: PlateState, requestedSegments = 18): GamutSlicePlane[] {
  const segments = Math.round(clamp(requestedSegments, 4, 48))
  const center = getSamplerCentroid(state.sampler, 128)
  return [
    buildSlice('xy', center, (x, y) => [center[0] + x, center[1] + y, center[2]], state, segments),
    buildSlice('xz', center, (x, z) => [center[0] + x, center[1], center[2] + z], state, segments),
    buildSlice('yz', center, (y, z) => [center[0], center[1] + y, center[2] + z], state, segments),
  ]
}

export function samplerPointFromOklch(state: PlateState, oklch: OklchTuple): Vec3 {
  const lightnessSpan = Math.max(0.001, state.lightness.max - state.lightness.min)
  const chromaSpan = Math.max(0.001, state.chroma.max - state.chroma.min)
  const hueSpan = Math.max(0.001, state.hue.max - state.hue.min)
  const z = clamp(((oklch[0] - state.lightness.min) / lightnessSpan) * 2 - 1, -1, 1)

  if (state.sampler.space === 'oklch') {
    return [
      clamp((oklch[1] - state.chroma.min) / chromaSpan, 0, 1),
      clamp(((oklch[2] - state.hue.min) / hueSpan) * 2 - 1, -1, 1),
      z,
    ]
  }

  const [a, b] = oklchToOklab(oklch)
  const chromaScale = Math.max(0.001, state.chroma.max)
  return [clamp(a / chromaScale, -1, 1), clamp(b / chromaScale, -1, 1), z]
}

export function generateCorrectionVectors(
  state: PlateState,
  colors: PlateColor[],
): CorrectionVector[] {
  return colors
    .filter((color) => color.corrected)
    .map((color) => ({
      id: color.id,
      from: samplerPointFromOklch(state, color.rawOklch),
      to: samplerPointFromOklch(state, color.mappedOklch),
    }))
}
