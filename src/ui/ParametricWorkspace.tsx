import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, ArrowLeft, Box, Maximize } from 'lucide-react'
import {
  ParametricWorkspaceScene,
  type WorkspaceSceneEvent,
} from '../scene/ParametricWorkspaceScene'
import type { CameraPreset } from '../scene/cameraPresets'

interface ParametricWorkspaceProps {
  onFallbackTo2D: () => void
}

export function ParametricWorkspace({
  onFallbackTo2D,
}: ParametricWorkspaceProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<ParametricWorkspaceScene | null>(null)
  const [activePreset, setActivePreset] = useState<CameraPreset | null>('iso')
  const [contextLost, setContextLost] = useState(false)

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
    })

    return () => {
      unsubscribe()
      scene.dispose()
      sceneRef.current = null
    }
  }, [])

  const choosePreset = (preset: CameraPreset) => {
    sceneRef.current?.setCameraPreset(preset)
  }

  return (
    <div className="parametric-workspace">
      <div className="parametric-toolbar">
        <span className="mode-badge">OKLab graph · M1 scaffold</span>
        <div className="camera-presets" aria-label="Camera presets">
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
        </div>
      </div>

      <div
        className="parametric-scene"
        ref={containerRef}
        data-testid="parametric-scene"
      />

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
