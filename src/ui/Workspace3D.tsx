import { useEffect, useMemo, useRef, useState } from 'react'
import { generateCorrectionVectors, generateGamutSlices } from '../core/gamut'
import { advancePhase } from '../core/motion'
import { createDefaultPlate } from '../core/plate'
import { createSamplerState } from '../core/sampler'
import type { PlateColor, PlateState, SamplerTransform } from '../core/types'
import { ParametricWorkspace } from './ParametricWorkspace'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'

interface Workspace3DProps {
  state: PlateState
  colors: PlateColor[]
  onFallbackTo2D: () => void
  onTransformStart: () => void
  onTransformChange: (transform: SamplerTransform) => void
  onTransformEnd: (transform: SamplerTransform) => void
  onScrubStart: () => void
  onPhaseChange: (phase: number, transient: boolean) => void
  onScrubEnd: () => void
}

export function Workspace3D({
  state,
  colors,
  onFallbackTo2D,
  onTransformStart,
  onTransformChange,
  onTransformEnd,
  onScrubStart,
  onPhaseChange,
  onScrubEnd,
}: Workspace3DProps) {
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const reducedMotion = usePrefersReducedMotion()
  const stateRef = useRef(state)
  stateRef.current = state

  const gamutSlices = useMemo(() => {
    if (state.sampler.field === 'volume') return []
    const fieldState = createDefaultPlate({
      workspace: '3d',
      hue: state.hue,
      chroma: state.chroma,
      lightness: state.lightness,
      sampler: createSamplerState(state.sampler.kind, {
        space: state.sampler.space,
        params: state.sampler.params,
      }),
    })
    return generateGamutSlices(fieldState, 12)
  }, [
    state.sampler.field,
    state.sampler.kind,
    state.sampler.space,
    state.sampler.params,
    state.hue,
    state.chroma,
    state.lightness,
  ])
  const correctionVectors = useMemo(
    () => (state.sampler.field === 'volume' ? [] : generateCorrectionVectors(state, colors)),
    [state, colors],
  )

  useEffect(() => {
    if (reducedMotion) setPlaying(false)
  }, [reducedMotion])

  useEffect(() => {
    if (!playing || reducedMotion) return
    if (document.hidden) {
      setPlaying(false)
      return
    }
    let frame = 0
    let previous = performance.now()
    let lastCommit = previous
    let accumulated = 0
    const tick = (now: number) => {
      const delta = Math.min(0.1, (now - previous) / 1000)
      previous = now
      accumulated += delta
      if (now - lastCommit >= 1000 / 30) {
        const phase = advancePhase(stateRef.current.sampler.sampling.phase, accumulated, speed)
        accumulated = 0
        lastCommit = now
        onPhaseChange(phase, true)
      }
      frame = window.requestAnimationFrame(tick)
    }
    const onVisibilityChange = () => {
      if (document.hidden) setPlaying(false)
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    frame = window.requestAnimationFrame(tick)
    return () => {
      window.cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [playing, reducedMotion, speed, onPhaseChange])

  return (
    <ParametricWorkspace
      sampler={state.sampler}
      colors={colors}
      ranges={state}
      gamutSlices={gamutSlices}
      correctionVectors={correctionVectors}
      phase={state.sampler.sampling.phase}
      playing={playing}
      speed={speed}
      reducedMotion={reducedMotion}
      onPlayingChange={setPlaying}
      onSpeedChange={setSpeed}
      onScrubStart={onScrubStart}
      onPhaseChange={onPhaseChange}
      onScrubEnd={onScrubEnd}
      onFallbackTo2D={onFallbackTo2D}
      onTransformStart={onTransformStart}
      onTransformChange={onTransformChange}
      onTransformEnd={onTransformEnd}
    />
  )
}
