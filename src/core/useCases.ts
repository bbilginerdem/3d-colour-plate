import { createDisc2dHandles } from './disc2d'
import { createDefaultPlate } from './plate'
import { createSamplerState } from './sampler'
import type { PlateState } from './types'

export interface PaletteUseCase {
  id: string
  name: string
  category: string
  description: string
  guidance: string
  plate: PlateState
}

export const paletteUseCases: PaletteUseCase[] = [
  {
    id: 'calm-saas',
    name: 'Calm SaaS dashboard',
    category: 'Product UI',
    description: 'A restrained blue-green system for analytics, billing, and settings screens.',
    guidance:
      'Start with a narrow lightness range and low chroma. Pull one disc anchor toward cyan to create a clear primary action.',
    plate: createDefaultPlate({
      name: 'Calm SaaS dashboard',
      hue: { min: 185, max: 265 },
      chroma: { min: 0.015, max: 0.16 },
      lightness: { min: 0.32, max: 0.88 },
    }),
  },
  {
    id: 'editorial-portfolio',
    name: 'Editorial portfolio',
    category: 'Personal brand',
    description: 'Warm paper tones with a vivid counterpoint for case studies and announcements.',
    guidance:
      'Use the triad triangle to separate primary and accent. Keep the background neutral and reserve the highest chroma for one focal element.',
    plate: createDefaultPlate({
      name: 'Editorial portfolio',
      shape2d: 'triad',
      handles2d: createDisc2dHandles('triad', Math.PI / 6),
      hue: { min: 15, max: 315 },
      chroma: { min: 0.02, max: 0.26 },
      lightness: { min: 0.28, max: 0.9 },
      background: 'light',
    }),
  },
  {
    id: 'commerce-launch',
    name: 'E-commerce launch',
    category: 'Conversion',
    description: 'A confident campaign palette with a strong CTA and quieter supporting colours.',
    guidance:
      'Use the tetrad square for even hue spacing, then reduce the chroma range until only the primary and accent feel loud.',
    plate: createDefaultPlate({
      name: 'E-commerce launch',
      hue: { min: 330, max: 150 },
      chroma: { min: 0.025, max: 0.3 },
      lightness: { min: 0.24, max: 0.82 },
    }),
  },
  {
    id: 'wellness-mobile',
    name: 'Wellness mobile',
    category: 'Mobile app',
    description: 'Soft organic colours for habit tracking, journaling, and calm utility screens.',
    guidance:
      'Raise the minimum lightness and lower maximum chroma. Use the 3D rose to discover related hues without making the interface feel harsh.',
    plate: createDefaultPlate({
      name: 'Wellness mobile',
      workspace: '3d',
      hue: { min: 75, max: 185 },
      chroma: { min: 0.01, max: 0.14 },
      lightness: { min: 0.48, max: 0.92 },
      sampler: createSamplerState('rose', {
        params: { k: 4, radius: 1.15 },
        sampling: { count: 5, distribution: 'arc-length', phase: 0 },
      }),
    }),
  },
]
