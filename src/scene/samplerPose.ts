/**
 * Euler order of the sampler group. core/sampler.ts rotates a point about X,
 * then Y, then Z in fixed axes, which is three.js order 'ZYX'; with the default
 * 'XYZ' a shape turned about more than one axis is drawn away from its samples.
 */
export const SAMPLER_EULER_ORDER = 'ZYX' as const

/** Gizmo modes offered in the 3D workspace. */
export type GizmoMode = 'translate' | 'rotate'
