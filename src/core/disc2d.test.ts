import { describe, expect, it } from 'vitest'
import {
  convertDisc2dShape,
  createDisc2dHandles,
  DISC_MAX_RADIUS,
  DISC_MIN_KEYBOARD_RADIUS,
  describeDisc2dAnchor,
  disc2dAnchorCount,
  disc2dShapes,
  getDisc2dOutline,
  getDisc2dSamplePoints,
  nudgeDisc2dHandles,
  transformDisc2dHandles,
} from './disc2d'
import { createDefaultPlate, generatePalette, sampleDiscOklch } from './plate'

const radius = (point: { x: number; y: number }) => Math.hypot(point.x, point.y)

describe('2D disc shapes', () => {
  it('keeps the original four-anchor square as the default', () => {
    expect(createDisc2dHandles('square')).toEqual([
      { x: 0.74, y: 0 },
      { x: 0, y: 0.74 },
      { x: -0.74, y: 0 },
      { x: 0, y: -0.74 },
    ])
  })

  it('builds every shape with its anchor count inside the disc', () => {
    disc2dShapes.forEach(({ shape, angles }) => {
      const handles = createDisc2dHandles(shape, 1.1, 1.4)
      expect(handles).toHaveLength(disc2dAnchorCount(shape))
      expect(handles).toHaveLength(angles.length)
      handles.forEach((handle) => {
        expect(radius(handle)).toBeLessThanOrEqual(DISC_MAX_RADIUS + 1e-9)
      })
    })
  })

  it('samples closed polygons through every anchor when counts align', () => {
    const handles = createDisc2dHandles('triad')
    const samples = getDisc2dSamplePoints('triad', handles, 3)
    samples.forEach((sample, index) => {
      expect(sample.x).toBeCloseTo(handles[index].x)
      expect(sample.y).toBeCloseTo(handles[index].y)
    })
  })

  it('samples open shapes from end to end', () => {
    const handles = createDisc2dHandles('complement')
    const samples = getDisc2dSamplePoints('complement', handles, 5)
    expect(samples[0]).toEqual(handles[0])
    expect(samples[4].x).toBeCloseTo(handles[1].x)
    expect(samples[2].x).toBeCloseTo(0)
    expect(samples[2].y).toBeCloseTo(0)
  })

  it('keeps analogous arcs concentric with the disc', () => {
    const handles = createDisc2dHandles('analogous', 0, 0.7)
    getDisc2dSamplePoints('analogous', handles, 9).forEach((sample) => {
      expect(radius(sample)).toBeCloseTo(0.7)
    })
    getDisc2dOutline('analogous', handles).points.forEach((point) => {
      expect(radius(point)).toBeCloseTo(0.7)
    })
  })

  it('converts shapes while keeping the first anchor orientation and size', () => {
    const square = createDisc2dHandles('square', 0.6, 0.5)
    const triad = convertDisc2dShape(square, 'triad')
    expect(triad).toHaveLength(3)
    expect(Math.atan2(triad[0].y, triad[0].x)).toBeCloseTo(0.6)
    expect(radius(triad[0])).toBeCloseTo(0.5)
  })

  it('transforms anchors rigidly and fits them inside the disc', () => {
    const star = createDisc2dHandles('star')
    const rotated = transformDisc2dHandles(star, Math.PI / 3, 1)
    rotated.forEach((handle, index) => {
      expect(radius(handle)).toBeCloseTo(radius(star[index]))
    })
    const enlarged = transformDisc2dHandles(star, 0, 3)
    expect(Math.max(...enlarged.map(radius))).toBeCloseTo(DISC_MAX_RADIUS)
    expect(radius(enlarged[1]) / radius(enlarged[0])).toBeCloseTo(0.42)
  })

  it('rotates and resizes rigidly with keyboard steps', () => {
    const square = createDisc2dHandles('square', 0, 0.6)
    const rotated = nudgeDisc2dHandles(square, 90, 1)
    expect(rotated[0].x).toBeCloseTo(0)
    expect(rotated[0].y).toBeCloseTo(0.6)
    expect(describeDisc2dAnchor(rotated[0])).toEqual({ angle: 90, distance: 60 })
    expect(describeDisc2dAnchor(nudgeDisc2dHandles(square, -5, 1)[0]).angle).toBe(355)

    const grown = nudgeDisc2dHandles(square, 0, 1.1)
    expect(radius(grown[0])).toBeCloseTo(0.66)
    expect(Math.max(...nudgeDisc2dHandles(square, 0, 10).map(radius))).toBeCloseTo(DISC_MAX_RADIUS)
  })

  it('stops keyboard shrinking at a visible minimum size', () => {
    let star = createDisc2dHandles('star')
    for (let step = 0; step < 100; step += 1) star = nudgeDisc2dHandles(star, 0, 1 / 1.1)
    expect(Math.max(...star.map(radius))).toBeCloseTo(DISC_MIN_KEYBOARD_RADIUS)
    expect(radius(star[1]) / radius(star[0])).toBeCloseTo(0.42)
  })

  it('generates palettes from the same points the editor draws', () => {
    disc2dShapes.forEach(({ shape }) => {
      const state = createDefaultPlate({
        shape2d: shape,
        handles2d: createDisc2dHandles(shape),
        colorCount: 7,
      })
      const points = getDisc2dSamplePoints(shape, state.handles2d, 7)
      expect(generatePalette(state).map((color) => color.rawOklch)).toEqual(
        points.map((point) => sampleDiscOklch(state, point)),
      )
    })
  })
})
