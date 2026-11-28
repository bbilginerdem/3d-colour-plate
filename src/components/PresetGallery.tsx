import { generatePalette, presets } from '../plate'
import type { PlateState } from '../types'

interface PresetGalleryProps {
  onSelect: (plate: PlateState) => void
}

export function PresetGallery({ onSelect }: PresetGalleryProps) {
  return (
    <section className="preset-gallery" aria-label="Plate presets">
      <div className="section-heading">
        <div>
          <span className="eyebrow">Start somewhere</span>
          <h2>Curated plates</h2>
        </div>
        <span className="section-note">Every preset stays fully editable.</span>
      </div>
      <div className="preset-grid">
        {presets.map((preset) => {
          const colors = generatePalette(preset)
          return (
            <button
              type="button"
              className="preset-card"
              key={preset.name}
              onClick={() => onSelect(preset)}
            >
              <div className="preset-swatches">
                {colors.map((color, index) => (
                  <span key={`${color.hex}-${index}`} style={{ background: color.hex }} />
                ))}
              </div>
              <div className="preset-meta">
                <strong>{preset.name}</strong>
                <small>{preset.workspace === '2d' ? '2D disc' : '3D ellipse'}</small>
              </div>
            </button>
          )
        })}
      </div>
    </section>
  )
}
