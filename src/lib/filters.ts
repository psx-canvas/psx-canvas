/** Pure pixel filters (RGBA, straight alpha, edited in place). Alpha is never changed except by `pixelate`. */

export interface Pixels {
  data: Uint8ClampedArray
  width: number
  height: number
}

export type DitherMode = 'ordered' | 'diffusion'

const mod = (n: number, m: number) => ((n % m) + m) % m

/** Splits [a,b) at the cut points that fall strictly inside it. */
function splitRange(a: number, b: number, cuts: number[]) {
  const pts = [a, ...cuts.filter((c) => c > a && c < b).sort((p, q) => p - q), b]
  return pts.slice(0, -1).map((p, i) => [p, pts[i + 1]] as const)
}

/**
 * Mosaic: every `size`×`size` block (grid anchored at ox,oy, the layer box origin) becomes its average colour.
 * With `box`, blocks are cut at the box edges (the layer box, or its visible crop) so averaged alpha never spills outside.
 */
export function pixelatePixels(img: Pixels, size: number, ox = 0, oy = 0, box?: { x: number; y: number; w: number; h: number }) {
  const s = Math.round(size)
  if (s <= 1) return
  const { data, width: W, height: H } = img
  const xCuts = box ? [box.x, box.x + box.w] : []
  const yCuts = box ? [box.y, box.y + box.h] : []
  for (let by = oy - Math.ceil(oy / s) * s; by < H; by += s) {
    for (let bx = ox - Math.ceil(ox / s) * s; bx < W; bx += s) {
      for (const [y0, y1] of splitRange(Math.max(0, by), Math.min(H, by + s), yCuts)) {
        for (const [x0, x1] of splitRange(Math.max(0, bx), Math.min(W, bx + s), xCuts)) {
          if (x0 >= x1 || y0 >= y1) continue
          let r = 0, g = 0, b = 0, a = 0
          for (let y = y0; y < y1; y++) {
            for (let x = x0; x < x1; x++) {
              const i = (y * W + x) * 4
              const al = data[i + 3]
              r += data[i] * al; g += data[i + 1] * al; b += data[i + 2] * al; a += al
            }
          }
          const n = (x1 - x0) * (y1 - y0)
          const cr = a > 0 ? r / a : 0, cg = a > 0 ? g / a : 0, cb = a > 0 ? b / a : 0
          for (let y = y0; y < y1; y++) {
            for (let x = x0; x < x1; x++) {
              const i = (y * W + x) * 4
              data[i] = cr; data[i + 1] = cg; data[i + 2] = cb; data[i + 3] = a / n
            }
          }
        }
      }
    }
  }
}

/** Reduces every channel to `levels` evenly spaced values (2–256). */
export function posterizePixels(img: Pixels, levels: number) {
  const n = Math.max(2, Math.min(256, Math.round(levels)))
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    for (let c = 0; c < 3; c++) d[i + c] = (Math.round((d[i + c] / 255) * (n - 1)) * 255) / (n - 1)
  }
}

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]

/**
 * Reduces every channel to `levels` values, spreading the rounding error so gradients survive as patterns:
 * `ordered` is a Bayer 4×4 matrix anchored at (ox,oy); `diffusion` is Floyd–Steinberg.
 */
export function ditherPixels(img: Pixels, mode: DitherMode, levels: number, ox = 0, oy = 0) {
  const n = Math.max(2, Math.min(256, Math.round(levels)))
  const { data: d, width: W, height: H } = img
  const step = 255 / (n - 1)
  if (mode === 'ordered') {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4
        if (d[i + 3] === 0) continue
        const t = (BAYER4[mod(y - oy, 4) * 4 + mod(x - ox, 4)] + 0.5) / 16 - 0.5
        for (let c = 0; c < 3; c++) {
          const level = Math.max(0, Math.min(n - 1, Math.floor(d[i + c] / step + t + 0.5)))
          d[i + c] = level * step
        }
      }
    }
    return
  }
  const err = new Float32Array(W * H * 3)
  const spread = (x: number, y: number, c: number, e: number, k: number) => {
    if (x >= 0 && x < W && y < H) err[(y * W + x) * 3 + c] += e * k
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4
      if (d[i + 3] === 0) continue
      for (let c = 0; c < 3; c++) {
        const v = Math.max(0, Math.min(255, d[i + c] + err[(y * W + x) * 3 + c]))
        const q = Math.round(v / step) * step
        d[i + c] = q
        const e = v - q
        spread(x + 1, y, c, e, 7 / 16)
        spread(x - 1, y + 1, c, e, 3 / 16)
        spread(x, y + 1, c, e, 5 / 16)
        spread(x + 1, y + 1, c, e, 1 / 16)
      }
    }
  }
}

export function invertPixels(img: Pixels) {
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2]
  }
}

/** Blends towards the luminance grey: amount 0–100 (100 = fully grey). */
export function grayscalePixels(img: Pixels, amount: number) {
  const t = Math.max(0, Math.min(100, amount)) / 100
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
    d[i] += (l - d[i]) * t; d[i + 1] += (l - d[i + 1]) * t; d[i + 2] += (l - d[i + 2]) * t
  }
}

/** A stable pseudo-random value in [0,1) for a pixel (so cached/re-rendered noise never shimmers). */
function hash(x: number, y: number, c: number) {
  let h = Math.imul(x + 374761393, 668265263) ^ Math.imul(y + 1274126177, 2246822519) ^ Math.imul(c + 1013904223, 3266489917)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Adds grain: amount 0–100 is the peak brightness change (100 = ±128). `mono` uses one value for all channels. */
export function noisePixels(img: Pixels, amount: number, mono: boolean, ox = 0, oy = 0) {
  const { data: d, width: W, height: H } = img
  const k = (Math.max(0, amount) / 100) * 256
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4
      if (d[i + 3] === 0) continue
      for (let c = 0; c < 3; c++) d[i + c] += (hash(x - ox, y - oy, mono ? 0 : c) - 0.5) * k
    }
  }
}

/** Sharpens with a cross-shaped kernel; amount 0–100 scales it (transparent neighbours count as the pixel itself). */
export function sharpenPixels(img: Pixels, amount: number) {
  const t = (Math.max(0, amount) / 100) * 1.5
  if (t === 0) return
  const { data: d, width: W, height: H } = img
  const src = new Uint8ClampedArray(d)
  const at = (x: number, y: number, fx: number, fy: number, c: number) => {
    const sx = x + fx, sy = y + fy
    if (sx < 0 || sy < 0 || sx >= W || sy >= H) return src[(y * W + x) * 4 + c]
    const j = (sy * W + sx) * 4
    return src[j + 3] === 0 ? src[(y * W + x) * 4 + c] : src[j + c]
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4
      if (src[i + 3] === 0) continue
      for (let c = 0; c < 3; c++) {
        const edge = 4 * src[i + c] - at(x, y, -1, 0, c) - at(x, y, 1, 0, c) - at(x, y, 0, -1, c) - at(x, y, 0, 1, c)
        d[i + c] = src[i + c] + t * edge
      }
    }
  }
}
