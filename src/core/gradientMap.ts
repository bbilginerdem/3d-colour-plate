import { mixOklch, oklchToRgb, srgbLuma } from './color'
import type { OklchTuple } from './types'

/** Entries in the ascending half of the lookup table: one per tonal value. */
export const LUT_TONES = 256
/** The table is cyclic: tones run dark to light, then back, so a rotating offset has no seam. */
export const LUT_SIZE = LUT_TONES * 2
/** Colours converted exactly per ramp; the entries between them are blended in sRGB. */
const KEY_STOPS = 32

/** Converts RGBA pixels to one tonal byte per pixel. */
export function rgbaToLuma(rgba: Uint8ClampedArray, out: Uint8Array) {
  for (let pixel = 0; pixel < out.length; pixel += 1) {
    const offset = pixel * 4
    out[pixel] = Math.round(srgbLuma(rgba[offset], rgba[offset + 1], rgba[offset + 2]))
  }
  return out
}

/**
 * Stretches tones in place so the image uses the whole ramp: the darkest and
 * lightest `clip` share of pixels map to 0 and 255.
 */
export function stretchLuma(luma: Uint8Array, clip = 0.01) {
  if (!luma.length) return luma
  const histogram = new Uint32Array(256)
  for (let pixel = 0; pixel < luma.length; pixel += 1) histogram[luma[pixel]] += 1
  const threshold = luma.length * clip
  let low = 0
  let high = 255
  for (let seen = 0; low < 255; low += 1) {
    seen += histogram[low]
    if (seen > threshold) break
  }
  for (let seen = 0; high > 0; high -= 1) {
    seen += histogram[high]
    if (seen > threshold) break
  }
  if (high <= low) return luma
  const scale = 255 / (high - low)
  for (let pixel = 0; pixel < luma.length; pixel += 1) {
    luma[pixel] = Math.min(255, Math.max(0, Math.round((luma[pixel] - low) * scale)))
  }
  return luma
}

/**
 * Softens tones in place with repeated 3×3 box blurs. Fine grain such as paint
 * craquelure would otherwise flicker between neighbouring palette colours.
 */
export function smoothLuma(luma: Uint8Array, width: number, height: number, passes = 2) {
  if (width < 3 || height < 3 || luma.length !== width * height) return luma
  const scratch = new Uint8Array(luma.length)
  for (let pass = 0; pass < passes; pass += 1) {
    // Horizontal, then vertical; edges repeat their nearest pixel.
    for (let y = 0; y < height; y += 1) {
      const row = y * width
      for (let x = 0; x < width; x += 1) {
        const left = luma[row + Math.max(0, x - 1)]
        const right = luma[row + Math.min(width - 1, x + 1)]
        scratch[row + x] = Math.round((left + luma[row + x] + right) / 3)
      }
    }
    for (let y = 0; y < height; y += 1) {
      const above = Math.max(0, y - 1) * width
      const below = Math.min(height - 1, y + 1) * width
      const row = y * width
      for (let x = 0; x < width; x += 1) {
        luma[row + x] = Math.round((scratch[above + x] + scratch[row + x] + scratch[below + x]) / 3)
      }
    }
  }
  return luma
}

/**
 * Builds the gradient-map table for a palette: tone 0 takes the darkest colour,
 * tone 255 the lightest, with the colours in between mixed in OKLCH. Entries
 * 256–511 mirror the ramp. Three RGB values (0–255) per entry.
 */
export function buildGradientLut(
  colors: OklchTuple[],
  out: Float32Array = new Float32Array(LUT_SIZE * 3),
) {
  const ramp = [...colors].sort((first, second) => first[0] - second[0])
  if (!ramp.length) {
    out.fill(0)
    return out
  }
  const segments = Math.max(1, ramp.length - 1)
  const keys = new Float32Array((KEY_STOPS + 1) * 3)
  for (let stop = 0; stop <= KEY_STOPS; stop += 1) {
    const position = (stop / KEY_STOPS) * segments
    const index = Math.min(segments - 1, Math.floor(position))
    const colour =
      ramp.length === 1 ? ramp[0] : mixOklch(ramp[index], ramp[index + 1], position - index)
    const rgb = oklchToRgb(colour[0], colour[1], colour[2])
    keys[stop * 3] = rgb[0] * 255
    keys[stop * 3 + 1] = rgb[1] * 255
    keys[stop * 3 + 2] = rgb[2] * 255
  }
  for (let tone = 0; tone < LUT_TONES; tone += 1) {
    const position = (tone / (LUT_TONES - 1)) * KEY_STOPS
    const stop = Math.min(KEY_STOPS - 1, Math.floor(position))
    const amount = position - stop
    const mirror = LUT_SIZE - 1 - tone
    for (let channel = 0; channel < 3; channel += 1) {
      const value =
        keys[stop * 3 + channel] +
        (keys[(stop + 1) * 3 + channel] - keys[stop * 3 + channel]) * amount
      out[tone * 3 + channel] = value
      out[mirror * 3 + channel] = value
    }
  }
  return out
}

/**
 * Moves `current` a fraction of the way to `target` in place and returns the
 * largest remaining difference, so callers know when the blend has settled.
 */
export function approachBuffer(current: Float32Array, target: Float32Array, amount: number) {
  let remaining = 0
  for (let index = 0; index < current.length; index += 1) {
    current[index] += (target[index] - current[index]) * amount
    remaining = Math.max(remaining, Math.abs(target[index] - current[index]))
  }
  return remaining
}

/** Fills the per-frame ripple table: one signed tone offset per ripple phase. */
export function fillRippleWave(wave: Int16Array, amplitude: number) {
  for (let phase = 0; phase < wave.length; phase += 1) {
    wave[phase] = Math.round(Math.sin((phase / wave.length) * Math.PI * 2) * amplitude)
  }
  return wave
}

/** Per-pixel ripple phase (0–255): rings spreading from a focal point. */
export function buildRipplePhase(
  width: number,
  height: number,
  focusX: number,
  focusY: number,
  ringSpacing: number,
) {
  const phase = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const distance = Math.hypot(x - focusX, y - focusY)
      phase[y * width + x] = Math.floor((distance / ringSpacing) * 256) & 255
    }
  }
  return phase
}

/**
 * Paints tones through the table into RGBA pixels. `shift` rotates the table
 * (LUT_SIZE is one full cycle); `wave` adds a ripple indexed by each pixel's
 * phase plus `tick`. With shift 0 and a zero wave this is a plain gradient map.
 * Allocation-free.
 */
export function paintGradientMap(
  out: Uint8ClampedArray,
  luma: Uint8Array,
  lut: Float32Array,
  shift: number,
  ripplePhase: Uint8Array,
  wave: Int16Array,
  tick: number,
) {
  const mask = LUT_SIZE - 1
  const base = Math.floor(shift) & mask
  const turn = Math.floor(tick) & 255
  for (let pixel = 0; pixel < luma.length; pixel += 1) {
    const entry = ((luma[pixel] + base + wave[(ripplePhase[pixel] + turn) & 255]) & mask) * 3
    const offset = pixel * 4
    out[offset] = lut[entry]
    out[offset + 1] = lut[entry + 1]
    out[offset + 2] = lut[entry + 2]
    out[offset + 3] = 255
  }
}
