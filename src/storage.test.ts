import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDefaultPlate } from './core/plate'
import {
  decodeShareState,
  encodeLegacyState,
  encodeShareState,
  hasSharedPlate,
  loadInitialPlate,
  loadLibrary,
  loadStoredPlate,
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
  it('round-trips v5 state through deflate and a version prefix', async () => {
    const state = createDefaultPlate({ workspace: '3d' })
    const encoded = await encodeShareState(state)
    expect(encoded.startsWith('v5.')).toBe(true)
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
  it('loads old localStorage into PlateState v5 graph mode', async () => {
    const { values } = installBrowserStub()
    values.set('kromaweft.current.v1', JSON.stringify(legacyState))
    const state = await loadInitialPlate()
    expect(state.schemaVersion).toBe(5)
    expect(state.sampler.kind).toBe('ring')
    expect(state.sampler.field).toBe('graph')
    expect(state.name).toBe('Legacy local plate')
  })

  it('drops the removed symmetry field from local, share, and project data', async () => {
    const state = createDefaultPlate({ name: 'With symmetry' })
    const withSymmetry = { ...state, symmetry: false } as typeof state

    const { values } = installBrowserStub()
    values.set('kromaweft.current.v1', JSON.stringify(withSymmetry))
    expect(loadStoredPlate()).toEqual(state)
    vi.unstubAllGlobals()

    installBrowserStub(`?plate=${await encodeShareState(withSymmetry)}`)
    expect(await loadInitialPlate()).toEqual(state)

    expect(parseProjectFile(JSON.stringify(withSymmetry))).toEqual(state)
    expect(parseProjectFile(JSON.stringify(legacyState))).not.toHaveProperty('symmetry')
  })

  it('reads autosaved state synchronously when no share link is present', () => {
    const { values } = installBrowserStub()
    expect(hasSharedPlate()).toBe(false)
    values.set('kromaweft.current.v1', JSON.stringify(legacyState))
    const state = loadStoredPlate()
    expect(state.schemaVersion).toBe(5)
    expect(state.name).toBe('Legacy local plate')
  })

  it('falls back to the default plate when autosaved state is corrupt', () => {
    const { values } = installBrowserStub()
    values.set('kromaweft.current.v1', '{not json')
    expect(loadStoredPlate()).toEqual(createDefaultPlate())
  })

  it('detects share links that need asynchronous decoding', () => {
    installBrowserStub('?plate=v4.abc')
    expect(hasSharedPlate()).toBe(true)
  })

  it('loads a new deflated share URL into PlateState v5', async () => {
    const state = createDefaultPlate({ workspace: '3d', name: 'Shared v5' })
    const encoded = await encodeShareState(state)
    installBrowserStub(`?plate=${encoded}`)
    const loaded = await loadInitialPlate()
    expect(loaded.name).toBe('Shared v5')
    expect(loaded.schemaVersion).toBe(5)
    expect(loaded.sampler.field).toBe('volume')
  })

  it('loads legacy v4 share URLs as the four-anchor 2D square', async () => {
    const state = createDefaultPlate({ name: 'Shared v4' })
    const { shape2d: _shape2d, ...legacyV4 } = { ...state, schemaVersion: 4 }
    const encoded = (await encodeShareState(JSON.parse(JSON.stringify(legacyV4)))).replace(
      /^v5\./,
      'v4.',
    )
    installBrowserStub(`?plate=${encoded}`)
    const loaded = await loadInitialPlate()
    expect(loaded.name).toBe('Shared v4')
    expect(loaded.schemaVersion).toBe(5)
    expect(loaded.shape2d).toBe('square')
    expect(loaded.handles2d).toEqual(state.handles2d)
  })

  it('loads legacy v3 plane share URLs as volume mode', async () => {
    const state = createDefaultPlate({ workspace: '3d', name: 'Shared v3' })
    const legacyV3 = {
      ...state,
      schemaVersion: 3,
      sampler: { ...state.sampler, field: 'plane' },
    }
    const encoded = (await encodeShareState(JSON.parse(JSON.stringify(legacyV3)))).replace(
      /^v5\./,
      'v3.',
    )
    installBrowserStub(`?plate=${encoded}`)
    const loaded = await loadInitialPlate()
    expect(loaded.name).toBe('Shared v3')
    expect(loaded.schemaVersion).toBe(5)
    expect(loaded.sampler.field).toBe('volume')
  })

  it('loads legacy v2 share URLs and preserves graph mode', async () => {
    const state = createDefaultPlate({ workspace: '3d', name: 'Shared v2' })
    const legacyV2 = {
      ...state,
      schemaVersion: 2,
      sampler: { ...state.sampler, field: undefined },
    }
    const encoded = (await encodeShareState(JSON.parse(JSON.stringify(legacyV2)))).replace(
      /^v5\./,
      'v2.',
    )
    installBrowserStub(`?plate=${encoded}`)
    const loaded = await loadInitialPlate()
    expect(loaded.name).toBe('Shared v2')
    expect(loaded.schemaVersion).toBe(5)
    expect(loaded.sampler.field).toBe('graph')
    expect(JSON.stringify(legacyV2)).not.toContain('"field"')
  })

  it('migrates old project-file JSON', () => {
    const state = parseProjectFile(JSON.stringify(legacyState))
    expect(state?.schemaVersion).toBe(5)
    expect(state?.sampler.kind).toBe('ring')
    expect(state?.sampler.field).toBe('graph')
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
    expect(library[0].schemaVersion).toBe(5)
    expect(library[0].sampler.field).toBe('graph')
  })
})
