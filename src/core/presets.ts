import { createSamplerState } from './sampler'
import type { SamplerKind, SamplerState } from './types'

export interface SamplerPreset {
  id: string
  name: string
  kind: SamplerKind
  description: string
  sampler: SamplerState
}

export const samplerPresets: SamplerPreset[] = [
  {
    id: 'complement-line',
    name: 'Complement Line',
    kind: 'line',
    description: 'A straight path through opposing colour territories.',
    sampler: createSamplerState('line', {
      params: { length: 2.2 },
      transform: { position: [0, 0, 0.1], rotation: [0, 0, 25], scale: 1 },
    }),
  },
  {
    id: 'analogous-arc',
    name: 'Analogous Arc',
    kind: 'arc',
    description: 'A curved sweep for neighbouring hues and smooth tonal shifts.',
    sampler: createSamplerState('arc', {
      params: { radius: 1.2, sweep: Math.PI * 0.9 },
      transform: { position: [0, 0, 0.2], rotation: [0, 0, -20], scale: 1 },
    }),
  },
  {
    id: 'triad-triangle',
    name: 'Triad Triangle',
    kind: 'polygon',
    description: 'Three anchor regions for balanced triad-inspired palettes.',
    sampler: createSamplerState('polygon', {
      params: { radius: 1.25, sides: 3 },
      transform: { position: [0, 0, 0], rotation: [0, 0, 90], scale: 1 },
    }),
  },
  {
    id: 'tetrad-ring',
    name: 'Tetrad Ring',
    kind: 'ring',
    description: 'A continuous loop for evenly spaced four-colour relationships.',
    sampler: createSamplerState('ring', {
      params: { radius: 1.15 },
      sampling: { count: 5, distribution: 'arc-length', phase: 0 },
    }),
  },
  {
    id: 'polygon',
    name: 'Polygon',
    kind: 'polygon',
    description: 'A configurable closed path for structured multi-hue studies.',
    sampler: createSamplerState('polygon', {
      params: { radius: 1.2, sides: 6 },
      transform: { position: [0, 0, -0.1], rotation: [15, 0, 30], scale: 1 },
    }),
  },
  {
    id: 'star',
    name: 'Star',
    kind: 'star',
    description: 'Alternating radii create energetic accent and neutral colour pairs.',
    sampler: createSamplerState('star', {
      params: { rOuter: 1.35, rInner: 0.52, points: 5 },
      transform: { position: [0, 0, 0.15], rotation: [0, 0, 18], scale: 1 },
    }),
  },
  {
    id: 'tint-helix',
    name: 'Tint Helix',
    kind: 'helix',
    description: 'A rising spiral for controlled hue and lightness progressions.',
    sampler: createSamplerState('helix', {
      params: { radius: 0.82, turns: 2.25, height: 2 },
      transform: { position: [0, 0, 0], rotation: [0, 0, 15], scale: 1 },
    }),
  },
  {
    id: 'lissajous',
    name: 'Lissajous',
    kind: 'lissajous',
    description: 'Interwoven loops for complex but repeatable colour rhythms.',
    sampler: createSamplerState('lissajous', {
      params: { a: 3, b: 2, phase: Math.PI / 2 },
      transform: { position: [0, 0, 0.1], rotation: [0, 0, 0], scale: 1 },
    }),
  },
  {
    id: 'rose',
    name: 'Rose',
    kind: 'rose',
    description: 'Radial petals for symmetrical spectral colour studies.',
    sampler: createSamplerState('rose', {
      params: { k: 5, radius: 1.3 },
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 },
    }),
  },
]
