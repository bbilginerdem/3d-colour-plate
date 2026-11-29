import { clamp, lerp, normalizeHue } from './color'
import { getSamplerBounds, getSamplerSamplePoints } from './sampler'
import type { PlateState, SamplerState, SamplerTransform, Vec3 } from './types'

export type VolumeRanges = Pick<PlateState, 'hue' | 'chroma' | 'lightness'>

export const VOLUME_SHAPE_SCALE = 0.34
export const VOLUME_LIMIT = 0.98

export function sampleVolumeOklch(
  ranges: VolumeRanges,
  x: number,
  y: number,
  z: number,
): [number, number, number] {
  const horizontal = clamp((x + 1) / 2, 0, 1)
  const vertical = clamp((y + 1) / 2, 0, 1)
  const depth = clamp((z + 1) / 2, 0, 1)
  return [
    lerp(ranges.lightness.min, ranges.lightness.max, vertical),
    lerp(ranges.chroma.min, ranges.chroma.max, depth),
    normalizeHue(lerp(ranges.hue.min, ranges.hue.max, horizontal)),
  ]
}

export function getVolumeSamplePoints(state: PlateState): Vec3[] {
  return getSamplerSamplePoints(state.sampler).map((point) => [
    point[0] * VOLUME_SHAPE_SCALE,
    point[1] * VOLUME_SHAPE_SCALE,
    point[2] * VOLUME_SHAPE_SCALE,
  ])
}

export function translateSamplerOnVolume(
  sampler: SamplerState,
  deltaX: number,
  deltaY: number,
  deltaZ: number,
): SamplerTransform {
  return constrainSamplerToVolume({
    ...sampler,
    transform: {
      ...sampler.transform,
      position: [
        sampler.transform.position[0] + deltaX,
        sampler.transform.position[1] + deltaY,
        sampler.transform.position[2] + deltaZ,
      ],
    },
  })
}

export function constrainSamplerToVolume(sampler: SamplerState): SamplerTransform {
  const rotation: Vec3 = [...sampler.transform.rotation]
  const centered: SamplerState = {
    ...sampler,
    transform: { position: [0, 0, 0], rotation, scale: 1 },
  }
  const bounds = getSamplerBounds(centered, 64)
  const width = Math.max(0.001, (bounds.max[0] - bounds.min[0]) * VOLUME_SHAPE_SCALE)
  const height = Math.max(0.001, (bounds.max[1] - bounds.min[1]) * VOLUME_SHAPE_SCALE)
  const depth = Math.max(0.001, (bounds.max[2] - bounds.min[2]) * VOLUME_SHAPE_SCALE)
  const fitScale = Math.min(
    (VOLUME_LIMIT * 2) / width,
    (VOLUME_LIMIT * 2) / height,
    (VOLUME_LIMIT * 2) / depth,
    4,
  )
  const scale = clamp(sampler.transform.scale, 0.1, Math.max(0.1, fitScale))
  const scaledBounds = getSamplerBounds(
    {
      ...centered,
      transform: { position: sampler.transform.position, rotation, scale },
    },
    64,
  )
  const minX = scaledBounds.min[0] * VOLUME_SHAPE_SCALE
  const maxX = scaledBounds.max[0] * VOLUME_SHAPE_SCALE
  const minY = scaledBounds.min[1] * VOLUME_SHAPE_SCALE
  const maxY = scaledBounds.max[1] * VOLUME_SHAPE_SCALE
  const minZ = scaledBounds.min[2] * VOLUME_SHAPE_SCALE
  const maxZ = scaledBounds.max[2] * VOLUME_SHAPE_SCALE

  let shiftX = 0
  let shiftY = 0
  let shiftZ = 0
  if (maxX - minX > VOLUME_LIMIT * 2) shiftX = -(minX + maxX) / 2
  else if (minX < -VOLUME_LIMIT) shiftX = -VOLUME_LIMIT - minX
  else if (maxX > VOLUME_LIMIT) shiftX = VOLUME_LIMIT - maxX

  if (maxY - minY > VOLUME_LIMIT * 2) shiftY = -(minY + maxY) / 2
  else if (minY < -VOLUME_LIMIT) shiftY = -VOLUME_LIMIT - minY
  else if (maxY > VOLUME_LIMIT) shiftY = VOLUME_LIMIT - maxY

  if (maxZ - minZ > VOLUME_LIMIT * 2) shiftZ = -(minZ + maxZ) / 2
  else if (minZ < -VOLUME_LIMIT) shiftZ = -VOLUME_LIMIT - minZ
  else if (maxZ > VOLUME_LIMIT) shiftZ = VOLUME_LIMIT - maxZ

  return {
    position: [
      sampler.transform.position[0] + shiftX / VOLUME_SHAPE_SCALE,
      sampler.transform.position[1] + shiftY / VOLUME_SHAPE_SCALE,
      sampler.transform.position[2] + shiftZ / VOLUME_SHAPE_SCALE,
    ],
    rotation,
    scale,
  }
}
