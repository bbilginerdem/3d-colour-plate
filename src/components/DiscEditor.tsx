import { useEffect, useRef, useState } from 'react'
import { clamp, oklchToRgb } from '../core/color'
import { sampleDiscOklch } from '../core/plate'
import type { PlateState, Point2 } from '../core/types'

interface DiscEditorProps {
  state: PlateState
  onHandlesChange: (handles: Point2[]) => void
}

const SIZE = 400
const CENTER = SIZE / 2
const RADIUS = 158

export function DiscEditor({ state, onHandlesChange }: DiscEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const dragRef = useRef<{
    startAngle: number
    startRadius: number
    handles: Point2[]
  } | null>(null)
  const [active, setActive] = useState<number | null>(null)
  const { hue, chroma, lightness } = state

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const context = canvas.getContext('2d')
    if (!context) return

    const resolution = 160
    canvas.width = resolution
    canvas.height = resolution
    context.clearRect(0, 0, resolution, resolution)
    const ranges = { hue, chroma, lightness }
    const tau = Math.PI * 2
    const center = resolution / 2
    const placeholder = context.createConicGradient(0, center, center)
    const placeholderStops = 36
    for (let index = 0; index <= placeholderStops; index += 1) {
      const angle = (index / placeholderStops) * tau
      const rgb = oklchToRgb(
        ...sampleDiscOklch(ranges, {
          x: Math.cos(angle) * 0.86,
          y: Math.sin(angle) * 0.86,
        }),
      )
      placeholder.addColorStop(
        index / placeholderStops,
        `rgb(${Math.round(rgb[0] * 255)} ${Math.round(rgb[1] * 255)} ${Math.round(rgb[2] * 255)})`,
      )
    }
    context.fillStyle = placeholder
    context.fillRect(0, 0, resolution, resolution)
    const neutral = context.createRadialGradient(center, center, 0, center, center, center)
    neutral.addColorStop(0, 'rgb(255 255 255)')
    neutral.addColorStop(1, 'rgb(255 255 255 / 0)')
    context.fillStyle = neutral
    context.fillRect(0, 0, resolution, resolution)

    const renderField = () => {
      const hueSegments = 48
      const radialStops = 4
      const radialRow = radialStops + 1
      const lookup = new Float32Array((hueSegments + 1) * radialRow * 3)

      for (let hueIndex = 0; hueIndex <= hueSegments; hueIndex += 1) {
        const angle = -Math.PI + (hueIndex / hueSegments) * tau
        for (let radialIndex = 0; radialIndex <= radialStops; radialIndex += 1) {
          const radius = (radialIndex / radialStops) * 0.86
          const rgb = oklchToRgb(
            ...sampleDiscOklch(ranges, {
              x: Math.cos(angle) * radius,
              y: Math.sin(angle) * radius,
            }),
          )
          const offset = (hueIndex * radialRow + radialIndex) * 3
          lookup[offset] = rgb[0]
          lookup[offset + 1] = rgb[1]
          lookup[offset + 2] = rgb[2]
        }
      }

      const image = context.createImageData(resolution, resolution)
      const fieldRadius = resolution / 2
      const pointScale = CENTER / RADIUS
      for (let y = 0; y < resolution; y += 1) {
        const normalizedY = (y + 0.5 - center) / fieldRadius
        for (let x = 0; x < resolution; x += 1) {
          const normalizedX = (x + 0.5 - center) / fieldRadius
          const canvasRadius = Math.hypot(normalizedX, normalizedY)
          if (canvasRadius > 1) continue

          const pointX = normalizedX * pointScale
          const pointY = normalizedY * pointScale
          const radius = Math.hypot(pointX, pointY)
          const huePosition =
            clamp((Math.atan2(pointY, pointX) + Math.PI) / tau, 0, 1) * hueSegments
          const radialPosition = clamp(radius / 0.86, 0, 1) * radialStops
          const hue0 = Math.min(hueSegments - 1, Math.floor(huePosition))
          const radial0 = Math.min(radialStops - 1, Math.floor(radialPosition))
          const hueMix = huePosition - hue0
          const radialMix = radialPosition - radial0
          const offset00 = (hue0 * radialRow + radial0) * 3
          const offset10 = ((hue0 + 1) * radialRow + radial0) * 3
          const offset01 = (hue0 * radialRow + radial0 + 1) * 3
          const offset11 = ((hue0 + 1) * radialRow + radial0 + 1) * 3
          const pixelOffset = (y * resolution + x) * 4

          for (let channel = 0; channel < 3; channel += 1) {
            const lower =
              lookup[offset00 + channel] * (1 - hueMix) + lookup[offset10 + channel] * hueMix
            const upper =
              lookup[offset01 + channel] * (1 - hueMix) + lookup[offset11 + channel] * hueMix
            image.data[pixelOffset + channel] = Math.round(
              (lower * (1 - radialMix) + upper * radialMix) * 255,
            )
          }
          image.data[pixelOffset + 3] = Math.round(
            clamp((1 - canvasRadius) * fieldRadius, 0, 1) * 255,
          )
        }
      }

      context.putImageData(image, 0, 0)
    }

    let idleId: number | undefined
    let timeoutId: number | undefined
    if (typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(renderField, { timeout: 120 })
    } else {
      timeoutId = window.setTimeout(renderField, 0)
    }

    return () => {
      if (idleId !== undefined) window.cancelIdleCallback(idleId)
      if (timeoutId !== undefined) window.clearTimeout(timeoutId)
    }
  }, [hue, chroma, lightness])

  const pointFromEvent = (event: React.PointerEvent<SVGCircleElement>): Point2 => {
    const svg = svgRef.current
    if (!svg) return { x: 0, y: 0 }
    const bounds = svg.getBoundingClientRect()
    const x = (((event.clientX - bounds.left) / bounds.width) * SIZE - CENTER) / RADIUS
    const y = (((event.clientY - bounds.top) / bounds.height) * SIZE - CENTER) / RADIUS
    const radius = Math.hypot(x, y)
    const scale = radius > 0.92 ? 0.92 / radius : 1
    return { x: x * scale, y: y * scale }
  }

  const transformHandles = (point: Point2) => {
    const drag = dragRef.current
    if (!drag) return
    const angle = Math.atan2(point.y, point.x)
    let rotation = angle - drag.startAngle
    if (rotation > Math.PI) rotation -= Math.PI * 2
    if (rotation < -Math.PI) rotation += Math.PI * 2
    const scale = clamp(Math.hypot(point.x, point.y) / drag.startRadius, 0.3, 1.35)
    const cosine = Math.cos(rotation)
    const sine = Math.sin(rotation)
    const next = drag.handles.map((handle) => ({
      x: (handle.x * cosine - handle.y * sine) * scale,
      y: (handle.x * sine + handle.y * cosine) * scale,
    }))
    const maxRadius = Math.max(...next.map((handle) => Math.hypot(handle.x, handle.y)))
    if (maxRadius > 0.92) {
      const fit = 0.92 / maxRadius
      next.forEach((handle) => {
        handle.x *= fit
        handle.y *= fit
      })
    }
    onHandlesChange(next)
  }

  return (
    <div className="disc-editor">
      <canvas
        ref={canvasRef}
        className="disc-field"
        role="img"
        aria-label="Spectral colour field"
      />
      <svg
        ref={svgRef}
        className="disc-overlay"
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        role="img"
        aria-label="Two-dimensional spectral colour disc with four draggable handles"
      >
        <circle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS + 12}
          fill="none"
          stroke="rgba(255,255,255,.16)"
          strokeWidth="1"
        />
        <circle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          stroke="rgba(255,255,255,.7)"
          strokeWidth="1.5"
        />
        <line
          x1={CENTER - RADIUS}
          y1={CENTER}
          x2={CENTER + RADIUS}
          y2={CENTER}
          stroke="rgba(255,255,255,.18)"
        />
        <line
          x1={CENTER}
          y1={CENTER - RADIUS}
          x2={CENTER}
          y2={CENTER + RADIUS}
          stroke="rgba(255,255,255,.18)"
        />
        <circle cx={CENTER} cy={CENTER} r="5" fill="#f7f4ee" />
        {state.handles2d.map((handle, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: handles are four stable anchor slots
          <g key={index}>
            <circle
              cx={CENTER + handle.x * RADIUS}
              cy={CENTER + handle.y * RADIUS}
              r={active === index ? 15 : 12}
              fill="rgba(10,10,12,.72)"
              stroke="#f7f4ee"
              strokeWidth="2"
              className="disc-handle"
              onPointerDown={(event) => {
                const point = pointFromEvent(event)
                dragRef.current = {
                  startAngle: Math.atan2(point.y, point.x),
                  startRadius: Math.max(0.08, Math.hypot(point.x, point.y)),
                  handles: state.handles2d.map((handle) => ({ ...handle })),
                }
                setActive(index)
                event.currentTarget.setPointerCapture(event.pointerId)
              }}
              onPointerMove={(event) => {
                if (dragRef.current) transformHandles(pointFromEvent(event))
              }}
              onPointerUp={(event) => {
                dragRef.current = null
                setActive(null)
                event.currentTarget.releasePointerCapture(event.pointerId)
              }}
              onPointerCancel={() => {
                dragRef.current = null
                setActive(null)
              }}
            />
            <text
              x={CENTER + handle.x * RADIUS}
              y={CENTER + handle.y * RADIUS + 4}
              textAnchor="middle"
              className="handle-label"
            >
              {index + 1}
            </text>
          </g>
        ))}
      </svg>
      <div className="editor-hint">Drag any anchor to rotate and scale the whole ring.</div>
    </div>
  )
}
