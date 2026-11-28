import { assignRoles, clamp, lerp, normalizeHue, oklchToHex } from './color'
import type {
  ColourCount,
  ColourRole,
  PlateColor,
  PlateState,
  Point2,
  Point3,
  WorkspaceMode,
} from './types'

const defaultHandles2d: Point2[] = [
  { x: 0.74, y: 0 },
  { x: 0, y: 0.74 },
  { x: -0.74, y: 0 },
  { x: 0, y: -0.74 },
]

const defaultHandles3d: Point3[] = [
  { x: 0.78, y: 0, z: 0.15 },
  { x: 0, y: 0.68, z: -0.2 },
  { x: -0.78, y: 0, z: 0.35 },
  { x: 0, y: -0.68, z: -0.1 },
]

export function createDefaultPlate(overrides: Partial<PlateState> = {}): PlateState {
  return {
    version: 1,
    name: 'Untitled plate',
    workspace: '2d',
    shape: 'disc',
    mapping: 'lightness',
    colorCount: 5,
    hue: { min: 0, max: 360 },
    chroma: { min: 0, max: 0.28 },
    lightness: { min: 0.32, max: 0.82 },
    symmetry: true,
    handles2d: defaultHandles2d.map((point) => ({ ...point })),
    handles3d: defaultHandles3d.map((point) => ({ ...point })),
    background: 'dark',
    showLegend: true,
    roles: [],
    ...overrides,
  }
}

export function withWorkspace(state: PlateState, workspace: WorkspaceMode): PlateState {
  return {
    ...state,
    workspace,
    shape: workspace === '2d' ? 'disc' : 'symmetric-ellipse',
  }
}

function mixPoint2d(first: Point2, second: Point2, amount: number): Point2 {
  return {
    x: lerp(first.x, second.x, amount),
    y: lerp(first.y, second.y, amount),
  }
}

function mixPoint3d(first: Point3, second: Point3, amount: number): Point3 {
  return {
    x: lerp(first.x, second.x, amount),
    y: lerp(first.y, second.y, amount),
    z: lerp(first.z, second.z, amount),
  }
}

function sampleCyclic2d(points: Point2[], amount: number): Point2 {
  const position = amount * points.length
  const index = Math.floor(position) % points.length
  const next = (index + 1) % points.length
  return mixPoint2d(points[index], points[next], position - Math.floor(position))
}

function sampleCyclic3d(points: Point3[], amount: number): Point3 {
  const position = amount * points.length
  const index = Math.floor(position) % points.length
  const next = (index + 1) % points.length
  return mixPoint3d(points[index], points[next], position - Math.floor(position))
}

function sample2d(state: PlateState, point: Point2): [number, number, number] {
  const angle = Math.atan2(point.y, point.x)
  const hueAmount = (angle + Math.PI) / (Math.PI * 2)
  const chromaAmount = clamp(Math.hypot(point.x, point.y) / 0.86, 0, 1)
  const lightnessAmount = clamp(Math.hypot(point.x, point.y) / 0.86, 0, 1)
  return [
    lerp(0.98, (state.lightness.min + state.lightness.max) / 2, lightnessAmount),
    lerp(state.chroma.min, state.chroma.max, chromaAmount),
    normalizeHue(lerp(state.hue.min, state.hue.max, hueAmount)),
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

function sample3d(state: PlateState, point: Point3): [number, number, number] {
  return samplePlaneOklch(state, point.x, point.y)
}

export function generatePalette(state: PlateState): PlateColor[] {
  const raw = Array.from({ length: state.colorCount }, (_, index) => {
    const amount = index / state.colorCount
    const oklch =
      state.workspace === '2d'
        ? sample2d(state, sampleCyclic2d(state.handles2d, amount))
        : sample3d(state, sampleCyclic3d(state.handles3d, amount))
    return {
      oklch,
      hex: oklchToHex(...oklch),
    }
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
    handles3d: state.handles3d.map((point) => ({
      x: jitter(point.x, 0.3),
      y: jitter(point.y, 0.3),
      z: clamp(point.z + (Math.random() - 0.5) * 0.7, -0.9, 0.9),
    })),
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
    shape: 'symmetric-ellipse',
    hue: { min: 185, max: 285 },
    chroma: { min: 0.03, max: 0.2 },
    lightness: { min: 0.2, max: 0.88 },
    handles3d: [
      { x: 0.82, y: 0.05, z: 0.55 },
      { x: -0.05, y: 0.7, z: -0.35 },
      { x: -0.82, y: -0.05, z: 0.2 },
      { x: 0.05, y: -0.7, z: -0.55 },
    ],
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
    shape: 'symmetric-ellipse',
    hue: { min: 80, max: 175 },
    chroma: { min: 0.025, max: 0.18 },
    lightness: { min: 0.18, max: 0.78 },
    handles3d: [
      { x: 0.65, y: 0.1, z: -0.55 },
      { x: -0.1, y: 0.72, z: 0.45 },
      { x: -0.65, y: -0.1, z: 0.05 },
      { x: 0.1, y: -0.72, z: -0.05 },
    ],
  }),
]
