import { Shapes } from 'lucide-react'
import { memo } from 'react'
import { createDisc2dHandles, disc2dShapes, getDisc2dOutline, getDisc2dShape } from '../core/disc2d'
import type { Disc2dShape } from '../core/types'

interface DiscShapeControlsProps {
  shape: Disc2dShape
  onChange: (shape: Disc2dShape) => void
}

// Thumbnails are static, so their paths are computed once.
const thumbnails = new Map(
  disc2dShapes.map(({ shape }) => {
    // Rotate so the first anchor points up, matching how most harmony wheels are drawn.
    const outline = getDisc2dOutline(shape, createDisc2dHandles(shape, -Math.PI / 2, 1))
    const path = outline.points
      .map(
        (point, index) =>
          `${index === 0 ? 'M' : 'L'}${(50 + point.x * 24).toFixed(2)} ${(30 + point.y * 24).toFixed(2)}`,
      )
      .join(' ')
    return [shape, `${path}${outline.closed ? ' Z' : ''}`]
  }),
)

function ShapeThumbnail({ shape }: { shape: Disc2dShape }) {
  return (
    <svg viewBox="0 0 100 60" aria-hidden="true" className="sampler-thumbnail">
      <circle cx="50" cy="30" r="24" fill="none" stroke="currentColor" strokeOpacity=".22" />
      <path
        d={thumbnails.get(shape)}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  )
}

export const DiscShapeControls = memo(function DiscShapeControls({
  shape,
  onChange,
}: DiscShapeControlsProps) {
  return (
    <section
      className="sampler-controls disc-shape-controls"
      aria-label="2D shape controls"
      data-tour="shape"
    >
      <div className="sampler-section-heading">
        <div>
          <span className="eyebrow">Harmony shape</span>
          <h2>Disc shapes</h2>
        </div>
        <Shapes size={15} />
      </div>
      <div className="sampler-preset-grid">
        {disc2dShapes.map((definition) => (
          <button
            type="button"
            key={definition.shape}
            className={`sampler-preset ${shape === definition.shape ? 'active' : ''}`}
            aria-pressed={shape === definition.shape}
            onClick={() => onChange(definition.shape)}
            title={definition.description}
          >
            <ShapeThumbnail shape={definition.shape} />
            <span>{definition.name}</span>
          </button>
        ))}
      </div>
      <p className="sampler-intent">{getDisc2dShape(shape).description}</p>
    </section>
  )
})
