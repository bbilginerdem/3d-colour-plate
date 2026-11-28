import { AlertTriangle, ArrowLeft, Box, Maximize } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type {
  CorrectionVector,
  GamutSlicePlane,
  PlateColor,
  SamplerState,
  SamplerTransform,
} from '../core/types'
import type { CameraPreset } from '../scene/cameraPresets'
import {
  ParametricWorkspaceScene,
  type WorkspaceSceneEvent,
} from '../scene/ParametricWorkspaceScene'

interface ParametricWorkspaceProps {
  sampler: SamplerState
  colors: PlateColor[]
  gamutSlices: GamutSlicePlane[]
  correctionVectors: CorrectionVector[]
  onFallbackTo2D: () => void
  onTransformStart: () => void
  onTransformChange: (transform: SamplerTransform) => void
  onTransformEnd: (transform: SamplerTransform) => void
}

export function ParametricWorkspace({
  sampler,
  colors,
  gamutSlices,
  correctionVectors,
  onFallbackTo2D,
  onTransformStart,
  onTransformChange,
  onTransformEnd,
}: ParametricWorkspaceProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<ParametricWorkspaceScene | null>(null)
  const callbacksRef = useRef({
    onTransformStart,
    onTransformChange,
    onTransformEnd,
  })
  const [activePreset, setActivePreset] = useState<CameraPreset | null>('iso')
  const [contextLost, setContextLost] = useState(false)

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
    sceneRef.current?.setSampler(sampler, colors, gamutSlices, correctionVectors)
  }, [sampler, colors, gamutSlices, correctionVectors])

  const choosePreset = (preset: CameraPreset) => {
    sceneRef.current?.setCameraPreset(preset)
  }

  return (
    <div className="parametric-workspace">
      <div className="parametric-toolbar">
        <span className="mode-badge">OKLab · {sampler.kind}</span>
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

      <div className="parametric-scene" ref={containerRef} data-testid="parametric-scene" />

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
