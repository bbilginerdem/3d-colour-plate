export type CameraPreset = 'top' | 'front' | 'iso'
export type Vec3 = [number, number, number]

export interface FrameBounds {
  min: Vec3
  max: Vec3
}

export const cameraPresets: Record<CameraPreset, Vec3> = {
  top: [0, 0, 6],
  front: [0, -6, 0.001],
  iso: [4.2, 3.1, 5.2],
}

export const defaultFrameBounds: FrameBounds = {
  min: [-3, -3, -2.5],
  max: [3, 3, 3],
}

function normalize(vector: Vec3): Vec3 {
  const length = Math.hypot(...vector) || 1
  return [vector[0] / length, vector[1] / length, vector[2] / length]
}

export function getCameraPreset(preset: CameraPreset): Vec3 {
  return [...cameraPresets[preset]]
}

export function getFrameCameraPosition(
  bounds: FrameBounds,
  direction: Vec3,
  verticalFov: number,
  aspect: number,
  padding = 1.25,
): Vec3 {
  const center: Vec3 = [
    (bounds.min[0] + bounds.max[0]) / 2,
    (bounds.min[1] + bounds.max[1]) / 2,
    (bounds.min[2] + bounds.max[2]) / 2,
  ]
  const size: Vec3 = [
    bounds.max[0] - bounds.min[0],
    bounds.max[1] - bounds.min[1],
    bounds.max[2] - bounds.min[2],
  ]
  const radius = Math.hypot(...size) / 2
  const vertical = (verticalFov * Math.PI) / 180
  const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * aspect)
  const limitingFov = Math.min(vertical, horizontal)
  const distance = (radius / Math.sin(limitingFov / 2)) * padding
  const unitDirection = normalize(direction)
  return [
    center[0] + unitDirection[0] * distance,
    center[1] + unitDirection[1] * distance,
    center[2] + unitDirection[2] * distance,
  ]
}
