import { colourCounts, createDefaultPlate } from './plate'
import type {
  ColourCount,
  ColourRole,
  NumericRange,
  PlateState,
  Point2,
  Point3,
} from './types'

const CURRENT_KEY = 'kromaweft.current.v1'
const LIBRARY_KEY = 'kromaweft.library.v1'

function encodeState(state: PlateState) {
  const bytes = new TextEncoder().encode(JSON.stringify(state))
  let binary = ''
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte)
  })
  return btoa(binary)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}

function decodeState(value: string) {
  const normalized = value.replaceAll('-', '+').replaceAll('_', '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0))
  return JSON.parse(new TextDecoder().decode(bytes)) as unknown
}

export function parsePlateState(value: unknown): PlateState | null {
  if (!value || typeof value !== 'object') return null
  const candidate = value as Partial<PlateState>
  const isNumber = (input: unknown): input is number =>
    typeof input === 'number' && Number.isFinite(input)
  const isRange = (input: unknown): input is NumericRange => {
    if (!input || typeof input !== 'object') return false
    const range = input as NumericRange
    return isNumber(range.min) && isNumber(range.max)
  }
  const isPoint2 = (input: unknown): input is Point2 => {
    if (!input || typeof input !== 'object') return false
    const point = input as Point2
    return isNumber(point.x) && isNumber(point.y)
  }
  const isPoint3 = (input: unknown): input is Point3 => {
    if (!input || typeof input !== 'object') return false
    const point = input as Point3
    return isPoint2(point) && isNumber(point.z)
  }

  if (
    candidate.version !== 1 ||
    !Array.isArray(candidate.handles2d) ||
    candidate.handles2d.length !== 4 ||
    !candidate.handles2d.every(isPoint2) ||
    !Array.isArray(candidate.handles3d) ||
    candidate.handles3d.length !== 4 ||
    !candidate.handles3d.every(isPoint3) ||
    !isRange(candidate.hue) ||
    !isRange(candidate.chroma) ||
    !isRange(candidate.lightness)
  ) {
    return null
  }

  const fallback = createDefaultPlate()
  const workspace = candidate.workspace === '3d' ? '3d' : '2d'
  const colorCount = colourCounts.includes(candidate.colorCount as ColourCount)
    ? (candidate.colorCount as ColourCount)
    : fallback.colorCount
  const validRoles = new Set<ColourRole>([
    'Primary',
    'Secondary',
    'Accent',
    'Background',
    'Text',
    'Extra',
  ])
  const roles =
    Array.isArray(candidate.roles) &&
    candidate.roles.length === colorCount &&
    candidate.roles.every((role) => validRoles.has(role))
      ? candidate.roles
      : []
  const range = (input: NumericRange, min: number, max: number) => ({
    min: Math.min(Math.max(input.min, min), max),
    max: Math.min(Math.max(input.max, min), max),
  })
  const hue = range(candidate.hue, 0, 360)
  const chroma = range(candidate.chroma, 0, 0.35)
  const lightness = range(candidate.lightness, 0.08, 0.98)

  return createDefaultPlate({
    version: 1,
    name:
      typeof candidate.name === 'string'
        ? candidate.name.slice(0, 80)
        : fallback.name,
    workspace,
    shape: workspace === '2d' ? 'disc' : 'symmetric-ellipse',
    mapping: 'lightness',
    colorCount,
    hue: {
      min: Math.min(hue.min, hue.max),
      max: Math.max(hue.min, hue.max),
    },
    chroma: {
      min: Math.min(chroma.min, chroma.max),
      max: Math.max(chroma.min, chroma.max),
    },
    lightness: {
      min: Math.min(lightness.min, lightness.max),
      max: Math.max(lightness.min, lightness.max),
    },
    symmetry:
      typeof candidate.symmetry === 'boolean'
        ? candidate.symmetry
        : fallback.symmetry,
    handles2d: candidate.handles2d.map((point) => ({
      x: Math.max(-1, Math.min(1, point.x)),
      y: Math.max(-1, Math.min(1, point.y)),
    })),
    handles3d: candidate.handles3d.map((point) => ({
      x: Math.max(-1, Math.min(1, point.x)),
      y: Math.max(-1, Math.min(1, point.y)),
      z: Math.max(-1, Math.min(1, point.z)),
    })),
    background:
      candidate.background === 'light' || candidate.background === 'transparent'
        ? candidate.background
        : 'dark',
    showLegend:
      typeof candidate.showLegend === 'boolean'
        ? candidate.showLegend
        : fallback.showLegend,
    roles,
  })
}

export function loadInitialPlate(): PlateState {
  const shared = new URLSearchParams(window.location.search).get('plate')
  if (shared) {
    try {
      const parsed = parsePlateState(decodeState(shared))
      if (parsed) return parsed
    } catch {
      // Malformed share links fall through to local state.
    }
    window.history.replaceState({}, '', window.location.pathname)
  }

  try {
    const stored = window.localStorage.getItem(CURRENT_KEY)
    if (stored) {
      const parsed = parsePlateState(JSON.parse(stored))
      if (parsed) return parsed
    }
  } catch {
    return createDefaultPlate()
  }

  return createDefaultPlate()
}

export function persistCurrentPlate(state: PlateState) {
  try {
    window.localStorage.setItem(CURRENT_KEY, JSON.stringify(state))
  } catch {
    return
  }
}

export function createShareUrl(state: PlateState) {
  const url = new URL(window.location.href)
  url.search = ''
  url.hash = ''
  url.searchParams.set('plate', encodeState(state))
  return url.toString()
}

export function loadLibrary(): PlateState[] {
  try {
    const stored = window.localStorage.getItem(LIBRARY_KEY)
    if (!stored) return []
    const parsed = JSON.parse(stored) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .map(parsePlateState)
      .filter((plate): plate is PlateState => plate !== null)
  } catch {
    return []
  }
}

export function saveToLibrary(state: PlateState) {
  const library = loadLibrary()
  const existing = library.findIndex(
    (plate) => plate.name === state.name && plate.workspace === state.workspace,
  )
  const next =
    existing >= 0
      ? library.map((plate, index) => (index === existing ? state : plate))
      : [state, ...library]
  window.localStorage.setItem(LIBRARY_KEY, JSON.stringify(next.slice(0, 50)))
  return next
}

export function removeFromLibrary(name: string, workspace: PlateState['workspace']) {
  const next = loadLibrary().filter(
    (plate) => !(plate.name === name && plate.workspace === workspace),
  )
  window.localStorage.setItem(LIBRARY_KEY, JSON.stringify(next))
  return next
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
