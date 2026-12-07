import { Pause, Play } from 'lucide-react'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
// Leonardo da Vinci, c. 1503–1519. Public-domain reproduction (C2RMF) from Wikimedia Commons.
import monaLisaUrl from '../assets/mona-lisa.jpg'
import {
  approachBuffer,
  buildGradientLut,
  buildRipplePhase,
  fillRippleWave,
  LUT_SIZE,
  paintGradientMap,
  rgbaToLuma,
  smoothLuma,
  stretchLuma,
} from '../core/gradientMap'
import type { PlateColor } from '../core/types'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'

interface MonaLisaPanelProps {
  colors: PlateColor[]
}

const MAX_WIDTH = 500
/** Table entries per second the colours travel at full energy; LUT_SIZE is one cycle. */
const SWIRL_SPEED = 260
/** Largest tone offset of the ripple, in table entries. */
const RIPPLE_AMPLITUDE = 30
/** Energy held while cycling continuously; a palette change raises it to 1. */
const CYCLE_ENERGY = 0.4
/** Below this the swirl is over and the image eases back to its true tones. */
const REST_ENERGY = 0.04

interface Painter {
  context: CanvasRenderingContext2D
  image: ImageData
  luma: Uint8Array
  ripple: Uint8Array
  wave: Int16Array
  lut: Float32Array
  target: Float32Array
  /** Palette the target table was built from. */
  palette: PlateColor[]
  shift: number
  tick: number
  energy: number
  blending: boolean
  frame: number | null
  previous: number
}

function paint(painter: Painter) {
  fillRippleWave(painter.wave, RIPPLE_AMPLITUDE * painter.energy)
  paintGradientMap(
    painter.image.data,
    painter.luma,
    painter.lut,
    painter.shift,
    painter.ripple,
    painter.wave,
    painter.tick,
  )
  painter.context.putImageData(painter.image, 0, 0)
}

export const MonaLisaPanel = memo(function MonaLisaPanel({ colors }: MonaLisaPanelProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const painterRef = useRef<Painter | null>(null)
  const colorsRef = useRef(colors)
  const playingRef = useRef(false)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [playing, setPlaying] = useState(false)
  const reducedMotion = usePrefersReducedMotion()
  colorsRef.current = colors
  playingRef.current = playing && !reducedMotion

  // One frame of the swirl. Buffers live on the painter, so nothing is allocated here.
  const step = useCallback((now: number) => {
    const painter = painterRef.current
    if (!painter) return
    painter.frame = null
    if (document.hidden) return
    const delta = Math.min(0.05, (now - painter.previous) / 1000)
    painter.previous = now

    if (painter.blending) {
      const remaining = approachBuffer(painter.lut, painter.target, 1 - Math.exp(-delta * 10))
      if (remaining < 0.5) {
        painter.lut.set(painter.target)
        painter.blending = false
      }
    }

    const cycling = playingRef.current
    const floor = cycling ? CYCLE_ENERGY : 0
    painter.energy = floor + (painter.energy - floor) * Math.exp(-delta * 1.8)
    let resting = false
    if (cycling || painter.energy > REST_ENERGY) {
      painter.shift = (painter.shift + delta * SWIRL_SPEED * painter.energy) % LUT_SIZE
      painter.tick = (painter.tick + delta * 90) % 256
    } else {
      // Ease to the nearest end of the cycle, where tones map to their true colours.
      painter.energy = 0
      const rest = painter.shift < LUT_SIZE / 2 ? 0 : LUT_SIZE
      painter.shift += (rest - painter.shift) * (1 - Math.exp(-delta * 6))
      if (Math.abs(rest - painter.shift) < 0.75) {
        painter.shift = 0
        resting = true
      }
    }

    paint(painter)
    if (painter.blending || !resting) painter.frame = window.requestAnimationFrame(step)
  }, [])

  const start = useCallback(() => {
    const painter = painterRef.current
    if (!painter || painter.frame !== null || document.hidden) return
    painter.previous = performance.now()
    painter.frame = window.requestAnimationFrame(step)
  }, [step])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let cancelled = false
    const source = new Image()
    source.decoding = 'async'
    source.onload = () => {
      if (cancelled) return
      const width = Math.min(MAX_WIDTH, source.naturalWidth)
      const height = Math.round((source.naturalHeight * width) / source.naturalWidth)
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context || !width || !height) {
        setFailed(true)
        return
      }
      context.drawImage(source, 0, 0, width, height)
      const image = context.getImageData(0, 0, width, height)
      const palette = colorsRef.current
      const target = buildGradientLut(palette.map((color) => color.mappedOklch))
      const painter: Painter = {
        context,
        image,
        luma: stretchLuma(
          smoothLuma(rgbaToLuma(image.data, new Uint8Array(width * height)), width, height),
        ),
        // Rings spread from the face, a little above the centre of the canvas.
        ripple: buildRipplePhase(width, height, width * 0.5, height * 0.27, width * 0.16),
        wave: new Int16Array(256),
        lut: target.slice(),
        target,
        palette,
        shift: 0,
        tick: 0,
        energy: 0,
        blending: false,
        frame: null,
        previous: 0,
      }
      painterRef.current = painter
      paint(painter)
      setReady(true)
    }
    source.onerror = () => {
      if (!cancelled) setFailed(true)
    }
    source.src = monaLisaUrl
    return () => {
      cancelled = true
      const painter = painterRef.current
      if (painter && painter.frame !== null) window.cancelAnimationFrame(painter.frame)
      painterRef.current = null
    }
  }, [])

  // A new palette retargets the table; the swirl carries the colours through the image.
  useEffect(() => {
    const painter = painterRef.current
    if (!ready || !painter || painter.palette === colors) return
    painter.palette = colors
    buildGradientLut(
      colors.map((color) => color.mappedOklch),
      painter.target,
    )
    if (reducedMotion) {
      if (painter.frame !== null) window.cancelAnimationFrame(painter.frame)
      painter.frame = null
      painter.lut.set(painter.target)
      painter.blending = false
      painter.energy = 0
      painter.shift = 0
      paint(painter)
      return
    }
    painter.blending = true
    painter.energy = 1
    start()
  }, [colors, ready, reducedMotion, start])

  useEffect(() => {
    if (playing && !reducedMotion) start()
  }, [playing, reducedMotion, start])

  useEffect(() => {
    const onVisibilityChange = () => {
      if (!document.hidden) start()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [start])

  const cycling = playing && !reducedMotion

  return (
    <section className="panel portrait-panel">
      <div className="panel-heading compact portrait-heading">
        <div>
          <span className="eyebrow">Palette study</span>
          <h2>Mona Lisa, recoloured</h2>
        </div>
        <button
          type="button"
          className={`button small ${cycling ? 'primary' : 'secondary'}`}
          onClick={() => setPlaying((current) => !current)}
          disabled={!ready || reducedMotion}
          aria-pressed={cycling}
          title={
            reducedMotion
              ? 'Colour cycling is disabled by your reduced-motion preference.'
              : 'Cycle the palette through the painting continuously.'
          }
        >
          {cycling ? <Pause size={12} /> : <Play size={12} />}
          {cycling ? 'Pause' : 'Cycle'}
        </button>
      </div>
      <div className="portrait-frame">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="The Mona Lisa with its tones mapped onto the current palette"
        />
        {failed && <p role="alert">The painting could not be loaded.</p>}
      </div>
      <p className="panel-caption">
        Tones map onto the palette from dark to light, and every palette change sends its colours
        through the painting. Leonardo da Vinci, c. 1503–1519; public-domain reproduction.
      </p>
    </section>
  )
})
