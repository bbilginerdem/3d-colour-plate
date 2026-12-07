export const motionSpeeds = [0.25, 0.5, 1, 2] as const

export function normalizePhase(phase: number) {
  if (!Number.isFinite(phase)) return 0
  return ((phase % 1) + 1) % 1
}

export function normalizeMotionSpeed(speed: number) {
  if (!Number.isFinite(speed)) return 1
  return Math.min(2, Math.max(0.25, speed))
}

export function advancePhase(phase: number, deltaSeconds: number, speed = 1) {
  if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return normalizePhase(phase)
  return normalizePhase(phase + deltaSeconds * 0.12 * normalizeMotionSpeed(speed))
}

export function paletteIndexForSeed(seed: number, colorCount: number) {
  if (colorCount <= 0) return 0
  const normalized = Number.isFinite(seed) ? Math.min(1, Math.max(0, seed)) : 0
  return Math.min(colorCount - 1, Math.floor(normalized * colorCount))
}

/** Smooth acceleration and deceleration; input and output are clamped to 0–1. */
export function easeInOutCubic(amount: number) {
  if (!Number.isFinite(amount)) return 1
  const t = Math.min(1, Math.max(0, amount))
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
}

/** Linear progress (0–1) of a tween that began at `start`; 1 when it has no duration. */
export function tweenProgress(now: number, start: number, duration: number) {
  if (duration <= 0) return 1
  return Math.min(1, Math.max(0, (now - start) / duration))
}

type NumericBuffer = Float32Array | Uint8ClampedArray | number[]

/** Writes the element-wise blend of `from` and `to` into `out` without allocating. */
export function lerpInto(
  out: NumericBuffer,
  from: NumericBuffer,
  to: NumericBuffer,
  amount: number,
  length = out.length,
) {
  for (let index = 0; index < length; index += 1) {
    out[index] = from[index] + (to[index] - from[index]) * amount
  }
}

/** True when any of the first `length` elements differ by more than `epsilon`. */
export function buffersDiffer(
  first: NumericBuffer,
  second: NumericBuffer,
  length: number,
  epsilon = 1e-4,
) {
  for (let index = 0; index < length; index += 1) {
    if (Math.abs(first[index] - second[index]) > epsilon) return true
  }
  return false
}
