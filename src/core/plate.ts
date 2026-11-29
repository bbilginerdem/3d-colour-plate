import { assignRoles, clamp, lerp, mapOklchColor, normalizeHue } from './color'
import { createSamplerState, getSamplerSamplePoints } from './sampler'
import type {
  ColourCount,
  ColourRole,
  PlateColor,
  PlateState,
  Point2,
  Vec3,
  WorkspaceMode,
} from './types'

const defaultHandles2d: Point2[] = [
  { x: 0.74, y: 0 },
  { x: 0, y: 0.74 },
  { x: -0.74, y: 0 },
  { x: 0, y: -0.74 },
]

export function createDefaultPlate(overrides: Partial<PlateState> = {}): PlateState {
  return {
    schemaVersion: 2,
    name: 'Untitled plate',
    workspace: '2d',
    mapping: 'lightness',
    colorCount: 5,
    hue: { min: 0, max: 360 },
    chroma: { min: 0, max: 0.28 },
    lightness: { min: 0.32, max: 0.82 },
    symmetry: true,
    handles2d: defaultHandles2d.map((point) => ({ ...point })),
    sampler: createSamplerState('ring'),
    background: 'dark',
    showLegend: true,
    roles: [],
    ...overrides,
  }
}

export function withWorkspace(state: PlateState, workspace: WorkspaceMode): PlateState {
  return { ...state, workspace }
}

function mixPoint2d(first: Point2, second: Point2, amount: number): Point2 {
  return {
    x: lerp(first.x, second.x, amount),
    y: lerp(first.y, second.y, amount),
  }
}

function sampleCyclic2d(points: Point2[], amount: number): Point2 {
  const position = amount * points.length
  const index = Math.floor(position) % points.length
  const next = (index + 1) % points.length
  return mixPoint2d(points[index], points[next], position - Math.floor(position))
}

export function sampleDiscOklch(
  ranges: Pick<PlateState, 'hue' | 'chroma' | 'lightness'>,
  point: Point2,
): [number, number, number] {
  const angle = Math.atan2(point.y, point.x)
  const hueAmount = (angle + Math.PI) / (Math.PI * 2)
  const chromaAmount = clamp(Math.hypot(point.x, point.y) / 0.86, 0, 1)
  const lightnessAmount = clamp(Math.hypot(point.x, point.y) / 0.86, 0, 1)
  return [
    lerp(0.98, (ranges.lightness.min + ranges.lightness.max) / 2, lightnessAmount),
    lerp(ranges.chroma.min, ranges.chroma.max, chromaAmount),
    normalizeHue(lerp(ranges.hue.min, ranges.hue.max, hueAmount)),
  ]
}

export function samplePlaneOklch(
  state: PlateState,
  x: number,
  y: number,
): [number, number, number] {
  const horizontal = clamp((x + 1) / 2, 0, 1)
  const vertical = clamp((y + 1) / 2, 0, 1)
  const chromaAmount = 0.42 + Math.sin(vertical * Math.PI) * 0.58
  return [
    lerp(state.lightness.min, state.lightness.max, vertical),
    lerp(state.chroma.min, state.chroma.max, chromaAmount),
    normalizeHue(lerp(state.hue.min, state.hue.max, horizontal)),
  ]
}

export function sampleSamplerPoint(state: PlateState, point: Vec3): [number, number, number] {
  const vertical = clamp((point[2] + 1) / 2, 0, 1)
  const lightness = lerp(state.lightness.min, state.lightness.max, vertical)
  if (state.sampler.space === 'oklch') {
    return [
      lightness,
      lerp(state.chroma.min, state.chroma.max, clamp(point[0], 0, 1)),
      normalizeHue(lerp(state.hue.min, state.hue.max, (point[1] + 1) / 2)),
    ]
  }
  const angle = Math.atan2(point[1], point[0])
  return [
    lightness,
    lerp(state.chroma.min, state.chroma.max, clamp(Math.hypot(point[0], point[1]), 0, 1)),
    normalizeHue(lerp(state.hue.min, state.hue.max, (angle + Math.PI) / (Math.PI * 2))),
  ]
}

export function generatePalette(state: PlateState): PlateColor[] {
  const gamutPolicy = state.workspace === '2d' ? 'css' : state.sampler.gamutPolicy
  const raw =
    state.workspace === '2d'
      ? Array.from({ length: state.colorCount }, (_, index) => {
          const oklch = sampleDiscOklch(
            state,
            sampleCyclic2d(state.handles2d, index / state.colorCount),
          )
          return mapOklchColor(oklch, gamutPolicy)
        })
      : getSamplerSamplePoints(state.sampler).map((point) => {
          const oklch = sampleSamplerPoint(state, point)
          return mapOklchColor(oklch, gamutPolicy)
        })

  const generated = assignRoles(raw)
  if (state.roles.length === generated.length) {
    return generated.map((color, index) => ({ ...color, role: state.roles[index] }))
  }
  return generated
}

export function randomizePlate(state: PlateState): PlateState {
  const hueStart = Math.random() * 300
  const hueSpan = 150 + Math.random() * 180
  const chromaMax = 0.16 + Math.random() * 0.14
  const lightnessMin = 0.18 + Math.random() * 0.16
  const lightnessMax = 0.72 + Math.random() * 0.2

  const jitter = (value: number, amount: number) =>
    clamp(value + (Math.random() - 0.5) * amount, -0.92, 0.92)

  return {
    ...state,
    name: `${state.name} variation`,
    hue: { min: hueStart, max: hueStart + hueSpan },
    chroma: { min: 0.02 + Math.random() * 0.04, max: chromaMax },
    lightness: { min: lightnessMin, max: Math.max(lightnessMax, lightnessMin + 0.35) },
    handles2d: state.handles2d.map((point) => ({
      x: jitter(point.x, 0.35),
      y: jitter(point.y, 0.35),
    })),
    sampler:
      state.workspace === '3d'
        ? {
            ...state.sampler,
            transform: {
              ...state.sampler.transform,
              position: [
                jitter(state.sampler.transform.position[0], 0.4),
                jitter(state.sampler.transform.position[1], 0.4),
                jitter(state.sampler.transform.position[2], 0.4),
              ],
              rotation: [
                state.sampler.transform.rotation[0] + (Math.random() - 0.5) * 35,
                state.sampler.transform.rotation[1] + (Math.random() - 0.5) * 35,
                state.sampler.transform.rotation[2] + (Math.random() - 0.5) * 50,
              ],
            },
            sampling: {
              ...state.sampler.sampling,
              phase: Math.random(),
            },
          }
        : state.sampler,
    roles: [],
  }
}

export const colourCounts: ColourCount[] = [3, 5, 7, 9]

export const roleNames: ColourRole[] = [
  'Primary',
  'Secondary',
  'Accent',
  'Background',
  'Text',
  'Extra',
]

export const presets: PlateState[] = [
  createDefaultPlate({
    name: 'Solar kiln',
    hue: { min: 35, max: 110 },
    chroma: { min: 0.04, max: 0.26 },
    lightness: { min: 0.22, max: 0.9 },
  }),
  createDefaultPlate({
    name: 'Tidal glass',
    workspace: '3d',
    hue: { min: 185, max: 285 },
    chroma: { min: 0.03, max: 0.2 },
    lightness: { min: 0.2, max: 0.88 },
    sampler: createSamplerState('helix', {
      params: { radius: 0.82, turns: 2.25, height: 2 },
      transform: { position: [0, 0, 0], rotation: [0, 0, 15], scale: 1 },
    }),
  }),
  createDefaultPlate({
    name: 'Orchid signal',
    hue: { min: 275, max: 395 },
    chroma: { min: 0.05, max: 0.29 },
    lightness: { min: 0.26, max: 0.84 },
    background: 'light',
  }),
  createDefaultPlate({
    name: 'Moss circuit',
    workspace: '3d',
    hue: { min: 80, max: 175 },
    chroma: { min: 0.025, max: 0.18 },
    lightness: { min: 0.18, max: 0.78 },
    sampler: createSamplerState('rose', {
      params: { k: 5, radius: 1.3 },
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 },
    }),
  }),
]
