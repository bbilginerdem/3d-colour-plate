import { useEffect, useRef, useState } from 'react'
import { clamp, oklchToRgb } from '../core/color'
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

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const context = canvas.getContext('2d')
    if (!context) return

    const resolution = 512
    canvas.width = resolution
    canvas.height = resolution
    const center = resolution / 2
    const radius = resolution / 2
    const midpoint = (state.lightness.min + state.lightness.max) / 2
    const tau = Math.PI * 2
    const conic = context.createConicGradient(0, center, center)
    const stops = 120

    for (let index = 0; index <= stops; index += 1) {
      const angle = (index / stops) * tau
      const hueAmount = (angle + Math.PI / 2) / tau
      const hue = state.hue.min + (state.hue.max - state.hue.min) * hueAmount
      const chroma = state.chroma.max
      const [red, green, blue] = oklchToRgb(midpoint, chroma, hue)
      conic.addColorStop(
        index / stops,
        `rgb(${Math.round(red * 255)} ${Math.round(green * 255)} ${Math.round(blue * 255)})`,
      )
    }

    context.fillStyle = conic
    context.fillRect(0, 0, resolution, resolution)
    const neutral = context.createRadialGradient(center, center, 0, center, center, radius)
    neutral.addColorStop(0, 'rgb(255 255 255)')
    neutral.addColorStop(1, 'rgb(255 255 255 / 0)')
    context.fillStyle = neutral
    context.fillRect(0, 0, resolution, resolution)
  }, [state.hue, state.chroma, state.lightness])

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
