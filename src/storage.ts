import { migratePlateState } from './core/migrate'
import { createDefaultPlate } from './core/plate'
import type { PlateState } from './core/types'

const CURRENT_KEY = 'kromaweft.current.v1'
const LIBRARY_KEY = 'kromaweft.library.v1'
const TOUR_KEY = 'kromaweft.tour.v1'
const SHARE_PREFIX = 'v5.'
const SHARE_PREFIXES = ['v5.', 'v4.', 'v3.', 'v2.']

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

function base64UrlToBytes(value: string) {
  const normalized = value.replaceAll('-', '+').replaceAll('_', '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  const binary = atob(padded)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

function encodeLegacyState(state: PlateState) {
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(state)))
}

function decodeLegacyState(value: string) {
  return JSON.parse(new TextDecoder().decode(base64UrlToBytes(value))) as unknown
}

export async function encodeShareState(state: PlateState) {
  const json = JSON.stringify(state)
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate'))
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer())
  return `${SHARE_PREFIX}${bytesToBase64Url(compressed)}`
}

export async function decodeShareState(value: string): Promise<unknown> {
  const prefix = SHARE_PREFIXES.find((candidate) => value.startsWith(candidate))
  if (!prefix) return decodeLegacyState(value)
  const compressed = base64UrlToBytes(value.slice(prefix.length))
  const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate'))
  return JSON.parse(await new Response(stream).text()) as unknown
}

export function parseProjectFile(text: string): PlateState | null {
  try {
    return migratePlateState(JSON.parse(text))
  } catch {
    return null
  }
}

function sharedPlateParam() {
  return new URLSearchParams(window.location.search).get('plate')
}

/** True when the URL carries a share link that must be decoded asynchronously. */
export function hasSharedPlate() {
  return Boolean(sharedPlateParam())
}

export async function loadInitialPlate(): Promise<PlateState> {
  const shared = sharedPlateParam()
  if (shared) {
    try {
      const parsed = migratePlateState(await decodeShareState(shared))
      if (parsed) return parsed
    } catch {
      // Malformed share links fall through to local state.
    }
    window.history.replaceState({}, '', window.location.pathname)
  }

  return loadStoredPlate()
}

/** Synchronously reads the autosaved plate so the first render needs no loading state. */
export function loadStoredPlate(): PlateState {
  try {
    const stored = window.localStorage.getItem(CURRENT_KEY)
    if (stored) {
      const parsed = migratePlateState(JSON.parse(stored))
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

export async function createShareUrl(state: PlateState) {
  const url = new URL(window.location.href)
  url.search = ''
  url.hash = ''
  url.searchParams.set('plate', await encodeShareState(state))
  return url.toString()
}

export function loadLibrary(): PlateState[] {
  try {
    const stored = window.localStorage.getItem(LIBRARY_KEY)
    if (!stored) return []
    const parsed = JSON.parse(stored) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.map(migratePlateState).filter((plate): plate is PlateState => plate !== null)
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

export { encodeLegacyState }

/** True once the guided tour has been finished or skipped on this device. */
export function hasSeenTour() {
  try {
    return window.localStorage.getItem(TOUR_KEY) === 'done'
  } catch {
    // Without storage the answer cannot be remembered, so do not ask on every visit.
    return true
  }
}

export function markTourSeen() {
  try {
    window.localStorage.setItem(TOUR_KEY, 'done')
  } catch {
    // Storage is unavailable; the tour stays reachable from the Guide button.
  }
}
