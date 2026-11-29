import { Monitor, Smartphone, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { PlateColor } from '../core/types'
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

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      if (event.key !== 'Tab') return
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      )
      if (!focusable?.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      previous?.focus()
    }
  }, [open, onClose])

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
