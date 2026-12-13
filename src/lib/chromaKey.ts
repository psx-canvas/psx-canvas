import { parseHex, type RGBA } from './color'

export const DEFAULT_KEY_COLOR = '#14ff0e'
export const DEFAULT_KEY_RANGE = 75
export const DEFAULT_KEY_SOFTNESS = 30

/** A colour's tint with its brightness taken out (blue and red against luma): (0, 0) for black, grey and white. */
function tint(r: number, g: number, b: number): [number, number] {
  const luma = 0.299 * r + 0.587 * g + 0.114 * b
  return [b - luma, r - luma]
}

const colorOf = (hex: string): RGBA => parseHex(`${hex}`) ?? { r: 0, g: 0, b: 0, a: 1 }

/** Whether the colour is tinted enough to be keyed out (black, grey and white are not). */
export function hasTint(hex: string): boolean {
  const { r, g, b } = colorOf(hex)
  return Math.hypot(...tint(r, g, b)) >= 40
}

/**
 * Makes pixels carrying the key colour's tint transparent, however light or dark they are, in place.
 * `range` (0–100): how weak a tint still counts. `softness` (0–100): how gradual the step from kept to removed is.
 * With `spill`, the key colour's cast is taken off the pixels that remain.
 */
export function chromaKeyPixels(
  { data }: { data: Uint8ClampedArray },
  color: string,
  range: number,
  softness: number,
  spill: boolean,
) {
  const key = colorOf(color)
  const [kb, kr] = tint(key.r, key.g, key.b)
  const length = Math.hypot(kb, kr)
  if (length < 1) return // nothing to tell apart

  // Tint strengths are relative to the key colour's own: 1 = as tinted as the key.
  const mid = 1 - Math.max(0, Math.min(100, range)) / 100
  const half = Math.max(0, Math.min(100, softness)) / 200
  const low = Math.max(0, mid - half)
  const high = Math.max(low, Math.min(1, mid + half))

  // The channels that make up the key colour (one for green or blue, two for cyan, magenta and yellow).
  const channels = [key.r, key.g, key.b]
  const strongest = Math.max(...channels)
  const main = [0, 1, 2].filter((c) => channels[c] >= strongest - 64)
  const rest = [0, 1, 2].filter((c) => !main.includes(c))

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue
    const [b, r] = tint(data[i], data[i + 1], data[i + 2])
    const along = (b * kb + r * kr) / length
    const across = Math.abs(b * kr - r * kb) / length
    // Other hues are held against the pixel, so only the key's own counts.
    const strength = Math.max(0, along - across) / length
    let removed = 0
    if (strength > 0.001) {
      if (strength >= high - 0.001) removed = 1
      else if (strength > low) removed = (strength - low) / (high - low)
    }
    if (spill && rest.length) {
      const excess = Math.min(...main.map((c) => data[i + c])) - Math.max(...rest.map((c) => data[i + c]))
      if (excess > 0) for (const c of main) data[i + c] -= excess
    }
    data[i + 3] = data[i + 3] * (1 - removed)
  }
}
