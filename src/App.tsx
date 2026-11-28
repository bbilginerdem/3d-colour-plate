import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import {
  Box,
  Circle,
  Download,
  FileDown,
  FolderOpen,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Save,
  Share2,
  Shuffle,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react'
import { AppPreview } from './components/AppPreview'
import { DiscEditor } from './components/DiscEditor'
import { PalettePanel } from './components/PalettePanel'
import { PresetGallery } from './components/PresetGallery'
import { pngBlob, svgBlob } from './exportPlate'
import {
  colourCounts,
  createDefaultPlate,
  generatePalette,
  randomizePlate,
  withWorkspace,
} from './plate'
import {
  createShareUrl,
  downloadBlob,
  loadInitialPlate,
  loadLibrary,
  parsePlateState,
  persistCurrentPlate,
  removeFromLibrary,
  saveToLibrary,
} from './storage'
import type {
  ColourCount,
  ColourRole,
  NumericRange,
  PlateState,
  WorkspaceMode,
} from './types'
import { usePlateHistory } from './usePlateHistory'

const EllipseEditor = lazy(() =>
  import('./components/EllipseEditor').then((module) => ({
    default: module.EllipseEditor,
  })),
)

interface RangeControlProps {
  label: string
  value: NumericRange
  min: number
  max: number
  step: number
  suffix?: string
  onChange: (value: NumericRange) => void
}

function RangeControl({
  label,
  value,
  min,
  max,
  step,
  suffix = '',
  onChange,
}: RangeControlProps) {
  return (
    <div className="range-control">
      <div className="control-label">
        <span>{label}</span>
        <output>
          {value.min.toFixed(step < 0.1 ? 2 : 0)}
          {suffix} – {value.max.toFixed(step < 0.1 ? 2 : 0)}
          {suffix}
        </output>
      </div>
      <div className="dual-range">
        <input
          aria-label={`${label} minimum`}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value.min}
          onChange={(event) =>
            onChange({
              min: Math.min(Number(event.target.value), value.max - step),
              max: value.max,
            })
          }
        />
        <input
          aria-label={`${label} maximum`}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value.max}
          onChange={(event) =>
            onChange({
              min: value.min,
              max: Math.max(Number(event.target.value), value.min + step),
            })
          }
        />
      </div>
    </div>
  )
}

function slugify(value: string) {
  return (
    value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'kromaweft-plate'
  )
}

export default function App() {
  const initial = useMemo(loadInitialPlate, [])
  const { state, update, load, undo, redo, canUndo, canRedo } =
    usePlateHistory(initial)
  const palette = useMemo(() => generatePalette(state), [state])
  const [playing, setPlaying] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportSize, setExportSize] = useState(2400)
  const [toast, setToast] = useState('')
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [library, setLibrary] = useState<PlateState[]>([])
  const importRef = useRef<HTMLInputElement>(null)
  const toastTimer = useRef<number | undefined>(undefined)

  const notify = (message: string) => {
    setToast(message)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 2600)
  }

  useEffect(() => {
    persistCurrentPlate(state)
  }, [state])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (
        target?.matches('input, textarea, select, [contenteditable="true"]')
      ) {
        return
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [redo, undo])

  useEffect(
    () => () => {
      window.clearTimeout(toastTimer.current)
    },
    [],
  )

  const patch = (changes: Partial<PlateState>) => {
    update((current) => ({ ...current, ...changes }))
  }

  const changeWorkspace = (workspace: WorkspaceMode) => {
    setPlaying(false)
    update((current) => withWorkspace(current, workspace))
  }

  const changeRoles = (index: number, role: ColourRole) => {
    update((current) => {
      const roles = generatePalette(current).map((color) => color.role)
      roles[index] = role
      return { ...current, roles }
    })
  }

  const openLibrary = () => {
    setLibrary(loadLibrary())
    setLibraryOpen(true)
  }

  const saveCurrent = () => {
    try {
      setLibrary(saveToLibrary(state))
      notify('Saved to My Plates on this device.')
    } catch {
      notify('Local storage is full or unavailable.')
    }
  }

  const shareCurrent = async () => {
    try {
      await navigator.clipboard.writeText(createShareUrl(state))
      notify('Share link copied. The plate is encoded in the URL.')
    } catch {
      notify('Clipboard access was blocked by the browser.')
    }
  }

  const exportProject = () => {
    downloadBlob(
      new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }),
      `${slugify(state.name)}.kromaweft`,
    )
    notify('Project file exported.')
  }

  const importProject = async (file: File) => {
    try {
      const parsed = parsePlateState(JSON.parse(await file.text()))
      if (!parsed) throw new Error('Invalid project')
      load(parsed)
      notify('Project imported.')
    } catch {
      notify('That file is not a valid Kromaweft project.')
    }
  }

  const exportSvg = () => {
    downloadBlob(svgBlob(state, palette), `${slugify(state.name)}.svg`)
    notify('Editable SVG exported.')
  }

  const exportPng = async () => {
    if (exportSize > 2400) {
      notify('4K and 8K exports will be part of Pro.')
      return
    }
    setExporting(true)
    try {
      const blob = await pngBlob(state, palette, exportSize)
      downloadBlob(blob, `${slugify(state.name)}-${exportSize}.png`)
      notify(`${exportSize} × ${exportSize} PNG exported.`)
    } catch {
      notify('PNG export failed. Please try again.')
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-block">
          <img src="/icon.svg" alt="" className="brand-icon" />
          <div>
            <div className="brand-name">Kromaweft</div>
            <div className="brand-subtitle">Colour Plate Studio</div>
          </div>
        </div>
        <div className="document-name">
          <input
            aria-label="Plate name"
            value={state.name}
            onChange={(event) => patch({ name: event.target.value })}
          />
          <span className="saved-state">Saved locally</span>
        </div>
        <div className="header-actions">
          <button type="button" className="button ghost icon-only" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)">
            <Undo2 size={15} />
          </button>
          <button type="button" className="button ghost icon-only" onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)">
            <Redo2 size={15} />
          </button>
          <button type="button" className="button ghost" onClick={openLibrary}>
            <FolderOpen size={14} />
            My Plates
          </button>
          <button type="button" className="button ghost" onClick={exportProject}>
            <FileDown size={14} />
            Project
          </button>
          <button type="button" className="button primary" onClick={shareCurrent}>
            <Share2 size={14} />
            Share plate
          </button>
        </div>
      </header>

      <main className="workspace-grid">
        <aside className="panel controls-panel">
          <div className="panel-heading">
            <span className="eyebrow">Shape the field</span>
            <h1>Colour controls</h1>
          </div>

          <div className="control-group">
            <div className="control-label">
              <span>Workspace</span>
              <output>{state.workspace === '2d' ? 'Precision' : 'Exploration'}</output>
            </div>
            <div className="segmented workspace-tabs">
              {(['2d', '3d'] as WorkspaceMode[]).map((workspace) => (
                <button
                  type="button"
                  key={workspace}
                  className={state.workspace === workspace ? 'active' : ''}
                  onClick={() => changeWorkspace(workspace)}
                >
                  {workspace === '2d' ? (
                    <>
                      <Circle size={13} />
                      2D disc
                    </>
                  ) : (
                    <>
                      <Box size={13} />
                      3D ellipse
                    </>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="control-group">
            <div className="control-label">
              <span>Colours per plate</span>
              <output>{state.colorCount}</output>
            </div>
            <div className="segmented count-tabs">
              {colourCounts.map((count) => (
                <button
                  type="button"
                  key={count}
                  className={state.colorCount === count ? 'active' : ''}
                  onClick={() => patch({ colorCount: count as ColourCount, roles: [] })}
                >
                  {count}
                </button>
              ))}
            </div>
          </div>

          <div className="control-group range-group">
            <RangeControl
              label="Hue"
              value={state.hue}
              min={0}
              max={360}
              step={1}
              suffix="°"
              onChange={(hue) => patch({ hue })}
            />
            <RangeControl
              label="Chroma"
              value={state.chroma}
              min={0}
              max={0.35}
              step={0.005}
              onChange={(chroma) => patch({ chroma })}
            />
            <RangeControl
              label="Lightness"
              value={state.lightness}
              min={0.08}
              max={0.98}
              step={0.01}
              onChange={(lightness) => patch({ lightness })}
            />
          </div>

          <div className="control-group inline-control">
            <div>
              <strong>Symmetry</strong>
              <small>Mirror opposite anchors</small>
            </div>
            <button
              type="button"
              className={`toggle ${state.symmetry ? 'on' : ''}`}
              aria-label="Toggle symmetry"
              aria-pressed={state.symmetry}
              onClick={() => patch({ symmetry: !state.symmetry })}
            >
              <span />
            </button>
          </div>

          <div className="control-group inline-control">
            <div>
              <strong>Export legend</strong>
              <small>Values and colour roles</small>
            </div>
            <button
              type="button"
              className={`toggle ${state.showLegend ? 'on' : ''}`}
              aria-label="Toggle export legend"
              aria-pressed={state.showLegend}
              onClick={() => patch({ showLegend: !state.showLegend })}
            >
              <span />
            </button>
          </div>

          <label className="control-group select-control">
            <span>Plate background</span>
            <select
              value={state.background}
              onChange={(event) =>
                patch({ background: event.target.value as PlateState['background'] })
              }
            >
              <option value="dark">Dark charcoal</option>
              <option value="light">Warm light</option>
              <option value="transparent">Transparent</option>
            </select>
          </label>

          <div className="control-actions">
            <button
              type="button"
              className="button secondary"
              onClick={() => {
                update((current) => randomizePlate(current))
                notify('New variation generated.')
              }}
            >
              <Shuffle size={14} />
              Randomize
            </button>
            <button
              type="button"
              className="button ghost"
              onClick={() => {
                load(createDefaultPlate())
                setPlaying(false)
                notify('Plate reset.')
              }}
            >
              <RotateCcw size={14} />
              Reset
            </button>
          </div>
        </aside>

        <section className="stage-panel">
          <div className="stage-toolbar">
            <div>
              <span className="eyebrow">Live canvas</span>
              <h2>{state.workspace === '2d' ? 'Spectral disc' : 'Symmetric ellipse'}</h2>
            </div>
            <div className="stage-tools">
              <span className="mode-badge">OKLCH · Lightness</span>
              {state.workspace === '3d' && (
                <button
                  type="button"
                  className={`button small ${playing ? 'primary' : 'secondary'}`}
                  onClick={() => setPlaying((current) => !current)}
                >
                  {playing ? <Pause size={13} /> : <Play size={13} />}
                  {playing ? 'Pause motion' : 'Play motion'}
                </button>
              )}
            </div>
          </div>

          <div className={`stage-canvas ${state.workspace === '3d' ? 'is-3d' : ''}`}>
            {state.workspace === '2d' ? (
              <DiscEditor
                state={state}
                onHandlesChange={(handles2d) => patch({ handles2d })}
              />
            ) : (
              <Suspense
                fallback={
                  <div className="editor-loading">Loading 3D workspace…</div>
                }
              >
                <EllipseEditor
                  state={state}
                  playing={playing}
                  onPlayingChange={setPlaying}
                  onHandlesChange={(handles3d) => patch({ handles3d })}
                />
              </Suspense>
            )}
          </div>

          <div className="palette-heading">
            <div>
              <span className="eyebrow">Generated palette</span>
              <h3>{state.colorCount} sampled colours</h3>
            </div>
            <span className="section-note">Roles are suggested and editable.</span>
          </div>
          <PalettePanel colors={palette} onRoleChange={changeRoles} />
        </section>

        <aside className="right-column">
          <section className="panel preview-panel">
            <div className="panel-heading compact">
              <span className="eyebrow">In context</span>
              <h2>Live app preview</h2>
            </div>
            <AppPreview colors={palette} />
            <p className="panel-caption">
              The same palette applied to a sample product interface.
            </p>
          </section>

          <section className="panel export-panel">
            <div className="panel-heading compact">
              <span className="eyebrow">Take it with you</span>
              <h2>Export plate</h2>
            </div>
            <label className="select-control">
              <span>PNG resolution</span>
              <select
                value={exportSize}
                onChange={(event) => setExportSize(Number(event.target.value))}
              >
                <option value={2400}>2400 × 2400 — Free</option>
                <option value={3840}>3840 × 3840 — Pro</option>
                <option value={6144}>6144 × 6144 — Pro</option>
              </select>
            </label>
            <div className="export-summary">
              {palette.map((color, index) => (
                <div key={`${color.hex}-${index}`}>
                  <span className="summary-dot" style={{ background: color.hex }} />
                  <span>{color.role}</span>
                  <code>{color.hex.toUpperCase()}</code>
                </div>
              ))}
            </div>
            <div className="export-actions">
              <button
                type="button"
                className="button primary"
                onClick={exportPng}
                disabled={exporting}
              >
                <Download size={14} />
                {exporting ? 'Rendering…' : 'Download PNG'}
              </button>
              <button type="button" className="button secondary" onClick={exportSvg}>
                <Download size={14} />
                Download SVG
              </button>
            </div>
            <p className="privacy-note">
              Generated, saved, and exported in your browser. No plate data leaves
              this device unless you share its URL.
            </p>
          </section>
        </aside>
      </main>

      <PresetGallery
        onSelect={(preset) => {
          load({ ...preset })
          setPlaying(false)
          notify(`Loaded “${preset.name}”.`)
        }}
      />

      <footer className="app-footer">
        <span>Kromaweft prototype · Geometry-driven OKLCH colour plates</span>
        <button type="button" className="text-button" onClick={() => importRef.current?.click()}>
          <Upload size={12} />
          Import project file
        </button>
      </footer>

      <input
        ref={importRef}
        type="file"
        accept=".kromaweft,.json,application/json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) void importProject(file)
          event.target.value = ''
        }}
      />

      {toast && <div className="toast" role="status">{toast}</div>}

      {libraryOpen && (
        <div className="modal-backdrop" onClick={() => setLibraryOpen(false)}>
          <section
            className="library-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="library-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-heading">
              <div>
                <span className="eyebrow">On this device</span>
                <h2 id="library-title">My Plates</h2>
              </div>
              <div className="modal-actions">
                <button type="button" className="button primary" onClick={saveCurrent}>
                  <Save size={14} />
                  Save current
                </button>
                <button type="button" className="button ghost" onClick={() => setLibraryOpen(false)}>
                  <X size={14} />
                  Close
                </button>
              </div>
            </div>
            {library.length ? (
              <div className="library-grid">
                {library.map((plate) => {
                  const colors = generatePalette(plate)
                  return (
                    <article className="library-card" key={`${plate.name}-${plate.workspace}`}>
                      <button
                        type="button"
                        className="library-load"
                        onClick={() => {
                          load(plate)
                          setLibraryOpen(false)
                          notify(`Loaded “${plate.name}”.`)
                        }}
                      >
                        <div className="library-swatches">
                          {colors.map((color, index) => (
                            <span key={`${color.hex}-${index}`} style={{ background: color.hex }} />
                          ))}
                        </div>
                        <strong>{plate.name}</strong>
                        <small>{plate.workspace === '2d' ? '2D disc' : '3D ellipse'} · {plate.colorCount} colours</small>
                      </button>
                      <button
                        type="button"
                        className="library-delete"
                        onClick={() => setLibrary(removeFromLibrary(plate.name, plate.workspace))}
                      >
                        <Trash2 size={11} />
                        Remove
                      </button>
                    </article>
                  )
                })}
              </div>
            ) : (
              <div className="empty-library">
                <p>No saved plates yet.</p>
                <span>Save the current plate to start a local collection.</span>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
