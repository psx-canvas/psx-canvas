import { parseHex } from './color'

/** Used when a layer has no colour to pick (nothing but transparency). */
export const FALLBACK_REPLACE_FROM = '#14ff0e'
/** White, fully transparent: replacing with it removes the colour. */
export const DEFAULT_REPLACE_TO = '#ffffff00'
export const DEFAULT_TOLERANCE = 10

type Pixels = { data: Uint8ClampedArray }

/** The most common colour over all the images as `#rrggbb` (pixels count by their opacity), or null if all are empty. */
export function dominantColor(images: Pixels[]): string | null {
  const weights = new Map<number, number>()
  let best = -1
  let bestWeight = 0
  for (const { data } of images) {
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3]
      if (a === 0) continue
      const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2]
      const weight = (weights.get(key) ?? 0) + a
      weights.set(key, weight)
      if (weight > bestWeight) {
        best = key
        bestWeight = weight
      }
    }
  }
  return best < 0 ? null : `#${best.toString(16).padStart(6, '0')}`
}

/**
 * Turns every pixel close to `from` into `to`, in place. `tolerance` (0–100) is how far a colour may be from `from`
 * (RMS over the channels, as a share of the full range): 0 = that exact colour, 100 = everything. The pixel's own
 * opacity is multiplied by `to`'s, so soft edges stay soft and a transparent `to` removes the colour.
 */
export function replaceColorPixels({ data }: Pixels, from: string, to: string, tolerance: number) {
  const f = parseHex(`${from}`) ?? { r: 0, g: 0, b: 0, a: 1 }
  const t = parseHex(`${to}`) ?? { r: 0, g: 0, b: 0, a: 1 }
  const max = (Math.max(0, Math.min(100, tolerance)) / 100) * 255
  const limit = max * max * 3
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue
    const dr = data[i] - f.r
    const dg = data[i + 1] - f.g
    const db = data[i + 2] - f.b
    if (dr * dr + dg * dg + db * db > limit) continue
    data[i] = t.r
    data[i + 1] = t.g
    data[i + 2] = t.b
    data[i + 3] = data[i + 3] * t.a
  }
}
