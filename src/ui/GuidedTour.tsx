import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  getTourSteps,
  placeTourCard,
  spotlightRect,
  type TourPlacement,
  type TourRect,
  type TourTarget,
} from '../core/tour'
import type { WorkspaceMode } from '../core/types'
import { useModalDialog } from './useModalDialog'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'

interface GuidedTourProps {
  open: boolean
  workspace: WorkspaceMode
  onClose: () => void
}

interface TourLayout {
  spotlight: TourRect | null
  placement: TourPlacement
}

function findTarget(target: TourTarget | null) {
  return target ? document.querySelector<HTMLElement>(`[data-tour="${target}"]`) : null
}

/**
 * Step-by-step introduction: highlights one part of the interface at a time
 * and explains what it does. Targets are found by their `data-tour` attribute;
 * a step whose target is not on the page is shown centred instead.
 */
export function GuidedTour({ open, workspace, onClose }: GuidedTourProps) {
  const steps = useMemo(() => getTourSteps(workspace), [workspace])
  const [index, setIndex] = useState(0)
  const [layout, setLayout] = useState<TourLayout | null>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const nextRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const bodyId = useId()
  const reducedMotion = usePrefersReducedMotion()
  const last = steps.length - 1
  const current = Math.min(index, last)
  const step = steps[current]

  useModalDialog(open, cardRef, onClose, nextRef)

  useEffect(() => {
    if (open) setIndex(0)
  }, [open])

  const measure = useCallback(
    (settled: boolean) => {
      const card = cardRef.current
      if (!card) return
      const viewport = { width: window.innerWidth, height: window.innerHeight }
      const bounds = findTarget(step.target)?.getBoundingClientRect()
      const target =
        bounds && bounds.width > 0 && bounds.height > 0
          ? { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height }
          : null
      const spotlight = target ? spotlightRect(target, viewport) : null
      // While the page is still scrolling the target into view, leave the card
      // where it is instead of jumping to the centre and back.
      if (target && !spotlight && !settled) return
      setLayout({
        spotlight,
        placement: placeTourCard(
          target,
          { width: card.offsetWidth, height: card.offsetHeight },
          viewport,
        ),
      })
    },
    [step.target],
  )

  // Bring the step's target into view, then keep the highlight on it while the
  // page scrolls or resizes. Updates are coalesced to one per animation frame.
  // biome-ignore lint/correctness/useExhaustiveDependencies: step.id re-runs this for steps that share a target
  useLayoutEffect(() => {
    if (!open) return
    const element = findTarget(step.target)
    if (element) {
      const tall = element.getBoundingClientRect().height > window.innerHeight * 0.7
      element.scrollIntoView({
        block: tall ? 'start' : 'center',
        inline: 'nearest',
        behavior: reducedMotion ? 'auto' : 'smooth',
      })
    }
    measure(!element)
    let frame: number | null = null
    const schedule = () => {
      if (frame !== null) return
      frame = window.requestAnimationFrame(() => {
        frame = null
        measure(false)
      })
    }
    // Scrolling has normally finished by now, and lazily loaded panels have appeared.
    const settle = window.setTimeout(() => measure(true), 1200)
    window.addEventListener('scroll', schedule, true)
    window.addEventListener('resize', schedule)
    return () => {
      window.clearTimeout(settle)
      window.removeEventListener('scroll', schedule, true)
      window.removeEventListener('resize', schedule)
      if (frame !== null) window.cancelAnimationFrame(frame)
    }
  }, [open, step.id, step.target, measure, reducedMotion])

  const goBack = useCallback(() => setIndex((value) => Math.max(0, value - 1)), [])
  const goNext = useCallback(() => {
    if (current >= last) onClose()
    else setIndex(current + 1)
  }, [current, last, onClose])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') goNext()
      else if (event.key === 'ArrowLeft') goBack()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, goNext, goBack])

  if (!open) return null
  const spotlight = layout?.spotlight ?? null

  return (
    <div className="tour-layer">
      <div className={`tour-backdrop ${spotlight ? '' : 'dim'}`} />
      {spotlight && (
        <div
          className="tour-spotlight"
          style={{
            left: spotlight.left,
            top: spotlight.top,
            width: spotlight.width,
            height: spotlight.height,
          }}
        />
      )}
      <div
        ref={cardRef}
        className="tour-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        style={
          layout
            ? { left: layout.placement.left, top: layout.placement.top }
            : // Not yet measured: transparent rather than hidden, so it can take focus.
              { opacity: 0 }
        }
      >
        <div className="tour-progress" aria-hidden="true">
          <span
            className="tour-progress-fill"
            style={{ width: `${((current + 1) / steps.length) * 100}%` }}
          />
        </div>
        <div className="tour-heading">
          <span className="eyebrow">
            Step {current + 1} of {steps.length}
          </span>
          <button
            type="button"
            className="tour-close"
            aria-label="Close the tour"
            title="Close the tour (Esc)"
            onClick={onClose}
          >
            <X size={14} />
          </button>
        </div>
        <div className="tour-copy" aria-live="polite" key={step.id}>
          <h2 id={titleId}>{step.title}</h2>
          <p id={bodyId}>{step.body}</p>
        </div>
        <div className="tour-actions">
          {current < last ? (
            <button type="button" className="text-button" onClick={onClose}>
              Skip tour
            </button>
          ) : (
            <span />
          )}
          <div>
            <button
              type="button"
              className="button small ghost"
              onClick={goBack}
              disabled={current === 0}
            >
              <ArrowLeft size={12} />
              Back
            </button>
            <button ref={nextRef} type="button" className="button small primary" onClick={goNext}>
              {current === last ? 'Done' : 'Next'}
              {current < last && <ArrowRight size={12} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
