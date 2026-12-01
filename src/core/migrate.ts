import { clamp } from './color'
import { disc2dAnchorCount, isDisc2dShape } from './disc2d'
import { createSamplerState, normalizeSamplerState } from './sampler'
import type { ColourCount, ColourRole, NumericRange, PlateState, Point2, Vec3 } from './types'
import { constrainSamplerToVolume } from './volume'

const colourCounts: ColourCount[] = [3, 5, 7, 9]
const validRoles = new Set<ColourRole>([
  'Primary',
  'Secondary',
  'Accent',
  'Background',
  'Text',
  'Extra',
])

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const isRange = (value: unknown): value is NumericRange =>
  Boolean(
    value &&
      typeof value === 'object' &&
      isFiniteNumber((value as NumericRange).min) &&
      isFiniteNumber((value as NumericRange).max),
  )

const isPoint2 = (value: unknown): value is Point2 =>
  Boolean(
    value &&
      typeof value === 'object' &&
      isFiniteNumber((value as Point2).x) &&
      isFiniteNumber((value as Point2).y),
  )

const isLegacyPoint3 = (value: unknown): value is { x: number; y: number; z: number } =>
  Boolean(
    value &&
      typeof value === 'object' &&
      isFiniteNumber((value as { x: number }).x) &&
      isFiniteNumber((value as { y: number }).y) &&
      isFiniteNumber((value as { z: number }).z),
  )

const normalizeRange = (value: NumericRange, min: number, max: number) => {
  const normalizedMin = clamp(value.min, min, max)
  const normalizedMax = clamp(value.max, min, max)
  return {
    min: Math.min(normalizedMin, normalizedMax),
    max: Math.max(normalizedMin, normalizedMax),
  }
}

export function migrateV1Ellipse(handles: Vec3[], count: ColourCount) {
  const center: Vec3 = [
    handles.reduce((total, point) => total + point[0], 0) / handles.length,
    handles.reduce((total, point) => total + point[1], 0) / handles.length,
    handles.reduce((total, point) => total + point[2], 0) / handles.length,
  ]
  const radius =
    handles.reduce(
      (total, point) => total + Math.hypot(point[0] - center[0], point[1] - center[1]),
      0,
    ) / handles.length
  return createSamplerState('ring', {
    field: 'graph',
    params: { radius: Math.max(0.1, radius) },
    transform: {
      position: center,
      rotation: [0, 0, 0],
      scale: 1,
    },
    sampling: { count, distribution: 'arc-length', phase: 0 },
  })
}

export function migratePlateState(value: unknown): PlateState | null {
  if (!value || typeof value !== 'object') return null
  const candidate = value as Record<string, unknown>
  const schemaVersion =
    candidate.schemaVersion === 5 || candidate.version === 5
      ? 5
      : candidate.schemaVersion === 4 || candidate.version === 4
        ? 4
        : candidate.schemaVersion === 3 || candidate.version === 3
          ? 3
          : candidate.schemaVersion === 2 || candidate.version === 2
            ? 2
            : candidate.schemaVersion === 1 || candidate.version === 1
              ? 1
              : null
  if (!schemaVersion) return null

  // v1-v4 plates only had the four-anchor square; v5 stores the shape explicitly.
  // Older plates may also carry `symmetry`, an inert toggle removed on 2026-12-01;
  // the field is dropped here because the normalised state is built field by field.
  const shape2d =
    schemaVersion >= 5 ? (isDisc2dShape(candidate.shape2d) ? candidate.shape2d : null) : 'square'
  if (!shape2d) return null

  if (
    !Array.isArray(candidate.handles2d) ||
    candidate.handles2d.length !== disc2dAnchorCount(shape2d) ||
    !candidate.handles2d.every(isPoint2) ||
    !isRange(candidate.hue) ||
    !isRange(candidate.chroma) ||
    !isRange(candidate.lightness)
  ) {
    return null
  }

  const colorCount = colourCounts.includes(candidate.colorCount as ColourCount)
    ? (candidate.colorCount as ColourCount)
    : 5
  let sampler = null
  if (schemaVersion >= 2) {
    sampler = normalizeSamplerState(candidate.sampler)
  } else if (
    Array.isArray(candidate.handles3d) &&
    candidate.handles3d.length === 4 &&
    candidate.handles3d.every(isLegacyPoint3)
  ) {
    sampler = migrateV1Ellipse(
      candidate.handles3d.map((point) => [point.x, point.y, point.z]),
      colorCount,
    )
  }
  if (!sampler) return null
  if (sampler.field === 'volume') sampler.transform = constrainSamplerToVolume(sampler)
  sampler.sampling.count = colorCount

  const roles =
    Array.isArray(candidate.roles) &&
    candidate.roles.length === colorCount &&
    candidate.roles.every((role) => validRoles.has(role as ColourRole))
      ? (candidate.roles as ColourRole[])
      : []

  return {
    schemaVersion: 5,
    name: typeof candidate.name === 'string' ? candidate.name.slice(0, 80) : 'Untitled plate',
    workspace: candidate.workspace === '3d' ? '3d' : '2d',
    mapping: 'lightness',
    colorCount,
    hue: normalizeRange(candidate.hue, 0, 360),
    chroma: normalizeRange(candidate.chroma, 0, 0.35),
    lightness: normalizeRange(candidate.lightness, 0.08, 0.98),
    shape2d,
    handles2d: candidate.handles2d.map((point) => ({
      x: clamp(point.x, -1, 1),
      y: clamp(point.y, -1, 1),
    })),
    sampler,
    background:
      candidate.background === 'light' || candidate.background === 'transparent'
        ? candidate.background
        : 'dark',
    showLegend: typeof candidate.showLegend === 'boolean' ? candidate.showLegend : true,
    roles,
  }
}
