import { describe, expect, it } from 'vitest'
import { getTourSteps, placeTourCard, spotlightRect, tourSteps } from './tour'

const viewport = { width: 1000, height: 700 }
const card = { width: 300, height: 180 }

describe('tour steps', () => {
  it('have unique ids and short, complete explanations', () => {
    expect(new Set(tourSteps.map((step) => step.id)).size).toBe(tourSteps.length)
    for (const step of tourSteps) {
      expect(step.title.length).toBeGreaterThan(0)
      expect(step.title.length).toBeLessThanOrEqual(40)
      expect(step.body.length).toBeGreaterThan(20)
      expect(step.body.length).toBeLessThanOrEqual(150)
      expect(step.body.endsWith('.')).toBe(true)
    }
  })

  it('offers the same number of steps in both workspaces, without the other workspace', () => {
    const flat = getTourSteps('2d')
    const spatial = getTourSteps('3d')
    expect(flat).toHaveLength(spatial.length)
    expect(flat.some((step) => step.workspace === '3d')).toBe(false)
    expect(spatial.some((step) => step.workspace === '2d')).toBe(false)
    expect(flat[0].target).toBeNull()
    expect(flat.map((step) => step.target)).toEqual(spatial.map((step) => step.target))
  })
})

describe('spotlightRect', () => {
  it('grows the target by the padding', () => {
    expect(spotlightRect({ left: 100, top: 100, width: 50, height: 40 }, viewport)).toEqual({
      left: 94,
      top: 94,
      width: 62,
      height: 52,
    })
  })

  it('cuts the highlight to the viewport and drops off-screen targets', () => {
    expect(spotlightRect({ left: -20, top: 650, width: 200, height: 400 }, viewport)).toEqual({
      left: 0,
      top: 644,
      width: 186,
      height: 56,
    })
    expect(spotlightRect({ left: 100, top: 900, width: 50, height: 40 }, viewport)).toBeNull()
  })
})

describe('placeTourCard', () => {
  const inView = (left: number, top: number) => {
    expect(left).toBeGreaterThanOrEqual(12)
    expect(top).toBeGreaterThanOrEqual(12)
    expect(left + card.width).toBeLessThanOrEqual(viewport.width - 12)
    expect(top + card.height).toBeLessThanOrEqual(viewport.height - 12)
  }

  it('centres the card when there is no target', () => {
    expect(placeTourCard(null, card, viewport)).toEqual({ left: 350, top: 260, side: 'center' })
  })

  it('prefers the right, then the left, of the target', () => {
    const right = placeTourCard({ left: 20, top: 200, width: 260, height: 80 }, card, viewport)
    expect(right).toEqual({ left: 294, top: 200, side: 'right' })
    const left = placeTourCard({ left: 700, top: 200, width: 280, height: 80 }, card, viewport)
    expect(left).toEqual({ left: 386, top: 200, side: 'left' })
  })

  it('falls back to below, then above, a wide target', () => {
    const below = placeTourCard({ left: 100, top: 40, width: 800, height: 200 }, card, viewport)
    expect(below.side).toBe('bottom')
    expect(below.top).toBe(254)
    const above = placeTourCard({ left: 100, top: 420, width: 800, height: 270 }, card, viewport)
    expect(above.side).toBe('top')
    expect(above.top).toBe(226)
  })

  it('pins the card inside a target that fills the view', () => {
    const placement = placeTourCard({ left: 40, top: 0, width: 920, height: 2000 }, card, viewport)
    expect(placement.side).toBe('inside')
    inView(placement.left, placement.top)
  })

  it('keeps the card on screen for any target position', () => {
    for (const left of [-300, 0, 400, 760, 1200]) {
      for (const top of [-400, 0, 300, 640, 900]) {
        const placement = placeTourCard({ left, top, width: 240, height: 120 }, card, viewport)
        inView(placement.left, placement.top)
      }
    }
  })

  it('stays inside a viewport narrower than the card margins allow', () => {
    const placement = placeTourCard(
      { left: 10, top: 10, width: 300, height: 100 },
      { width: 320, height: 200 },
      { width: 330, height: 500 },
    )
    expect(placement.left).toBe(12)
  })
})
