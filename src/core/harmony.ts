import { clamp, deltaEOk, isOklchInSrgbGamut } from './color'
import { createDisc2dHandles, disc2dShapes, getDisc2dSamplePoints, getDisc2dShape } from './disc2d'
import { generatePalette, sampleDiscOklch, sampleSamplerPoint } from './plate'
import { applySamplerTransform, getSamplerCurvePoints, getSamplerSamplePoints } from './sampler'
import type {
  Disc2dShape,
  OklchTuple,
  PlateColor,
  PlateState,
  Point2,
  SamplerState,
  SamplerTransform,
  Vec3,
} from './types'
import {
  constrainSamplerToVolume,
  sampleVolumeOklch,
  VOLUME_LIMIT,
  VOLUME_SHAPE_SCALE,
} from './volume'

export type HarmonyId =
  | 'neutral'
  | 'monochromatic'
  | 'analogous'
  | 'complementary'
  | 'split'
  | 'triadic'
  | 'tetradic'
  | 'square'
  | 'accented'
  | 'pentadic'
  | 'hexadic'

interface HarmonySector {
  /** Sector centre as a hue offset from the template's base hue, in degrees. */
  center: number
  /** Hues within this distance of the centre count as on-template. */
  halfWidth: number
}

export interface HarmonyTemplate {
  id: HarmonyId
  name: string
  /** One-line description of the colour-choosing method. */
  method: string
  sectors: HarmonySector[]
  /** Sectors that are distinct under the template's rotational symmetry. */
  anchors: number
}

const even = (count: number, halfWidth: number): HarmonySector[] =>
  Array.from({ length: count }, (_, index) => ({ center: (index * 360) / count, halfWidth }))

/**
 * Classical hue-wheel schemes as sector templates (after Matsuda's harmonic
 * templates). Order is specificity: when two templates fit equally, the
 * earlier, tighter one names the palette.
 */
export const harmonyTemplates: HarmonyTemplate[] = [
  {
    id: 'monochromatic',
    name: 'Monochromatic',
    method: 'One hue, varied in lightness and chroma.',
    sectors: [{ center: 0, halfWidth: 7 }],
    anchors: 1,
  },
  {
    id: 'complementary',
    name: 'Complementary',
    method: 'Two hues on opposite sides of the wheel.',
    sectors: even(2, 9),
    anchors: 1,
  },
  {
    id: 'split',
    name: 'Split complementary',
    method: 'A base hue against the two neighbours of its complement.',
    sectors: [
      { center: 0, halfWidth: 9 },
      { center: 150, halfWidth: 9 },
      { center: 210, halfWidth: 9 },
    ],
    anchors: 3,
  },
  {
    id: 'triadic',
    name: 'Triadic',
    method: 'Three hues spaced 120° apart.',
    sectors: even(3, 9),
    anchors: 1,
  },
  {
    id: 'tetradic',
    name: 'Tetradic',
    method: 'Two complementary pairs set 60° apart.',
    sectors: [
      { center: 0, halfWidth: 8 },
      { center: 60, halfWidth: 8 },
      { center: 180, halfWidth: 8 },
      { center: 240, halfWidth: 8 },
    ],
    anchors: 2,
  },
  {
    id: 'square',
    name: 'Square',
    method: 'Four hues spaced 90° apart.',
    sectors: even(4, 8),
    anchors: 1,
  },
  {
    id: 'analogous',
    name: 'Analogous',
    method: 'Neighbouring hues within one arc of the wheel.',
    sectors: [{ center: 0, halfWidth: 36 }],
    anchors: 1,
  },
  {
    id: 'accented',
    name: 'Accented analogous',
    method: 'An analogous arc with one complementary accent.',
    sectors: [
      { center: 0, halfWidth: 36 },
      { center: 180, halfWidth: 9 },
    ],
    anchors: 2,
  },
  {
    id: 'pentadic',
    name: 'Pentadic',
    method: 'Five hues spaced 72° apart.',
    sectors: even(5, 8),
    anchors: 1,
  },
  {
    id: 'hexadic',
    name: 'Hexadic',
    method: 'Three complementary pairs spaced 60° apart.',
    sectors: even(6, 8),
    anchors: 1,
  },
]

export interface HarmonyMatch {
  id: HarmonyId
  name: string
  method: string
  /** Chroma-weighted mean distance of the hues from the template, in degrees. */
  deviation: number
}

export interface PaletteScoreParts {
  /** Fit of the hues to the closest harmony template. */
  hue: number
  /** Tonal range and evenness of the lightness steps. */
  lightness: number
  /** Consistency and presence of chroma. */
  chroma: number
  /** Separation of the two most similar colours. */
  distinct: number
  /** Share of colours inside the sRGB gamut. */
  gamut: number
}

export interface PaletteScore {
  /** Weighted coherence, 0–1. */
  total: number
  harmony: HarmonyMatch
  parts: PaletteScoreParts
}

export const scoreWeights: PaletteScoreParts = {
  hue: 0.34,
  lightness: 0.22,
  chroma: 0.12,
  distinct: 0.17,
  gamut: 0.15,
}

/** Chroma at which a colour's hue starts to count, and where it counts fully. */
const NEUTRAL_CHROMA = 0.015
const CHROMATIC_CHROMA = 0.05
/** A sector counts as used when a chromatic colour lies within this margin of it. */
const COVER_MARGIN = 10
/** Deviation charged, in degrees, for each sector of a template left unused. */
const UNCOVERED_PENALTY = 30
/** Hue deviation, in degrees, at which the hue score drops to 1/e. */
const HUE_TOLERANCE = 14
const NEUTRAL_HUE_SCORE = 0.6

const neutralMatch: HarmonyMatch = {
  id: 'neutral',
  name: 'Neutral',
  method: 'Near-neutral colours with no dominant hue relationship.',
  deviation: 0,
}

function hueWeight(chroma: number) {
  return clamp((chroma - NEUTRAL_CHROMA) / (CHROMATIC_CHROMA - NEUTRAL_CHROMA), 0, 1)
}

function angularDistance(first: number, second: number) {
  const distance = Math.abs(first - second) % 360
  return distance > 180 ? 360 - distance : distance
}

/**
 * Cost of fitting the hues to a template at one rotation: chroma-weighted
 * deviation plus a charge for unused sectors, both scaled by the weight sum.
 * Gives up early once the cost reaches `bound`.
 */
function templateCost(
  hues: number[],
  weights: number[],
  weightSum: number,
  template: HarmonyTemplate,
  rotation: number,
  bound: number,
) {
  const { sectors } = template
  let total = 0
  let covered = 0
  for (let index = 0; index < hues.length; index += 1) {
    let best = 360
    let bestSector = 0
    for (let sector = 0; sector < sectors.length; sector += 1) {
      const distance =
        angularDistance(hues[index], rotation + sectors[sector].center) - sectors[sector].halfWidth
      if (distance < best) {
        best = distance
        bestSector = sector
      }
    }
    if (best <= COVER_MARGIN && weights[index] >= 0.5) covered |= 1 << bestSector
    if (best > 0) {
      total += weights[index] * best
      if (total >= bound) return Number.POSITIVE_INFINITY
    }
  }
  for (let sector = 0; sector < sectors.length; sector += 1) {
    if (!(covered & (1 << sector))) total += UNCOVERED_PENALTY * weightSum
  }
  return total
}

/** Finds the harmony template that best explains a palette's hues. */
export function matchHarmony(colors: OklchTuple[]): HarmonyMatch {
  const hues: number[] = []
  const weights: number[] = []
  let weightSum = 0
  for (const color of colors) {
    const weight = hueWeight(color[1])
    if (weight <= 0) continue
    hues.push(color[2])
    weights.push(weight)
    weightSum += weight
  }
  if (weightSum < 0.5) return neutralMatch

  let bestTemplate = harmonyTemplates[0]
  let bestCost = Number.POSITIVE_INFINITY
  // A later template has to beat the current one by this margin, so ties keep
  // the earlier, more specific template.
  const margin = 0.5 * weightSum
  for (const template of harmonyTemplates) {
    let cost = bestCost - margin
    let improved = false
    // The best rotation always puts some hue on a sector centre or edge.
    for (let index = 0; index < hues.length; index += 1) {
      if (weights[index] < 0.25) continue
      for (let anchor = 0; anchor < template.anchors; anchor += 1) {
        const { center, halfWidth } = template.sectors[anchor]
        const base = hues[index] - center
        const offsets = halfWidth >= 15 ? 3 : 1
        for (let offset = 0; offset < offsets; offset += 1) {
          const rotation = base + (offset === 0 ? 0 : offset === 1 ? -halfWidth : halfWidth)
          const next = templateCost(hues, weights, weightSum, template, rotation, cost)
          if (next < cost) {
            cost = next
            improved = true
          }
        }
      }
    }
    if (improved) {
      bestCost = cost
      bestTemplate = template
    }
  }
  return {
    id: bestTemplate.id,
    name: bestTemplate.name,
    method: bestTemplate.method,
    deviation: bestCost / weightSum,
  }
}

function lightnessScore(colors: OklchTuple[]) {
  if (colors.length < 2) return 0
  const sorted = colors.map((color) => color[0]).sort((first, second) => first - second)
  const range = sorted[sorted.length - 1] - sorted[0]
  const rangeScore = clamp(range / 0.5, 0, 1)
  if (range < 0.02) return 0
  const meanGap = range / (sorted.length - 1)
  let variance = 0
  for (let index = 1; index < sorted.length; index += 1) {
    variance += (sorted[index] - sorted[index - 1] - meanGap) ** 2
  }
  const evenness = 1 - clamp(Math.sqrt(variance / (sorted.length - 1)) / meanGap, 0, 1)
  return 0.65 * rangeScore + 0.35 * evenness
}

function chromaScore(colors: OklchTuple[]) {
  if (!colors.length) return 0
  let sum = 0
  let max = 0
  for (const color of colors) {
    sum += color[1]
    max = Math.max(max, color[1])
  }
  const mean = sum / colors.length
  let variance = 0
  for (const color of colors) variance += (color[1] - mean) ** 2
  const consistency = 1 - clamp(Math.sqrt(variance / colors.length) / 0.09, 0, 1)
  return 0.6 * consistency + 0.4 * clamp(max / 0.12, 0, 1)
}

function distinctScore(colors: OklchTuple[]) {
  if (colors.length < 2) return 0
  let closest = Number.POSITIVE_INFINITY
  for (let first = 0; first < colors.length; first += 1) {
    for (let second = first + 1; second < colors.length; second += 1) {
      closest = Math.min(closest, deltaEOk(colors[first], colors[second]))
    }
  }
  return clamp(closest / 0.1, 0, 1)
}

/** Everything except the gamut term, which needs colour conversion. */
function scoreWithoutGamut(colors: OklchTuple[]) {
  const harmony = matchHarmony(colors)
  const hue =
    harmony.id === 'neutral'
      ? NEUTRAL_HUE_SCORE
      : Math.exp(-((harmony.deviation / HUE_TOLERANCE) ** 2))
  const parts = {
    hue,
    lightness: lightnessScore(colors),
    chroma: chromaScore(colors),
    distinct: distinctScore(colors),
  }
  const partial =
    scoreWeights.hue * parts.hue +
    scoreWeights.lightness * parts.lightness +
    scoreWeights.chroma * parts.chroma +
    scoreWeights.distinct * parts.distinct
  return { harmony, parts, partial }
}

function gamutShare(colors: OklchTuple[]) {
  if (!colors.length) return 0
  let inside = 0
  for (const color of colors) if (isOklchInSrgbGamut(color)) inside += 1
  return inside / colors.length
}

/**
 * Coherence of a palette: how well its hues follow a harmony method, how usable
 * its lightness ladder is, and how consistent, separable and displayable the
 * colours are. `inGamut` skips the gamut test when the caller already knows it.
 */
export function scorePalette(colors: OklchTuple[], inGamut?: boolean[]): PaletteScore {
  const { harmony, parts, partial } = scoreWithoutGamut(colors)
  const gamut = inGamut
    ? inGamut.filter(Boolean).length / Math.max(1, inGamut.length)
    : gamutShare(colors)
  return {
    total: partial + scoreWeights.gamut * gamut,
    harmony,
    parts: { ...parts, gamut },
  }
}

/** Scores the colours a plate actually shows, after gamut mapping. */
export function scorePlateColors(colors: PlateColor[]): PaletteScore {
  return scorePalette(
    colors.map((color) => color.mappedOklch),
    colors.map((color) => !color.corrected),
  )
}

export type OptimalPatch =
  | { workspace: '2d'; shape2d: Disc2dShape; handles2d: Point2[] }
  | { workspace: '3d'; transform: SamplerTransform }

export interface OptimalChoice {
  id: string
  /** Harmony method the suggested palette follows. */
  title: string
  /** What the placement is: the 2D shape, or the method behind a 3D placement. */
  detail: string
  /** True for the suggestion that keeps the current shape. */
  keepsShape: boolean
  patch: OptimalPatch
  score: PaletteScore
  swatches: string[]
}

export function applyOptimalChoice(state: PlateState, patch: OptimalPatch): PlateState {
  if (patch.workspace === '2d') {
    return { ...state, shape2d: patch.shape2d, handles2d: patch.handles2d, roles: [] }
  }
  return { ...state, sampler: { ...state.sampler, transform: patch.transform }, roles: [] }
}

interface Candidate {
  group: string
  patch: OptimalPatch
  colors: OklchTuple[]
  harmony: HarmonyMatch
  /** Score without the gamut term, minus the stay-close bias. */
  partial: number
  full: number
}

/** Alternatives scoring below this are not offered. */
const MIN_ALTERNATIVE_SCORE = 0.45

/** Small preference for placements near the current one, so equal options do not jump. */
const STAY_CLOSE_BIAS = 0.012

/**
 * Best candidate per group. Candidates are visited by their upper bound (all
 * colours in gamut), so the gamut test only runs where it can change the result.
 */
function bestPerGroup(candidates: Candidate[]) {
  candidates.sort((first, second) => second.partial - first.partial)
  const best = new Map<string, Candidate>()
  for (const candidate of candidates) {
    const leader = best.get(candidate.group)
    if (leader && leader.full >= candidate.partial + scoreWeights.gamut) continue
    candidate.full = candidate.partial + scoreWeights.gamut * gamutShare(candidate.colors)
    if (!leader || candidate.full > leader.full) best.set(candidate.group, candidate)
  }
  return best
}

const DISC_RADII = [0.4, 0.5, 0.58, 0.66, 0.74, 0.8, 0.86, 0.92]
const DISC_ANGLE_STEPS = 72

function discCandidates(state: PlateState): Candidate[] {
  const first = state.handles2d[0] ?? { x: 0.74, y: 0 }
  const baseAngle = Math.atan2(first.y, first.x)
  const baseRadius = Math.hypot(first.x, first.y)
  const candidates: Candidate[] = []
  for (const { shape } of disc2dShapes) {
    const current = shape === state.shape2d
    for (const radius of DISC_RADII) {
      for (let step = 0; step < DISC_ANGLE_STEPS; step += 1) {
        const turn = step / DISC_ANGLE_STEPS
        const handles2d = createDisc2dHandles(shape, baseAngle + turn * Math.PI * 2, radius)
        const colors = getDisc2dSamplePoints(shape, handles2d, state.colorCount).map((point) =>
          sampleDiscOklch(state, point),
        )
        const { harmony, partial } = scoreWithoutGamut(colors)
        const distance = Math.min(turn, 1 - turn) + Math.abs(radius - baseRadius)
        candidates.push({
          group: shape,
          patch: { workspace: '2d', shape2d: shape, handles2d },
          colors,
          harmony,
          partial: partial - (current ? STAY_CLOSE_BIAS * Math.min(1, distance) : 0),
          full: 0,
        })
      }
    }
  }
  return candidates
}

const IDENTITY: SamplerTransform = { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 }
const SAMPLER_SCALE_FACTORS = [1, 0.7, 1.4]
const SAMPLER_ROTATION_STEPS = 12
const GRAPH_POSITION_LIMIT = 0.9

function spread(min: number, max: number, count: number) {
  if (count < 2 || max - min < 1e-6) return [(min + max) / 2]
  return Array.from({ length: count }, (_, index) => min + ((max - min) * index) / (count - 1))
}

function samplerCandidates(state: PlateState): Candidate[] {
  const { sampler } = state
  const volume = sampler.field === 'volume'
  const local = getSamplerSamplePoints({ ...sampler, transform: IDENTITY })
  if (!local.length) return []
  const curve = getSamplerCurvePoints(sampler, 64)
  const current = sampler.transform
  const colourAt = (point: Vec3): OklchTuple =>
    volume
      ? sampleVolumeOklch(
          state,
          point[0] * VOLUME_SHAPE_SCALE,
          point[1] * VOLUME_SHAPE_SCALE,
          point[2] * VOLUME_SHAPE_SCALE,
        )
      : sampleSamplerPoint(state, point)

  const candidates: Candidate[] = []
  const add = (transform: SamplerTransform, distance: number) => {
    const colors = local.map((point) => colourAt(applySamplerTransform(point, transform)))
    const { harmony, partial } = scoreWithoutGamut(colors)
    candidates.push({
      group: harmony.id,
      patch: { workspace: '3d', transform },
      colors,
      harmony,
      partial: partial - STAY_CLOSE_BIAS * Math.min(1, distance),
      full: 0,
    })
  }

  // The current placement is always a candidate, so a suggestion never scores below it.
  add(current, 0)

  const scales = [
    ...new Set(SAMPLER_SCALE_FACTORS.map((factor) => clamp(current.scale * factor, 0.1, 4))),
  ]
  const limit = VOLUME_LIMIT / VOLUME_SHAPE_SCALE
  for (const scale of scales) {
    for (let step = 0; step < SAMPLER_ROTATION_STEPS; step += 1) {
      const turn = step / SAMPLER_ROTATION_STEPS
      const rotation: Vec3 = [
        current.rotation[0],
        current.rotation[1],
        current.rotation[2] + turn * 360,
      ]
      const min: Vec3 = [
        Number.POSITIVE_INFINITY,
        Number.POSITIVE_INFINITY,
        Number.POSITIVE_INFINITY,
      ]
      const max: Vec3 = [
        Number.NEGATIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
      ]
      for (const point of curve) {
        const placed = applySamplerTransform(point, { position: [0, 0, 0], rotation, scale })
        for (let axis = 0; axis < 3; axis += 1) {
          min[axis] = Math.min(min[axis], placed[axis])
          max[axis] = Math.max(max[axis], placed[axis])
        }
      }
      // In the volume the whole shape must stay inside the box; skip sizes that cannot fit.
      const low = (axis: number) => (volume ? -limit - min[axis] : -GRAPH_POSITION_LIMIT)
      const high = (axis: number) => (volume ? limit - max[axis] : GRAPH_POSITION_LIMIT)
      if (volume && [0, 1, 2].some((axis) => low(axis) > high(axis))) continue
      const xs = spread(low(0), high(0), volume ? 7 : 5)
      const ys = spread(low(1), high(1), 5)
      const zs = spread(low(2), high(2), volume ? 4 : 5)
      const turnDistance = Math.min(turn, 1 - turn) + Math.abs(scale / current.scale - 1)
      for (const x of xs) {
        for (const y of ys) {
          for (const z of zs) {
            const offset =
              Math.hypot(
                x - current.position[0],
                y - current.position[1],
                z - current.position[2],
              ) / (volume ? limit * 2 : 2)
            add({ position: [x, y, z], rotation, scale }, turnDistance + offset)
          }
        }
      }
    }
  }
  return candidates
}

function toChoice(state: PlateState, candidate: Candidate, keepsShape: boolean): OptimalChoice {
  let { patch } = candidate
  if (patch.workspace === '3d' && state.sampler.field === 'volume') {
    const sampler: SamplerState = { ...state.sampler, transform: patch.transform }
    patch = { workspace: '3d', transform: constrainSamplerToVolume(sampler) }
  }
  const colors = generatePalette(applyOptimalChoice(state, patch))
  const score = scorePlateColors(colors)
  return {
    id: `${candidate.group}-${score.harmony.id}`,
    title: score.harmony.name,
    detail: patch.workspace === '2d' ? getDisc2dShape(patch.shape2d).name : score.harmony.method,
    keepsShape,
    patch,
    score,
    swatches: colors.map((color) => color.hex),
  }
}

/**
 * Suggests placements whose palettes are the most coherent for the current
 * ranges and colour count. The first keeps the current shape; the rest are the
 * best alternatives, one per harmony method. The search is deterministic.
 */
export function suggestOptimalChoices(state: PlateState, limit = 4): OptimalChoice[] {
  const is2d = state.workspace === '2d'
  const best = bestPerGroup(is2d ? discCandidates(state) : samplerCandidates(state))
  if (!best.size) return []
  const ranked = [...best.values()].sort((first, second) => second.full - first.full)
  const keep = is2d ? best.get(state.shape2d) : ranked[0]
  const ordered = keep ? [keep, ...ranked.filter((candidate) => candidate !== keep)] : ranked

  const choices: OptimalChoice[] = []
  const methods = new Set<HarmonyId>()
  for (const candidate of ordered) {
    if (choices.length >= limit) break
    const choice = toChoice(state, candidate, candidate === keep)
    const method = choice.score.harmony.id
    if (methods.has(method)) continue
    // Alternatives have to be worth switching to: chromatic and reasonably coherent.
    if (choices.length && (method === 'neutral' || choice.score.total < MIN_ALTERNATIVE_SCORE)) {
      continue
    }
    methods.add(method)
    choices.push(choice)
  }
  return choices
}
