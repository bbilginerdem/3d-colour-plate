import type { WorkspaceMode } from './types'

/** Parts of the interface a tour step can point at (matched by `data-tour`). */
export type TourTarget =
  | 'workspace'
  | 'count'
  | 'ranges'
  | 'optimal'
  | 'shape'
  | 'canvas'
  | 'portrait'
  | 'palette'
  | 'preview'
  | 'export'
  | 'actions'

export interface TourStep {
  id: string
  /** Null for steps that speak about the app as a whole. */
  target: TourTarget | null
  title: string
  /** One or two short sentences: what the part does. */
  body: string
  /** Set when the step only applies to one workspace. */
  workspace?: WorkspaceMode
}

export const tourSteps: TourStep[] = [
  {
    id: 'welcome',
    target: null,
    title: 'Welcome to Kromaweft',
    body: 'You build a palette by placing a shape in a colour field. This tour shows what each part does, in about a minute.',
  },
  {
    id: 'workspace',
    target: 'workspace',
    title: 'Pick a workspace',
    body: '2D disc is a colour wheel for precise harmonies. 3D workspace lets a shape travel through hue, lightness and chroma.',
  },
  {
    id: 'count',
    target: 'count',
    title: 'Choose how many colours',
    body: 'The shape is sampled at 3, 5, 7 or 9 points. Each point becomes one colour of the palette.',
  },
  {
    id: 'ranges',
    target: 'ranges',
    title: 'Set the limits of the field',
    body: 'Hue, chroma and lightness define the colours the field can hold. Narrow a range to keep the palette inside it.',
  },
  {
    id: 'optimal',
    target: 'optimal',
    title: 'Let the app suggest',
    body: 'The score rates how well the colours work together. Suggest optimal placements offers the best placement for each harmony method.',
  },
  {
    id: 'shape-2d',
    target: 'shape',
    workspace: '2d',
    title: 'Pick a harmony shape',
    body: 'Each shape is a way of choosing colours: opposite hues, neighbours, triads and more.',
  },
  {
    id: 'shape-3d',
    target: 'shape',
    workspace: '3d',
    title: 'Pick a sampler',
    body: 'Presets are curves through the colour space. The field, parameters, transform and sampling controls follow below.',
  },
  {
    id: 'canvas-2d',
    target: 'canvas',
    workspace: '2d',
    title: 'Place the shape',
    body: 'Drag any anchor to rotate and resize the shape. The dots on its outline are the colours being sampled.',
  },
  {
    id: 'canvas-3d',
    target: 'canvas',
    workspace: '3d',
    title: 'Move and turn the shape',
    body: 'Drag the shape to move it, or switch the gizmo between Move and Rotate. Drag empty space to orbit the camera.',
  },
  {
    id: 'portrait',
    target: 'portrait',
    title: 'See the palette in a painting',
    body: "The painting's tones are mapped onto your palette, dark to light. Cycle keeps the colours moving through it.",
  },
  {
    id: 'palette',
    target: 'palette',
    title: 'Check the result',
    body: 'Each swatch shows its HEX and OKLCH values. Roles such as Primary or Background are suggested and can be changed.',
  },
  {
    id: 'preview',
    target: 'preview',
    title: 'Try it in an interface',
    body: 'The sample app is painted with your roles. Click it to expand desktop and mobile layouts.',
  },
  {
    id: 'export',
    target: 'export',
    title: 'Take it with you',
    body: 'Download the plate as PNG or SVG, or export theme tokens for Tailwind and AI coding agents.',
  },
  {
    id: 'actions',
    target: 'actions',
    title: 'Undo, save and share',
    body: 'Every change can be undone. My Plates keeps plates on this device, and Share plate copies a link that holds the whole plate.',
  },
]

/** Steps that apply to the current workspace, in order. */
export function getTourSteps(workspace: WorkspaceMode): TourStep[] {
  return tourSteps.filter((step) => !step.workspace || step.workspace === workspace)
}

export interface TourRect {
  left: number
  top: number
  width: number
  height: number
}

export interface TourSize {
  width: number
  height: number
}

export interface TourPlacement {
  left: number
  top: number
  /** Where the card sits relative to its target; `inside` overlaps a target that fills the view. */
  side: 'right' | 'left' | 'bottom' | 'top' | 'inside' | 'center'
}

const clampTo = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max))

/**
 * The highlighted area: the target grown by `padding` and cut to the viewport.
 * Null when the target is entirely off screen.
 */
export function spotlightRect(target: TourRect, viewport: TourSize, padding = 6): TourRect | null {
  const left = Math.max(0, target.left - padding)
  const top = Math.max(0, target.top - padding)
  const right = Math.min(viewport.width, target.left + target.width + padding)
  const bottom = Math.min(viewport.height, target.top + target.height + padding)
  if (right - left < 1 || bottom - top < 1) return null
  return { left, top, width: right - left, height: bottom - top }
}

/**
 * Chooses where the explanation card goes: beside the target when there is
 * room (right, left, below, above, in that order), otherwise pinned inside the
 * view. The card always stays fully on screen.
 */
export function placeTourCard(
  target: TourRect | null,
  card: TourSize,
  viewport: TourSize,
  gap = 14,
  margin = 12,
): TourPlacement {
  const maxLeft = viewport.width - card.width - margin
  const maxTop = viewport.height - card.height - margin
  const visible = target ? spotlightRect(target, viewport, 0) : null
  if (!visible) {
    return {
      left: clampTo((viewport.width - card.width) / 2, margin, maxLeft),
      top: clampTo((viewport.height - card.height) / 2, margin, maxTop),
      side: 'center',
    }
  }
  const right = visible.left + visible.width
  const bottom = visible.top + visible.height
  const alignedTop = clampTo(visible.top, margin, maxTop)
  const centredLeft = clampTo(visible.left + visible.width / 2 - card.width / 2, margin, maxLeft)

  if (viewport.width - right >= card.width + gap + margin) {
    return { left: right + gap, top: alignedTop, side: 'right' }
  }
  if (visible.left >= card.width + gap + margin) {
    return { left: visible.left - gap - card.width, top: alignedTop, side: 'left' }
  }
  if (viewport.height - bottom >= card.height + gap + margin) {
    return { left: centredLeft, top: bottom + gap, side: 'bottom' }
  }
  if (visible.top >= card.height + gap + margin) {
    return { left: centredLeft, top: visible.top - gap - card.height, side: 'top' }
  }
  return { left: centredLeft, top: clampTo(maxTop, margin, maxTop), side: 'inside' }
}
