import { clamp } from './color'
import {
  defaultFormula,
  type FormulaSet,
  FormulaValidationError,
  type ValidatedFormulaSet,
  validateFormulaSet,
} from './formula'
import type {
  ColourCount,
  SamplerKind,
  SamplerState,
  SamplerTransform,
  SamplingDistribution,
  Vec3,
} from './types'

interface ParamDefinition {
  default: number
  min: number
  max: number
  step: number
  integer?: boolean
}

export const samplerParamDefinitions: Record<SamplerKind, Record<string, ParamDefinition>> = {
  line: {
    length: { default: 1.8, min: 0.1, max: 4, step: 0.1 },
  },
  arc: {
    radius: { default: 1.1, min: 0.1, max: 3, step: 0.1 },
    sweep: { default: Math.PI, min: 0.1, max: Math.PI * 2, step: 0.1 },
  },
  ring: {
    radius: { default: 1.15, min: 0.1, max: 3, step: 0.1 },
  },
  polygon: {
    radius: { default: 1.15, min: 0.1, max: 3, step: 0.1 },
    sides: { default: 3, min: 3, max: 12, step: 1, integer: true },
  },
  star: {
    rOuter: { default: 1.25, min: 0.2, max: 3, step: 0.1 },
    rInner: { default: 0.5, min: 0.05, max: 2.5, step: 0.1 },
    points: { default: 5, min: 3, max: 16, step: 1, integer: true },
  },
  helix: {
    radius: { default: 0.85, min: 0.1, max: 2.5, step: 0.1 },
    turns: { default: 2, min: 0.25, max: 8, step: 0.25 },
    height: { default: 1.8, min: 0.1, max: 4, step: 0.1 },
  },
  lissajous: {
    a: { default: 3, min: 1, max: 12, step: 1, integer: true },
    b: { default: 2, min: 1, max: 12, step: 1, integer: true },
    phase: { default: Math.PI / 2, min: -Math.PI * 2, max: Math.PI * 2, step: 0.1 },
  },
  rose: {
    k: { default: 5, min: 1, max: 16, step: 1, integer: true },
    radius: { default: 1.2, min: 0.1, max: 3, step: 0.1 },
  },
  custom: {},
}

const samplerKinds = Object.keys(samplerParamDefinitions) as SamplerKind[]
const colourCounts: ColourCount[] = [3, 5, 7, 9]

const defaultTransform = (): SamplerTransform => ({
  position: [0, 0, 0],
  rotation: [0, 0, 0],
  scale: 1,
})

export function createSamplerState(
  kind: SamplerKind = 'ring',
  overrides: Partial<SamplerState> = {},
): SamplerState {
  const params = Object.fromEntries(
    Object.entries(samplerParamDefinitions[kind]).map(([key, definition]) => [
      key,
      definition.default,
    ]),
  )
  return {
    kind,
    field: overrides.field ?? 'volume',
    space: overrides.space ?? 'oklab',
    params: { ...params, ...overrides.params },
    transform: overrides.transform
      ? {
          position: [...overrides.transform.position],
          rotation: [...overrides.transform.rotation],
          scale: overrides.transform.scale,
        }
      : defaultTransform(),
    formula:
      overrides.formula !== undefined
        ? { ...overrides.formula }
        : kind === 'custom'
          ? { ...defaultFormula }
          : undefined,
    sampling: {
      count: overrides.sampling?.count ?? 5,
      distribution: overrides.sampling?.distribution ?? 'arc-length',
      phase: overrides.sampling?.phase ?? 0,
    },
    gamutPolicy: overrides.gamutPolicy ?? 'css',
  }
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const isVec3 = (value: unknown): value is Vec3 =>
  Array.isArray(value) && value.length === 3 && value.every(isFiniteNumber)

const normalizePhase = (phase: number) => ((phase % 1) + 1) % 1

export function normalizeSamplerState(value: unknown): SamplerState | null {
  if (!value || typeof value !== 'object') return null
  const candidate = value as Omit<Partial<SamplerState>, 'field'> & { field?: unknown }
  if (!candidate.kind || !samplerKinds.includes(candidate.kind)) return null
  const field =
    candidate.field === undefined
      ? 'graph'
      : candidate.field === 'plane'
        ? 'volume'
        : candidate.field
  if (field !== 'graph' && field !== 'volume') return null
  if (candidate.space !== 'oklab' && candidate.space !== 'oklch') return null
  if (!candidate.transform || !isVec3(candidate.transform.position)) return null
  if (!isVec3(candidate.transform.rotation)) return null
  if (!isFiniteNumber(candidate.transform.scale)) return null
  if (!candidate.sampling || !colourCounts.includes(candidate.sampling.count)) return null
  if (
    candidate.sampling.distribution !== 'arc-length' &&
    candidate.sampling.distribution !== 'uniform-t'
  ) {
    return null
  }
  if (!isFiniteNumber(candidate.sampling.phase)) return null
  if (candidate.gamutPolicy !== 'css' && candidate.gamutPolicy !== 'clip') return null

  const kind = candidate.kind
  const definitions = samplerParamDefinitions[kind]
  const sourceParams =
    candidate.params && typeof candidate.params === 'object' ? candidate.params : {}
  const params = Object.fromEntries(
    Object.entries(definitions).map(([key, definition]) => {
      const raw = sourceParams[key]
      const value = isFiniteNumber(raw) ? raw : definition.default
      const normalized = definition.integer ? Math.round(value) : value
      return [key, clamp(normalized, definition.min, definition.max)]
    }),
  )

  let formula: FormulaSet | undefined
  if (kind === 'custom') {
    const sourceFormula = candidate.formula ?? defaultFormula
    if (
      typeof sourceFormula.x !== 'string' ||
      typeof sourceFormula.y !== 'string' ||
      typeof sourceFormula.z !== 'string'
    ) {
      return null
    }
    try {
      formula = validateFormulaSet(sourceFormula).formula
    } catch {
      return null
    }
  }

  return createSamplerState(kind, {
    field,
    space: candidate.space,
    params,
    transform: {
      position: [...candidate.transform.position] as Vec3,
      rotation: [...candidate.transform.rotation] as Vec3,
      scale: clamp(candidate.transform.scale, 0.1, 4),
    },
    formula,
    sampling: {
      count: candidate.sampling.count,
      distribution: candidate.sampling.distribution,
      phase: normalizePhase(candidate.sampling.phase),
    },
    gamutPolicy: candidate.gamutPolicy,
  })
}

function polygonPoint(vertices: Vec3[], amount: number): Vec3 {
  const position = amount * vertices.length
  const index = Math.floor(position) % vertices.length
  const next = (index + 1) % vertices.length
  const fraction = position - Math.floor(position)
  const first = vertices[index]
  const second = vertices[next]
  return [
    first[0] + (second[0] - first[0]) * fraction,
    first[1] + (second[1] - first[1]) * fraction,
    first[2] + (second[2] - first[2]) * fraction,
  ]
}

export function getSamplerLocalPoint(sampler: SamplerState, t: number): Vec3 {
  const params = sampler.params
  const tau = Math.PI * 2
  const amount = clamp(t, 0, 1)

  switch (sampler.kind) {
    case 'line':
      return [(amount - 0.5) * params.length, 0, 0]
    case 'arc': {
      const angle = -params.sweep / 2 + amount * params.sweep
      return [Math.cos(angle) * params.radius, Math.sin(angle) * params.radius, 0]
    }
    case 'ring': {
      const angle = amount * tau
      return [Math.cos(angle) * params.radius, Math.sin(angle) * params.radius, 0]
    }
    case 'polygon': {
      const vertices = Array.from({ length: Math.round(params.sides) }, (_, index) => {
        const angle = (index / Math.round(params.sides)) * tau
        return [Math.cos(angle) * params.radius, Math.sin(angle) * params.radius, 0] as Vec3
      })
      return polygonPoint(vertices, amount)
    }
    case 'star': {
      const count = Math.round(params.points) * 2
      const vertices = Array.from({ length: count }, (_, index) => {
        const angle = (index / count) * tau
        const radius = index % 2 === 0 ? params.rOuter : params.rInner
        return [Math.cos(angle) * radius, Math.sin(angle) * radius, 0] as Vec3
      })
      return polygonPoint(vertices, amount)
    }
    case 'helix': {
      const angle = amount * params.turns * tau
      return [
        Math.cos(angle) * params.radius,
        Math.sin(angle) * params.radius,
        (amount - 0.5) * params.height,
      ]
    }
    case 'lissajous':
      return [
        Math.sin(params.a * amount * tau + params.phase),
        Math.sin(params.b * amount * tau),
        0,
      ]
    case 'rose': {
      const angle = amount * tau
      const radius = Math.cos(params.k * angle) * params.radius
      return [Math.cos(angle) * radius, Math.sin(angle) * radius, 0]
    }
    case 'custom':
      if (!sampler.formula) throw new FormulaValidationError('Custom sampler formula is missing.')
      return validateFormulaSet(sampler.formula).evaluate(amount)
  }
}

export function isSamplerClosed(sampler: SamplerState) {
  switch (sampler.kind) {
    case 'ring':
    case 'polygon':
    case 'star':
      return true
    case 'arc':
      return sampler.params.sweep >= Math.PI * 2 - 0.0001
    case 'lissajous':
      return Number.isInteger(sampler.params.a) && Number.isInteger(sampler.params.b)
    case 'rose':
      return Number.isInteger(sampler.params.k)
    case 'custom': {
      if (!sampler.formula) return false
      try {
        const compiled = validateFormulaSet(sampler.formula)
        const start = compiled.evaluate(0)
        const end = compiled.evaluate(1)
        return Math.hypot(end[0] - start[0], end[1] - start[1], end[2] - start[2]) < 0.000001
      } catch {
        return false
      }
    }
    default:
      return false
  }
}

export function applySamplerTransform(point: Vec3, transform: SamplerTransform): Vec3 {
  const [x, y, z] = point
  const [rotationX, rotationY, rotationZ] = transform.rotation.map(
    (angle) => (angle * Math.PI) / 180,
  )
  const cosX = Math.cos(rotationX)
  const sinX = Math.sin(rotationX)
  const cosY = Math.cos(rotationY)
  const sinY = Math.sin(rotationY)
  const cosZ = Math.cos(rotationZ)
  const sinZ = Math.sin(rotationZ)

  const y1 = y * cosX - z * sinX
  const z1 = y * sinX + z * cosX
  const x2 = x * cosY + z1 * sinY
  const z2 = -x * sinY + z1 * cosY
  const x3 = x2 * cosZ - y1 * sinZ
  const y3 = x2 * sinZ + y1 * cosZ
  const scale = transform.scale

  return [
    x3 * scale + transform.position[0],
    y3 * scale + transform.position[1],
    z2 * scale + transform.position[2],
  ]
}

function compileCustomSampler(sampler: SamplerState): ValidatedFormulaSet | null {
  if (sampler.kind !== 'custom' || !sampler.formula) return null
  try {
    return validateFormulaSet(sampler.formula)
  } catch {
    return null
  }
}

export function getSamplerCurvePoints(sampler: SamplerState, segments = 256): Vec3[] {
  const safeSegments = Math.max(2, Math.round(segments))
  if (sampler.kind === 'custom') {
    const compiled = compileCustomSampler(sampler)
    if (!compiled) return []
    try {
      return Array.from({ length: safeSegments + 1 }, (_, index) =>
        compiled.evaluate(index / safeSegments),
      )
    } catch {
      return []
    }
  }
  return Array.from({ length: safeSegments + 1 }, (_, index) =>
    getSamplerLocalPoint(sampler, index / safeSegments),
  )
}

interface ArcLengthLookup {
  sampler: SamplerState
  points: Vec3[]
  cumulative: number[]
  total: number
  evaluate?: (t: number) => Vec3
}

function buildArcLengthLookup(sampler: SamplerState, segments = 512): ArcLengthLookup {
  const points = getSamplerCurvePoints(sampler, segments)
  const cumulative = [0]
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1]
    const current = points[index]
    cumulative.push(
      cumulative[index - 1] +
        Math.hypot(current[0] - previous[0], current[1] - previous[1], current[2] - previous[2]),
    )
  }
  const custom = compileCustomSampler(sampler)
  return {
    sampler,
    points,
    cumulative,
    total: cumulative[cumulative.length - 1],
    evaluate: custom?.evaluate,
  }
}

function sampleArcLength(lookup: ArcLengthLookup, amount: number): Vec3 {
  if (!lookup.points.length) return [0, 0, 0]
  if (lookup.total <= 0.000001) return [...lookup.points[0]]
  const target = clamp(amount, 0, 1) * lookup.total
  let low = 0
  let high = lookup.cumulative.length - 1
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (lookup.cumulative[middle] < target) low = middle + 1
    else high = middle
  }
  const upper = Math.max(1, low)
  const lower = upper - 1
  const segmentLength = lookup.cumulative[upper] - lookup.cumulative[lower]
  const fraction =
    segmentLength > 0.000001 ? (target - lookup.cumulative[lower]) / segmentLength : 0
  const t = (lower + fraction) / (lookup.points.length - 1)
  return lookup.evaluate ? lookup.evaluate(t) : getSamplerLocalPoint(lookup.sampler, t)
}

export function getSamplerSamplePoints(sampler: SamplerState): Vec3[] {
  const custom = compileCustomSampler(sampler)
  if (sampler.kind === 'custom' && !custom) return []
  const closed = isSamplerClosed(sampler)
  const denominator = closed ? sampler.sampling.count : sampler.sampling.count - 1
  const phase = normalizePhase(sampler.sampling.phase)
  const amounts = Array.from({ length: sampler.sampling.count }, (_, index) => {
    const base = index / denominator
    return phase === 0 ? base : (((base + phase) % 1) + 1) % 1
  })
  const lookup =
    sampler.sampling.distribution === 'arc-length' ? buildArcLengthLookup(sampler, 512) : null
  if (lookup && !lookup.points.length) return []

  try {
    return amounts.map((amount) => {
      const local =
        sampler.sampling.distribution === 'uniform-t'
          ? custom
            ? custom.evaluate(amount)
            : getSamplerLocalPoint(sampler, amount)
          : sampleArcLength(lookup as ArcLengthLookup, amount)
      return applySamplerTransform(local, sampler.transform)
    })
  } catch {
    return []
  }
}

export function getSamplerCentroid(sampler: SamplerState, segments = 128): Vec3 {
  const points = getSamplerCurvePoints(sampler, segments)
  if (!points.length) return [0, 0, 0]
  return [
    points.reduce((total, point) => total + point[0], 0) / points.length,
    points.reduce((total, point) => total + point[1], 0) / points.length,
    points.reduce((total, point) => total + point[2], 0) / points.length,
  ]
}

export function getSamplerBounds(sampler: SamplerState, segments = 128) {
  const points = getSamplerCurvePoints(sampler, segments).map((point) =>
    applySamplerTransform(point, sampler.transform),
  )
  if (!points.length) {
    return { min: [-1, -1, -1] as Vec3, max: [1, 1, 1] as Vec3 }
  }
  return {
    min: [
      Math.min(...points.map((point) => point[0])),
      Math.min(...points.map((point) => point[1])),
      Math.min(...points.map((point) => point[2])),
    ] as Vec3,
    max: [
      Math.max(...points.map((point) => point[0])),
      Math.max(...points.map((point) => point[1])),
      Math.max(...points.map((point) => point[2])),
    ] as Vec3,
  }
}

export const samplingDistributions: SamplingDistribution[] = ['arc-length', 'uniform-t']
