import { Monitor, Smartphone, X } from 'lucide-react'
import { useRef, useState } from 'react'
import type { PlateColor } from '../core/types'
import { useModalDialog } from '../ui/useModalDialog'
import { AppPreview } from './AppPreview'

interface PreviewModalProps {
  colors: PlateColor[]
  open: boolean
  onClose: () => void
}

export function PreviewModal({ colors, open, onClose }: PreviewModalProps) {
  const [view, setView] = useState<'desktop' | 'mobile'>('desktop')
  const dialogRef = useRef<HTMLElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  useModalDialog(open, dialogRef, onClose, closeRef)

  if (!open) return null

  return (
    <div className="modal-backdrop preview-modal-backdrop">
      <section
        ref={dialogRef}
        className="preview-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="preview-modal-title"
      >
        <div className="preview-modal-heading">
          <div>
            <span className="eyebrow">In context</span>
            <h2 id="preview-modal-title">Palette preview</h2>
          </div>
          <div className="preview-modal-actions">
            <fieldset className="segmented preview-size-toggle">
              <legend className="sr-only">Preview size</legend>
              <button
                type="button"
                className={view === 'desktop' ? 'active' : ''}
                onClick={() => setView('desktop')}
              >
                <Monitor size={13} />
                Desktop
              </button>
              <button
                type="button"
                className={view === 'mobile' ? 'active' : ''}
                onClick={() => setView('mobile')}
              >
                <Smartphone size={13} />
                Mobile
              </button>
            </fieldset>
            <button
              ref={closeRef}
              type="button"
              className="button ghost icon-only"
              aria-label="Close expanded preview"
              onClick={onClose}
            >
              <X size={15} />
            </button>
          </div>
        </div>
        <div className={`preview-modal-canvas ${view}`}>
          <AppPreview colors={colors} />
        </div>
        <div className="preview-modal-footer">
          {colors.map((color) => (
            <div key={color.id}>
              <span style={{ background: color.hex }} />
              <small>{color.role}</small>
              <code>{color.hex.toUpperCase()}</code>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
