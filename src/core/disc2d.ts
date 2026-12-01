import { clamp, lerp } from './color'
import type { Disc2dShape, Point2 } from './types'

/** Largest anchor radius allowed on the disc (the field saturates at 0.86). */
export const DISC_MAX_RADIUS = 0.92
const DEFAULT_RADIUS = 0.74
const TAU = Math.PI * 2

export interface Disc2dShapeDefinition {
  shape: Disc2dShape
  name: string
  description: string
  /** Anchor angles in radians, in drawing order. */
  angles: number[]
  /** Anchor radii relative to the first anchor. */
  radii: number[]
  /** Closed shapes wrap from the last anchor back to the first. */
  closed: boolean
  /** Arcs interpolate in polar coordinates so they stay concentric with the disc. */
  interpolation: 'linear' | 'polar'
}

const evenAngles = (count: number) => Array.from({ length: count }, (_, i) => (i / count) * TAU)

export const disc2dShapes: Disc2dShapeDefinition[] = [
  {
    shape: 'complement',
    name: 'Complement Line',
    description: 'Two opposite hues joined through the neutral centre, with tints in between.',
    angles: [0, Math.PI],
    radii: [1, 1],
    closed: false,
    interpolation: 'linear',
  },
  {
    shape: 'analogous',
    name: 'Analogous Arc',
    description: 'Neighbouring hues along one arc of the wheel for calm, related palettes.',
    angles: [-Math.PI / 4, 0, Math.PI / 4],
    radii: [1, 1, 1],
    closed: false,
    interpolation: 'polar',
  },
  {
    shape: 'triad',
    name: 'Triad Triangle',
    description: 'Three evenly spaced hues for balanced, high-contrast palettes.',
    angles: evenAngles(3),
    radii: [1, 1, 1],
    closed: true,
    interpolation: 'linear',
  },
  {
    shape: 'split',
    name: 'Split Complement',
    description: 'One base hue against the two neighbours of its complement.',
    angles: [0, (5 * Math.PI) / 6, (7 * Math.PI) / 6],
    radii: [1, 1, 1],
    closed: true,
    interpolation: 'linear',
  },
  {
    shape: 'square',
    name: 'Tetrad Square',
    description: 'Four evenly spaced hues: two complementary pairs at right angles.',
    angles: evenAngles(4),
    radii: [1, 1, 1, 1],
    closed: true,
    interpolation: 'linear',
  },
  {
    shape: 'rectangle',
    name: 'Tetrad Rectangle',
    description: 'Two complementary pairs set 60° apart for a warmer or cooler bias.',
    angles: [0, Math.PI / 3, Math.PI, (4 * Math.PI) / 3],
    radii: [1, 1, 1, 1],
    closed: true,
    interpolation: 'linear',
  },
  {
    shape: 'pentagon',
    name: 'Pentagon',
    description: 'Five evenly spaced hues for broad, categorical palettes.',
    angles: evenAngles(5),
    radii: [1, 1, 1, 1, 1],
    closed: true,
    interpolation: 'linear',
  },
  {
    shape: 'hexagon',
    name: 'Hexagon',
    description: 'Six evenly spaced hues: three complementary pairs.',
    angles: evenAngles(6),
    radii: [1, 1, 1, 1, 1, 1],
    closed: true,
    interpolation: 'linear',
  },
  {
    shape: 'star',
    name: 'Star',
    description: 'Vivid outer points alternate with softer inner tints near the centre.',
    angles: evenAngles(10),
    radii: Array.from({ length: 10 }, (_, i) => (i % 2 === 0 ? 1 : 0.42)),
    closed: true,
    interpolation: 'linear',
  },
]

const definitions = new Map(disc2dShapes.map((definition) => [definition.shape, definition]))

export const disc2dShapeIds = disc2dShapes.map((definition) => definition.shape)

export function isDisc2dShape(value: unknown): value is Disc2dShape {
  return typeof value === 'string' && definitions.has(value as Disc2dShape)
}

export function getDisc2dShape(shape: Disc2dShape): Disc2dShapeDefinition {
  const definition = definitions.get(shape)
  if (!definition) throw new Error(`Unknown 2D shape: ${shape}`)
  return definition
}

export function disc2dAnchorCount(shape: Disc2dShape) {
  return getDisc2dShape(shape).angles.length
}

// Trims floating-point noise such as cos(pi / 2) so templates serialise cleanly.
// Adding 0 normalises -0, which would not survive a JSON round-trip.
const tidy = (value: number) => Math.round(value * 1e9) / 1e9 + 0

/** Scales handles down uniformly so every anchor stays inside the disc. */
function fitToDisc(handles: Point2[]): Point2[] {
  const maxRadius = Math.max(...handles.map((handle) => Math.hypot(handle.x, handle.y)))
  if (maxRadius <= DISC_MAX_RADIUS) return handles
  const fit = DISC_MAX_RADIUS / maxRadius
  return handles.map((handle) => ({ x: handle.x * fit, y: handle.y * fit }))
}

/**
 * Builds anchors for a shape whose first anchor sits at `angle` (radians) and
 * `radius`; the remaining anchors follow the shape's template rigidly.
 */
export function createDisc2dHandles(
  shape: Disc2dShape,
  angle = 0,
  radius = DEFAULT_RADIUS,
): Point2[] {
  const definition = getDisc2dShape(shape)
  const rotation = angle - definition.angles[0]
  return fitToDisc(
    definition.angles.map((templateAngle, index) => {
      const anchorRadius = radius * definition.radii[index]
      return {
        x: tidy(Math.cos(templateAngle + rotation) * anchorRadius),
        y: tidy(Math.sin(templateAngle + rotation) * anchorRadius),
      }
    }),
  )
}

/** Switches shape while keeping the current orientation and size of the first anchor. */
export function convertDisc2dShape(handles: Point2[], shape: Disc2dShape): Point2[] {
  const first = handles[0] ?? { x: DEFAULT_RADIUS, y: 0 }
  const radius = Math.hypot(first.x, first.y)
  if (radius < 0.08) return createDisc2dHandles(shape)
  return createDisc2dHandles(shape, Math.atan2(first.y, first.x), radius)
}

/** Rotates (radians) and scales anchors about the disc centre, keeping the shape rigid. */
export function transformDisc2dHandles(
  handles: Point2[],
  rotation: number,
  scale: number,
): Point2[] {
  const cosine = Math.cos(rotation)
  const sine = Math.sin(rotation)
  return fitToDisc(
    handles.map((handle) => ({
      x: (handle.x * cosine - handle.y * sine) * scale,
      y: (handle.x * sine + handle.y * cosine) * scale,
    })),
  )
}

/** Smallest outer-anchor radius reachable with the keyboard, so the shape stays visible. */
export const DISC_MIN_KEYBOARD_RADIUS = 0.12

/**
 * Keyboard step: rotates by `degrees` and resizes by `scale` about the centre.
 * Shrinking stops once the outermost anchor reaches DISC_MIN_KEYBOARD_RADIUS.
 */
export function nudgeDisc2dHandles(handles: Point2[], degrees: number, scale: number): Point2[] {
  const outer = Math.max(0, ...handles.map((handle) => Math.hypot(handle.x, handle.y)))
  if (outer === 0) return handles
  const safeScale =
    outer * scale < DISC_MIN_KEYBOARD_RADIUS ? Math.min(1, DISC_MIN_KEYBOARD_RADIUS / outer) : scale
  return transformDisc2dHandles(handles, (degrees * Math.PI) / 180, safeScale)
}

/** Anchor position for assistive text: clockwise angle from the right (0–359°) and distance from the centre in percent of the disc radius. */
export function describeDisc2dAnchor(handle: Point2): { angle: number; distance: number } {
  const degrees = Math.round((Math.atan2(handle.y, handle.x) * 180) / Math.PI)
  return {
    angle: ((degrees % 360) + 360) % 360,
    distance: Math.round(Math.hypot(handle.x, handle.y) * 100),
  }
}

function interpolate(
  first: Point2,
  second: Point2,
  amount: number,
  interpolation: Disc2dShapeDefinition['interpolation'],
): Point2 {
  if (interpolation === 'linear') {
    return { x: lerp(first.x, second.x, amount), y: lerp(first.y, second.y, amount) }
  }
  const startAngle = Math.atan2(first.y, first.x)
  let delta = Math.atan2(second.y, second.x) - startAngle
  if (delta > Math.PI) delta -= TAU
  if (delta < -Math.PI) delta += TAU
  const radius = lerp(Math.hypot(first.x, first.y), Math.hypot(second.x, second.y), amount)
  const angle = startAngle + delta * amount
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius }
}

/**
 * Point at `amount` (0..1) along the shape. Each edge gets an equal share, so
 * when the colour count is a multiple of the anchor count every anchor is sampled.
 */
export function sampleDisc2dShape(shape: Disc2dShape, handles: Point2[], amount: number): Point2 {
  const definition = getDisc2dShape(shape)
  const edges = definition.closed ? handles.length : handles.length - 1
  if (edges < 1) return handles[0] ?? { x: 0, y: 0 }
  const position = clamp(amount, 0, 1) * edges
  const index = Math.min(edges - 1, Math.floor(position))
  const next = (index + 1) % handles.length
  return interpolate(handles[index], handles[next], position - index, definition.interpolation)
}

/** Sample positions used for the palette: closed shapes wrap, open shapes include both ends. */
export function getDisc2dSamplePoints(
  shape: Disc2dShape,
  handles: Point2[],
  count: number,
): Point2[] {
  const { closed } = getDisc2dShape(shape)
  return Array.from({ length: count }, (_, index) => {
    const amount = closed ? index / count : count > 1 ? index / (count - 1) : 0
    return sampleDisc2dShape(shape, handles, amount)
  })
}

/** Polyline for drawing the shape; arcs are densified so they render as curves. */
export function getDisc2dOutline(
  shape: Disc2dShape,
  handles: Point2[],
): { points: Point2[]; closed: boolean } {
  const definition = getDisc2dShape(shape)
  if (definition.interpolation === 'linear') return { points: handles, closed: definition.closed }
  const steps = 48
  return {
    points: Array.from({ length: steps + 1 }, (_, index) =>
      sampleDisc2dShape(shape, handles, index / steps),
    ),
    closed: definition.closed,
  }
}
