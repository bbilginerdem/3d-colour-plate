import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDefaultPlate } from './core/plate'
import {
  decodeShareState,
  encodeLegacyState,
  encodeShareState,
  loadInitialPlate,
  loadLibrary,
  parseProjectFile,
} from './storage'

const legacyState = {
  version: 1,
  name: 'Legacy local plate',
  workspace: '3d',
  shape: 'symmetric-ellipse',
  mapping: 'lightness',
  colorCount: 5,
  hue: { min: 0, max: 360 },
  chroma: { min: 0, max: 0.28 },
  lightness: { min: 0.32, max: 0.82 },
  symmetry: true,
  handles2d: [
    { x: 0.74, y: 0 },
    { x: 0, y: 0.74 },
    { x: -0.74, y: 0 },
    { x: 0, y: -0.74 },
  ],
  handles3d: [
    { x: 0.8, y: 0, z: 0.2 },
    { x: 0, y: 0.6, z: -0.2 },
    { x: -0.8, y: 0, z: 0.2 },
    { x: 0, y: -0.6, z: -0.2 },
  ],
  background: 'dark',
  showLegend: true,
  roles: [],
}

function installBrowserStub(search = '') {
  const values = new Map<string, string>()
  const localStorage = {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => values.set(key, value)),
  }
  vi.stubGlobal('localStorage', localStorage)
  vi.stubGlobal('window', {
    location: {
      href: `http://localhost:5173/${search}`,
      search,
      pathname: '/',
    },
    history: { replaceState: vi.fn() },
    localStorage,
  })
  return { values, localStorage }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('share encoding', () => {
  it('round-trips v2 state through deflate and a version prefix', async () => {
    const state = createDefaultPlate({ workspace: '3d' })
    const encoded = await encodeShareState(state)
    expect(encoded.startsWith('v2.')).toBe(true)
    expect(await decodeShareState(encoded)).toEqual(state)
  })

  it('preserves OKLCH mode through share encoding', async () => {
    const state = createDefaultPlate({ workspace: '3d' })
    state.sampler.space = 'oklch'
    const encoded = await encodeShareState(state)
    expect(await decodeShareState(encoded)).toEqual(state)
  })

  it('loads legacy uncompressed base64url share links', async () => {
    const state = createDefaultPlate()
    const decoded = await decodeShareState(encodeLegacyState(state))
    expect(decoded).toEqual(state)
  })
})

describe('legacy persistence and project files', () => {
  it('loads old localStorage into PlateState v2', async () => {
    const { values } = installBrowserStub()
    values.set('kromaweft.current.v1', JSON.stringify(legacyState))
    const state = await loadInitialPlate()
    expect(state.schemaVersion).toBe(2)
    expect(state.sampler.kind).toBe('ring')
    expect(state.name).toBe('Legacy local plate')
  })

  it('loads a new deflated share URL into PlateState v2', async () => {
    const state = createDefaultPlate({ workspace: '3d', name: 'Shared v2' })
    const encoded = await encodeShareState(state)
    installBrowserStub(`?plate=${encoded}`)
    const loaded = await loadInitialPlate()
    expect(loaded.name).toBe('Shared v2')
    expect(loaded.schemaVersion).toBe(2)
  })

  it('migrates old project-file JSON', () => {
    const state = parseProjectFile(JSON.stringify(legacyState))
    expect(state?.schemaVersion).toBe(2)
    expect(state?.sampler.kind).toBe('ring')
    expect(parseProjectFile('{bad json')).toBeNull()
  })

  it('rejects project files containing hostile custom formulas', () => {
    const state = {
      ...legacyState,
      schemaVersion: 2,
      sampler: {
        kind: 'custom',
        space: 'oklab',
        params: {},
        transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 },
        formula: { x: 'globalThis.pwned = true', y: '0', z: '0' },
        sampling: { count: 5, distribution: 'arc-length', phase: 0 },
        gamutPolicy: 'css',
      },
    }
    expect(parseProjectFile(JSON.stringify(state))).toBeNull()
  })

  it('migrates every old library entry', () => {
    const { values } = installBrowserStub()
    values.set('kromaweft.library.v1', JSON.stringify([legacyState, { version: 99 }]))
    const library = loadLibrary()
    expect(library).toHaveLength(1)
    expect(library[0].schemaVersion).toBe(2)
  })
})
