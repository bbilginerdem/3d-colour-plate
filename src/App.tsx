import {
  Box,
  Braces,
  Circle,
  CircleQuestionMark,
  Download,
  FileDown,
  FileText,
  FolderOpen,
  Maximize,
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
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppPreview } from './components/AppPreview'
import { DiscEditor } from './components/DiscEditor'
import { PalettePanel } from './components/PalettePanel'
import { PresetGallery } from './components/PresetGallery'
import { PreviewModal } from './components/PreviewModal'
import { UseCaseGallery } from './components/UseCaseGallery'
import { convertDisc2dShape, getDisc2dShape } from './core/disc2d'
import { applyOptimalChoice, type OptimalChoice } from './core/harmony'
import {
  colourCounts,
  createDefaultPlate,
  generatePalette,
  randomizePlate,
  withWorkspace,
} from './core/plate'
import { generateDesignMd, generateShadcnTheme } from './core/theme'
import type {
  ColourCount,
  ColourRole,
  Disc2dShape,
  NumericRange,
  PlateState,
  Point2,
  SamplerTransform,
  WorkspaceMode,
} from './core/types'
import { pngBlob, svgBlob } from './exportPlate'
import {
  createShareUrl,
  downloadBlob,
  hasSeenTour,
  hasSharedPlate,
  loadInitialPlate,
  loadLibrary,
  loadStoredPlate,
  markTourSeen,
  parseProjectFile,
  persistCurrentPlate,
  removeFromLibrary,
  saveToLibrary,
} from './storage'
import { DiscShapeControls } from './ui/DiscShapeControls'
import { GuidedTour } from './ui/GuidedTour'
import { MonaLisaPanel } from './ui/MonaLisaPanel'
import { OptimalChoices } from './ui/OptimalChoices'
import { useModalDialog } from './ui/useModalDialog'
import { usePlateHistory } from './usePlateHistory'

const SamplerControls = lazy(() =>
  import('./ui/SamplerControls').then((module) => ({
    default: module.SamplerControls,
  })),
)

const Workspace3D = lazy(() =>
  import('./ui/Workspace3D').then((module) => ({
    default: module.Workspace3D,
  })),
)

const MotionLayer = lazy(() =>
  import('./ui/MotionLayer').then((module) => ({
    default: module.MotionLayer,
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

function RangeControl({ label, value, min, max, step, suffix = '', onChange }: RangeControlProps) {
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
  const [initial] = useState(() => (hasSharedPlate() ? createDefaultPlate() : loadStoredPlate()))
  const {
    state,
    update,
    replace,
    load,
    undo,
    redo,
    canUndo,
    canRedo,
    beginTransaction,
    commitTransaction,
  } = usePlateHistory(initial)
  const palette = useMemo(() => generatePalette(state), [state])
  const [initialising, setInitialising] = useState(hasSharedPlate)
  const [exporting, setExporting] = useState(false)
  const [exportSize, setExportSize] = useState(2400)
  const [toast, setToast] = useState('')
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [library, setLibrary] = useState<PlateState[]>([])
  const [motionReady, setMotionReady] = useState(false)
  const [tourOpen, setTourOpen] = useState(false)
  const importRef = useRef<HTMLInputElement>(null)
  const libraryRef = useRef<HTMLElement>(null)
  const toastTimer = useRef<number | undefined>(undefined)
  const transformFrameRef = useRef<number | null>(null)
  const pendingTransformRef = useRef<SamplerTransform | null>(null)

  const notify = useCallback((message: string) => {
    setToast(message)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 2600)
  }, [])

  const closeLibrary = useCallback(() => setLibraryOpen(false), [])
  const closeTour = useCallback(() => {
    setTourOpen(false)
    markTourSeen()
  }, [])
  const closePreview = useCallback(() => setPreviewOpen(false), [])
  useModalDialog(libraryOpen, libraryRef, closeLibrary)

  const loadPreset = useCallback(
    (plate: PlateState) => {
      load({ ...plate })
      notify(`Loaded “${plate.name}”.`)
    },
    [load, notify],
  )

  const loadUseCase = useCallback(
    (plate: PlateState) => {
      loadPreset(plate)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    [loadPreset],
  )

  useEffect(() => {
    if (!hasSharedPlate()) return
    let active = true
    void loadInitialPlate().then((plate) => {
      if (!active) return
      replace(plate)
      setInitialising(false)
    })
    return () => {
      active = false
    }
  }, [replace])

  useEffect(() => {
    if (!initialising) persistCurrentPlate(state)
  }, [initialising, state])

  // First visit: introduce the interface once. The Guide button replays it.
  useEffect(() => {
    if (!initialising && !hasSeenTour()) setTourOpen(true)
  }, [initialising])

  useEffect(() => {
    if (motionReady) return
    const enableMotion = () => setMotionReady(true)
    window.addEventListener('pointermove', enableMotion, { once: true, passive: true })
    window.addEventListener('keydown', enableMotion, { once: true })
    return () => {
      window.removeEventListener('pointermove', enableMotion)
      window.removeEventListener('keydown', enableMotion)
    }
  }, [motionReady])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.matches('input, textarea, select, [contenteditable="true"]')) {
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
      if (transformFrameRef.current !== null) {
        window.cancelAnimationFrame(transformFrameRef.current)
      }
    },
    [],
  )

  const patch = (changes: Partial<PlateState>) => {
    update((current) => ({ ...current, ...changes }))
  }

  const changeColorCount = (count: ColourCount) => {
    update((current) => ({
      ...current,
      colorCount: count,
      roles: [],
      sampler: {
        ...current.sampler,
        sampling: { ...current.sampler.sampling, count },
      },
    }))
  }

  const flushTransform = () => {
    if (transformFrameRef.current !== null) {
      window.cancelAnimationFrame(transformFrameRef.current)
      transformFrameRef.current = null
    }
    const transform = pendingTransformRef.current
    pendingTransformRef.current = null
    if (!transform) return
    update(
      (current) => ({
        ...current,
        sampler: { ...current.sampler, transform },
      }),
      { history: false },
    )
  }

  const queueTransform = (transform: SamplerTransform) => {
    pendingTransformRef.current = transform
    if (transformFrameRef.current !== null) return
    transformFrameRef.current = window.requestAnimationFrame(() => {
      transformFrameRef.current = null
      flushTransform()
    })
  }

  const handleTransformStart = () => {
    beginTransaction()
  }

  const handleTransformEnd = (transform: SamplerTransform) => {
    pendingTransformRef.current = transform
    flushTransform()
    commitTransaction()
  }

  const changeDiscShape = useCallback(
    (shape2d: Disc2dShape) => {
      update((current) =>
        current.shape2d === shape2d
          ? current
          : {
              ...current,
              shape2d,
              handles2d: convertDisc2dShape(current.handles2d, shape2d),
              roles: [],
            },
      )
    },
    [update],
  )

  const applyOptimal = useCallback(
    (choice: OptimalChoice) => {
      update((current) => applyOptimalChoice(current, choice.patch))
      notify(`${choice.title} placement applied.`)
    },
    [update, notify],
  )

  // Disc drags update the present state per frame and commit one undo entry on release.
  const previewDiscHandles = (handles2d: Point2[]) => {
    update((current) => ({ ...current, handles2d }), { history: false })
  }

  const changeWorkspace = (workspace: WorkspaceMode) => {
    update((current) => withWorkspace(current, workspace))
  }

  const changePhase = (phase: number, transient: boolean) => {
    update(
      (current) => ({
        ...current,
        sampler: {
          ...current.sampler,
          sampling: { ...current.sampler.sampling, phase },
        },
      }),
      { history: !transient },
    )
  }

  const handleScrubStart = () => {
    beginTransaction()
  }

  const handleScrubEnd = () => {
    commitTransaction()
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
      const url = await createShareUrl(state)
      await navigator.clipboard.writeText(url)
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
      const parsed = parseProjectFile(await file.text())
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

  const exportShadcnTheme = () => {
    downloadBlob(
      new Blob([generateShadcnTheme(palette)], { type: 'text/css' }),
      `${slugify(state.name)}.theme.css`,
    )
    notify('Shadcn/Tailwind theme exported.')
  }

  const exportDesignMd = () => {
    downloadBlob(
      new Blob([generateDesignMd(state, palette)], { type: 'text/markdown' }),
      'DESIGN.md',
    )
    notify('DESIGN.md exported for AI coding agents.')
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

  if (initialising) {
    return (
      <div className="app-loading" role="status">
        Loading Kromaweft…
      </div>
    )
  }

  return (
    <div className="app-shell">
      {motionReady && (
        <Suspense fallback={null}>
          <MotionLayer colors={palette} />
        </Suspense>
      )}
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
        <div className="header-actions" data-tour="actions">
          <button
            type="button"
            className="button ghost icon-only"
            onClick={undo}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 size={15} />
          </button>
          <button
            type="button"
            className="button ghost icon-only"
            onClick={redo}
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo (Ctrl+Shift+Z)"
          >
            <Redo2 size={15} />
          </button>
          <button
            type="button"
            className="button ghost icon-only"
            onClick={() => setTourOpen(true)}
            aria-label="Guided tour"
            title="Guided tour: what each part does"
          >
            <CircleQuestionMark size={15} />
          </button>
          <button
            type="button"
            className="button ghost"
            onClick={openLibrary}
            title="Plates saved on this device"
          >
            <FolderOpen size={14} />
            My Plates
          </button>
          <button
            type="button"
            className="button ghost"
            onClick={exportProject}
            title="Download this plate as a project file you can import later"
          >
            <FileDown size={14} />
            Project
          </button>
          <button
            type="button"
            className="button primary"
            onClick={shareCurrent}
            title="Copy a link that holds the whole plate"
          >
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

          <div className="control-group" data-tour="workspace">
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
                      3D workspace
                    </>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="control-group" data-tour="count">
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
                  onClick={() => changeColorCount(count)}
                >
                  {count}
                </button>
              ))}
            </div>
          </div>

          <div className="control-group range-group" data-tour="ranges">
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

          <OptimalChoices state={state} colors={palette} onApply={applyOptimal} />

          {state.workspace === '2d' && (
            <DiscShapeControls shape={state.shape2d} onChange={changeDiscShape} />
          )}

          {state.workspace === '3d' && (
            <Suspense fallback={<div className="editor-loading">Loading sampler controls…</div>}>
              <SamplerControls sampler={state.sampler} onChange={(sampler) => patch({ sampler })} />
            </Suspense>
          )}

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
              title="Create a variation of this plate"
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
              title="Return to the default plate"
              onClick={() => {
                load(createDefaultPlate())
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
              <h2>
                {state.workspace === '2d'
                  ? 'Spectral disc'
                  : state.sampler.field === 'volume'
                    ? 'Colour volume'
                    : 'Parametric graph'}
              </h2>
            </div>
            {state.workspace === '2d' && (
              <div className="stage-tools">
                <span className="mode-badge">OKLCH · Lightness</span>
              </div>
            )}
          </div>

          <div className="stage-body">
            <div
              className={`stage-canvas ${state.workspace === '3d' ? 'is-3d' : ''}`}
              data-tour="canvas"
            >
              {state.workspace === '2d' ? (
                <DiscEditor
                  state={state}
                  colors={palette}
                  onDragStart={beginTransaction}
                  onHandlesChange={previewDiscHandles}
                  onDragEnd={commitTransaction}
                />
              ) : (
                <Suspense fallback={<div className="editor-loading">Loading 3D workspace…</div>}>
                  <Workspace3D
                    state={state}
                    colors={palette}
                    onScrubStart={handleScrubStart}
                    onPhaseChange={changePhase}
                    onScrubEnd={handleScrubEnd}
                    onFallbackTo2D={() => changeWorkspace('2d')}
                    onTransformStart={handleTransformStart}
                    onTransformChange={queueTransform}
                    onTransformEnd={handleTransformEnd}
                  />
                </Suspense>
              )}
            </div>
            <MonaLisaPanel colors={palette} />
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
          <section className="panel preview-panel preview-open" data-tour="preview">
            <button
              type="button"
              className="preview-open-button"
              aria-label="Expand live app preview"
              onClick={() => setPreviewOpen(true)}
            />
            <div className="panel-heading compact">
              <span className="eyebrow">In context</span>
              <h2>Live app preview</h2>
              <span className="preview-expand">
                <Maximize size={11} />
                Expand
              </span>
            </div>
            <AppPreview colors={palette} />
            <p className="panel-caption">Click to expand and inspect desktop or mobile layouts.</p>
          </section>

          <section className="panel export-panel" data-tour="export">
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
              {palette.map((color) => (
                <div key={color.id}>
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
            <div className="handoff-section">
              <span className="eyebrow">Theme & AI handoff</span>
              <div className="handoff-actions">
                <button type="button" className="button secondary" onClick={exportShadcnTheme}>
                  <Braces size={13} />
                  Shadcn CSS
                </button>
                <button type="button" className="button secondary" onClick={exportDesignMd}>
                  <FileText size={13} />
                  DESIGN.md
                </button>
              </div>
              <p>Semantic Tailwind v4 tokens and an agent-ready design contract.</p>
            </div>
            <p className="privacy-note">
              Generated, saved, and exported in your browser. No plate data leaves this device
              unless you share its URL.
            </p>
          </section>
        </aside>
      </main>

      <PresetGallery onSelect={loadPreset} />

      <UseCaseGallery onSelect={loadUseCase} />

      <PreviewModal colors={palette} open={previewOpen} onClose={closePreview} />

      <GuidedTour open={tourOpen} workspace={state.workspace} onClose={closeTour} />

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

      <div className="toast-region" role="status" aria-live="polite">
        {toast && <div className="toast">{toast}</div>}
      </div>

      {libraryOpen && (
        <div className="modal-backdrop">
          <section
            ref={libraryRef}
            className="library-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="library-title"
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
                <button type="button" className="button ghost" onClick={closeLibrary}>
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
                          {colors.map((color) => (
                            <span key={color.id} style={{ background: color.hex }} />
                          ))}
                        </div>
                        <strong>{plate.name}</strong>
                        <small>
                          {plate.workspace === '2d'
                            ? `2D · ${getDisc2dShape(plate.shape2d).name}`
                            : plate.sampler.field === 'volume'
                              ? '3D volume'
                              : '3D graph'}{' '}
                          · {plate.colorCount} colours
                        </small>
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
