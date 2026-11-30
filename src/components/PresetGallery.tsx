import { memo } from 'react'
import { getDisc2dShape } from '../core/disc2d'
import { generatePalette, presets } from '../core/plate'
import type { PlateState } from '../core/types'

interface PresetGalleryProps {
  onSelect: (plate: PlateState) => void
}

// Presets are static, so their palettes are generated once instead of on every render.
const presetPalettes = presets.map((preset) => generatePalette(preset))

export const PresetGallery = memo(function PresetGallery({ onSelect }: PresetGalleryProps) {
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
        {presets.map((preset, index) => {
          const colors = presetPalettes[index]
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
                    ? `2D · ${getDisc2dShape(preset.shape2d).name}`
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
})
