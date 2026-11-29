import { generatePalette, presets } from '../core/plate'
import type { PlateState } from '../core/types'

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
                {colors.map((color) => (
                  <span key={color.id} style={{ background: color.hex }} />
                ))}
              </div>
              <div className="preset-meta">
                <strong>{preset.name}</strong>
                <small>
                  {preset.workspace === '2d'
                    ? '2D disc'
                    : preset.sampler.field === 'volume'
                      ? '3D volume'
                      : '3D graph'}
                </small>
              </div>
            </button>
          )
        })}
      </div>
    </section>
  )
}
