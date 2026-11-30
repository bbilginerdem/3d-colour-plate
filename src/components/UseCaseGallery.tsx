import { ArrowUpRight } from 'lucide-react'
import { memo } from 'react'
import { generatePalette } from '../core/plate'
import type { PlateState } from '../core/types'
import { paletteUseCases } from '../core/useCases'

interface UseCaseGalleryProps {
  onSelect: (plate: PlateState) => void
}

// Use-case plates are static, so their palettes are generated once instead of on every render.
const useCasePalettes = paletteUseCases.map((useCase) => generatePalette(useCase.plate))

export const UseCaseGallery = memo(function UseCaseGallery({ onSelect }: UseCaseGalleryProps) {
  return (
    <section className="usecase-gallery" aria-label="Designer palette use cases">
      <div className="section-heading">
        <div>
          <span className="eyebrow">Design with intent</span>
          <h2>Palette use cases</h2>
        </div>
        <span className="section-note">Practical starting points, not fixed answers.</span>
      </div>
      <div className="usecase-grid">
        {paletteUseCases.map((useCase, index) => {
          const colors = useCasePalettes[index]
          return (
            <article className="usecase-card" key={useCase.id}>
              <div className="usecase-swatches">
                {colors.map((color) => (
                  <span key={color.id} style={{ background: color.hex }} />
                ))}
              </div>
              <div className="usecase-body">
                <span className="usecase-category">{useCase.category}</span>
                <h3>{useCase.name}</h3>
                <p>{useCase.description}</p>
                <div className="usecase-guidance">
                  <strong>How to choose</strong>
                  <span>{useCase.guidance}</span>
                </div>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => onSelect(useCase.plate)}
                >
                  Try this palette
                  <ArrowUpRight size={13} />
                </button>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
})
