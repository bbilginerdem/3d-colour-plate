import { describe, expect, it } from 'vitest'
import { createDefaultPlate, generatePalette, sampleDiscOklch } from './plate'

describe('2D disc sampling', () => {
  it('maps angle to hue and radius to lightness and chroma', () => {
    const state = createDefaultPlate()

    expect(sampleDiscOklch(state, { x: 0, y: 0 })).toEqual([0.98, 0, 180])
    expect(sampleDiscOklch(state, { x: 0.86, y: 0 })).toEqual([0.57, 0.28, 180])
    expect(sampleDiscOklch(state, { x: 0, y: 0.86 })[2]).toBe(270)
    expect(sampleDiscOklch(state, { x: -0.86, y: 0 })[2]).toBe(0)
    expect(sampleDiscOklch(state, { x: 2, y: 0 })).toEqual([0.57, 0.28, 180])
  })

  it('uses the same field samples for the generated palette', () => {
    const handles = [
      { x: 0.86, y: 0 },
      { x: 0, y: 0.86 },
      { x: -0.86, y: 0 },
      { x: 0, y: -0.86 },
      { x: 0.43, y: 0.43 },
    ]
    const state = createDefaultPlate({ shape2d: 'pentagon', handles2d: handles })
    const palette = generatePalette(state)

    expect(palette.map((color) => color.rawOklch)).toEqual(
      handles.map((handle) => sampleDiscOklch(state, handle)),
    )
  })
})
