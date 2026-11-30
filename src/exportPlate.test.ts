import { describe, expect, it } from 'vitest'
import { createDisc2dHandles, disc2dShapes } from './core/disc2d'
import { createDefaultPlate, generatePalette } from './core/plate'
import { samplerPresets } from './core/presets'
import { buildPlateSvg } from './exportPlate'

describe('parametric plate export', () => {
  it('exports every sampler preset as a path with indexed markers', () => {
    samplerPresets.forEach((preset) => {
      const plate = createDefaultPlate({
        name: preset.name,
        workspace: '3d',
        colorCount: preset.sampler.sampling.count,
        sampler: preset.sampler,
      })
      const colors = generatePalette(plate)
      const svg = buildPlateSvg(plate, colors)
      expect(svg).toContain(`3D ${preset.kind.toUpperCase()} SAMPLER`)
      expect(svg).toContain('<path d="M')
      expect(svg.match(/<circle /g)).toHaveLength(preset.sampler.sampling.count)
    })
  })
})

describe('2D plate export', () => {
  it('exports every 2D shape outline with one marker per anchor', () => {
    disc2dShapes.forEach(({ shape, name }) => {
      const plate = createDefaultPlate({ shape2d: shape, handles2d: createDisc2dHandles(shape) })
      const svg = buildPlateSvg(plate, generatePalette(plate))
      expect(svg).toContain(`2D ${name.toUpperCase()}`)
      expect(svg).toContain('<path d="M')
      expect(svg.match(/<circle [^>]*r="10"/g)).toHaveLength(plate.handles2d.length)
    })
  })
})
