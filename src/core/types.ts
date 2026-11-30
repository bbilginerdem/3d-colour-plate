export type WorkspaceMode = '2d' | '3d'
export type MappingMode = 'lightness'
export type ColourCount = 3 | 5 | 7 | 9
export type BackgroundMode = 'dark' | 'light' | 'transparent'
export type ColourRole = 'Primary' | 'Secondary' | 'Accent' | 'Background' | 'Text' | 'Extra'
export type Vec3 = [number, number, number]

export type SamplerKind =
  | 'line'
  | 'arc'
  | 'ring'
  | 'polygon'
  | 'star'
  | 'helix'
  | 'lissajous'
  | 'rose'
  | 'custom'

export type Disc2dShape =
  | 'complement'
  | 'analogous'
  | 'triad'
  | 'split'
  | 'square'
  | 'rectangle'
  | 'pentagon'
  | 'hexagon'
  | 'star'

export type SamplerSpace = 'oklab' | 'oklch'
export type SamplerField = 'graph' | 'volume'
export type SamplingDistribution = 'arc-length' | 'uniform-t'
export type GamutPolicy = 'css' | 'clip'
export type OklchTuple = [number, number, number]

export interface Point2 {
  x: number
  y: number
}

export interface NumericRange {
  min: number
  max: number
}

export interface SamplerTransform {
  position: Vec3
  rotation: Vec3
  scale: number
}

export interface SamplerState {
  kind: SamplerKind
  field: SamplerField
  space: SamplerSpace
  params: Record<string, number>
  transform: SamplerTransform
  formula?: { x: string; y: string; z: string }
  sampling: {
    count: ColourCount
    distribution: SamplingDistribution
    phase: number
  }
  gamutPolicy: GamutPolicy
}

export interface PlateState {
  schemaVersion: 5
  name: string
  workspace: WorkspaceMode
  mapping: MappingMode
  colorCount: ColourCount
  hue: NumericRange
  chroma: NumericRange
  lightness: NumericRange
  symmetry: boolean
  shape2d: Disc2dShape
  handles2d: Point2[]
  sampler: SamplerState
  background: BackgroundMode
  showLegend: boolean
  roles: ColourRole[]
}

export interface PlateColor {
  id: string
  hex: string
  oklch: OklchTuple
  rawOklch: OklchTuple
  mappedOklch: OklchTuple
  corrected: boolean
  correction: OklchTuple
  role: ColourRole
}

export interface GamutSlicePlane {
  id: 'xy' | 'xz' | 'yz'
  center: Vec3
  positions: Vec3[]
  colors: [number, number, number][]
  inGamut: boolean[]
  indices: number[]
}

export interface CorrectionVector {
  id: string
  from: Vec3
  to: Vec3
}
