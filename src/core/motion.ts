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
