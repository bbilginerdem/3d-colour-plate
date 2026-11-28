export type WorkspaceMode = '2d' | '3d'
export type ShapeId = 'disc' | 'symmetric-ellipse'
export type MappingMode = 'lightness'
export type ColourCount = 3 | 5 | 7 | 9
export type BackgroundMode = 'dark' | 'light' | 'transparent'
export type ColourRole = 'Primary' | 'Secondary' | 'Accent' | 'Background' | 'Text' | 'Extra'

export interface Point2 {
  x: number
  y: number
}

export interface Point3 extends Point2 {
  z: number
}

export interface NumericRange {
  min: number
  max: number
}

export interface PlateState {
  version: 1
  name: string
  workspace: WorkspaceMode
  shape: ShapeId
  mapping: MappingMode
  colorCount: ColourCount
  hue: NumericRange
  chroma: NumericRange
  lightness: NumericRange
  symmetry: boolean
  handles2d: Point2[]
  handles3d: Point3[]
  background: BackgroundMode
  showLegend: boolean
  roles: ColourRole[]
}

export interface PlateColor {
  hex: string
  oklch: [number, number, number]
  role: ColourRole
}
