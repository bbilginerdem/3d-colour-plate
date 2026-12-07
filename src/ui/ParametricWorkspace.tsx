import {
  AlertTriangle,
  ArrowLeft,
  Box,
  Maximize,
  Move3d,
  Pause,
  Play,
  Rotate3d,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { motionSpeeds } from '../core/motion'
import type {
  CorrectionVector,
  GamutSlicePlane,
  PlateColor,
  SamplerState,
  SamplerTransform,
} from '../core/types'
import type { VolumeRanges } from '../core/volume'
import type { CameraPreset } from '../scene/cameraPresets'
import {
  ParametricWorkspaceScene,
  type WorkspaceSceneEvent,
} from '../scene/ParametricWorkspaceScene'
import type { GizmoMode } from '../scene/samplerPose'

interface ParametricWorkspaceProps {
  sampler: SamplerState
  colors: PlateColor[]
  ranges: VolumeRanges
  gamutSlices: GamutSlicePlane[]
  correctionVectors: CorrectionVector[]
  phase: number
  playing: boolean
  speed: number
  reducedMotion: boolean
  onFallbackTo2D: () => void
  onTransformStart: () => void
  onTransformChange: (transform: SamplerTransform) => void
  onTransformEnd: (transform: SamplerTransform) => void
  onPlayingChange: (playing: boolean) => void
  onSpeedChange: (speed: number) => void
  onScrubStart: () => void
  onPhaseChange: (phase: number, transient: boolean) => void
  onScrubEnd: () => void
}

interface MarkerHover {
  index: number
  x: number
  y: number
}

export function ParametricWorkspace({
  sampler,
  colors,
  ranges,
  gamutSlices,
  correctionVectors,
  phase,
  playing,
  speed,
  reducedMotion,
  onFallbackTo2D,
  onTransformStart,
  onTransformChange,
  onTransformEnd,
  onPlayingChange,
  onSpeedChange,
  onScrubStart,
  onPhaseChange,
  onScrubEnd,
}: ParametricWorkspaceProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<ParametricWorkspaceScene | null>(null)
  const scrubbingRef = useRef(false)
  const callbacksRef = useRef({
    onTransformStart,
    onTransformChange,
    onTransformEnd,
  })
  const [activePreset, setActivePreset] = useState<CameraPreset | null>('iso')
  const [contextLost, setContextLost] = useState(false)
  const [hover, setHover] = useState<MarkerHover | null>(null)
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('translate')

  callbacksRef.current = {
    onTransformStart,
    onTransformChange,
    onTransformEnd,
  }

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    let scene: ParametricWorkspaceScene
    try {
      scene = new ParametricWorkspaceScene(container, 'iso')
    } catch {
      setContextLost(true)
      return
    }
    sceneRef.current = scene

    const unsubscribe = scene.subscribe((event: WorkspaceSceneEvent) => {
      if (event.type === 'context-lost') setContextLost(true)
      if (event.type === 'context-restored') setContextLost(false)
      if (event.type === 'camera-change') setActivePreset(event.preset)
      if (event.type === 'marker-hover') {
        setHover(event.index === null ? null : { index: event.index, x: event.x, y: event.y })
      }
      if (event.type === 'transform-start') {
        callbacksRef.current.onTransformStart()
      }
      if (event.type === 'transform-change') {
        callbacksRef.current.onTransformChange(event.transform)
      }
      if (event.type === 'transform-end') {
        callbacksRef.current.onTransformEnd(event.transform)
      }
    })

    return () => {
      unsubscribe()
      scene.dispose()
      sceneRef.current = null
    }
  }, [])

  useEffect(() => {
    sceneRef.current?.setSampler(sampler, colors, ranges, gamutSlices, correctionVectors)
  }, [sampler, colors, ranges, gamutSlices, correctionVectors])

  useEffect(() => {
    sceneRef.current?.setReducedMotion(reducedMotion)
  }, [reducedMotion])

  useEffect(() => {
    sceneRef.current?.setGizmoMode(gizmoMode)
  }, [gizmoMode])

  const choosePreset = (preset: CameraPreset) => {
    sceneRef.current?.setCameraPreset(preset)
  }

  const hoveredColor = hover ? colors[hover.index] : undefined
  const tooltipWidth = 150
  const tooltipX = hover
    ? Math.max(
        8,
        Math.min(hover.x, (containerRef.current?.clientWidth ?? tooltipWidth) - tooltipWidth),
      )
    : 0
  const tooltipY = hover ? Math.max(8, hover.y - 78) : 0

  return (
    <div className="parametric-workspace">
      <div className="parametric-toolbar">
        <span className="mode-badge">
          {sampler.field === 'volume'
            ? `Hue × Lightness × Chroma · ${sampler.kind}`
            : `${sampler.space === 'oklab' ? 'OKLab' : 'OKLCH'} · ${sampler.kind}`}
        </span>
        <fieldset className="camera-presets">
          <legend className="sr-only">Gizmo mode</legend>
          <button
            type="button"
            className={`button small ${gizmoMode === 'translate' ? 'primary' : 'ghost'}`}
            aria-pressed={gizmoMode === 'translate'}
            onClick={() => setGizmoMode('translate')}
            disabled={contextLost}
            title="Drag the arrows to move the shape along X, Y, or Z."
          >
            <Move3d size={12} />
            Move
          </button>
          <button
            type="button"
            className={`button small ${gizmoMode === 'rotate' ? 'primary' : 'ghost'}`}
            aria-pressed={gizmoMode === 'rotate'}
            onClick={() => setGizmoMode('rotate')}
            disabled={contextLost}
            title="Drag a ring to turn the shape about X, Y, or Z."
          >
            <Rotate3d size={12} />
            Rotate
          </button>
        </fieldset>
        <fieldset className="camera-presets">
          <legend className="sr-only">Camera presets</legend>
          {(['iso', 'top', 'front'] as CameraPreset[]).map((preset) => (
            <button
              type="button"
              key={preset}
              className={`button small ${activePreset === preset ? 'primary' : 'ghost'}`}
              onClick={() => choosePreset(preset)}
              disabled={contextLost}
            >
              {preset === 'iso' && <Box size={12} />}
              {preset.charAt(0).toUpperCase() + preset.slice(1)}
            </button>
          ))}
          <button
            type="button"
            className="button small ghost"
            onClick={() => sceneRef.current?.frameSelection()}
            disabled={contextLost}
          >
            <Maximize size={12} />
            Frame
          </button>
        </fieldset>
      </div>

      <div className="motion-controls">
        <button
          type="button"
          className={`button small ${playing ? 'primary' : 'secondary'}`}
          onClick={() => onPlayingChange(!playing)}
          disabled={contextLost || reducedMotion}
          title={
            reducedMotion
              ? 'Autoplay is disabled by your reduced-motion preference.'
              : 'Play or pause sampler motion.'
          }
        >
          {playing ? <Pause size={12} /> : <Play size={12} />}
          {playing ? 'Pause' : 'Play'}
        </button>
        <label className="motion-scrub">
          <span className="sr-only">Motion phase</span>
          <input
            aria-label="Motion phase"
            type="range"
            min={0}
            max={1}
            step={0.001}
            value={phase}
            onPointerDown={(event) => {
              scrubbingRef.current = true
              onScrubStart()
              event.currentTarget.setPointerCapture(event.pointerId)
            }}
            onChange={(event) => onPhaseChange(Number(event.target.value), scrubbingRef.current)}
            onPointerUp={(event) => {
              if (!scrubbingRef.current) return
              scrubbingRef.current = false
              onScrubEnd()
              event.currentTarget.releasePointerCapture(event.pointerId)
            }}
            onPointerCancel={() => {
              if (!scrubbingRef.current) return
              scrubbingRef.current = false
              onScrubEnd()
            }}
          />
        </label>
        <output className="motion-phase">{phase.toFixed(2)}</output>
        <label className="motion-speed">
          <span className="sr-only">Motion speed</span>
          <select
            aria-label="Motion speed"
            value={speed}
            onChange={(event) => onSpeedChange(Number(event.target.value))}
          >
            {motionSpeeds.map((value) => (
              <option key={value} value={value}>
                {value}×
              </option>
            ))}
          </select>
        </label>
        {reducedMotion && <span className="reduced-motion-note">Reduced motion</span>}
      </div>

      <div className="parametric-scene" ref={containerRef} data-testid="parametric-scene">
        {sampler.field === 'volume' && (
          <div className="plane-overlay" aria-hidden="true">
            <span className="plane-axis plane-axis-hue">Hue →</span>
            <span className="plane-axis plane-axis-lightness">Lightness →</span>
            <span className="plane-axis plane-axis-chroma">Chroma ↗</span>
            <span className="plane-hint plane-hint-fine">
              {gizmoMode === 'rotate'
                ? 'Ring: rotate · Drag: move · Empty: orbit'
                : 'Drag: move · Shift-drag: depth · Empty: orbit'}
            </span>
            <span className="plane-hint plane-hint-touch">
              {gizmoMode === 'rotate'
                ? 'Drag ring: rotate · Empty: orbit'
                : 'Drag shape: move · Empty: orbit'}
            </span>
          </div>
        )}
      </div>

      {hover && hoveredColor && (
        <div className="marker-tooltip" role="tooltip" style={{ left: tooltipX, top: tooltipY }}>
          <strong>{hoveredColor.role}</strong>
          <code>{hoveredColor.hex.toUpperCase()}</code>
          <small>
            oklch({hoveredColor.oklch[0].toFixed(2)} {hoveredColor.oklch[1].toFixed(2)}{' '}
            {hoveredColor.oklch[2].toFixed(0)})
          </small>
        </div>
      )}

      {contextLost && (
        <div className="scene-fallback" role="alert">
          <AlertTriangle size={22} />
          <h3>3D context unavailable</h3>
          <p>The browser could not keep the WebGL workspace active.</p>
          <button type="button" className="button primary" onClick={onFallbackTo2D}>
            <ArrowLeft size={14} />
            Return to 2D editor
          </button>
        </div>
      )}
    </div>
  )
}
