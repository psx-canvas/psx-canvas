import { ditherPixels, grayscalePixels, invertPixels, noisePixels, pixelatePixels, posterizePixels, sharpenPixels, type DitherMode } from './filters'
import { DEFAULT_REPLACE_TO, DEFAULT_TOLERANCE, FALLBACK_REPLACE_FROM, replaceColorPixels } from './replaceColor'
import { chromaKeyPixels, DEFAULT_KEY_COLOR, DEFAULT_KEY_RANGE, DEFAULT_KEY_SOFTNESS } from './chromaKey'
import { FULL_QUAD, isFullQuad, isValidQuad, warpPixels, type Quad } from './distort'

export type { DitherMode }

/** Non-destructive layer effects. They are applied top-down (first in the list first) when the layer is drawn. */

export type BlurMode = 'gaussian' | 'motion' | 'zoom'
export type BorderPosition = 'inside' | 'center' | 'outside'
export type BorderCap = 'butt' | 'round' | 'square'
export type BorderJoin = 'miter' | 'round' | 'bevel'

export interface BlurEffect {
  id: number
  /** Switched off with the eye toggle: kept in the list but not applied. */
  hidden?: boolean
  type: 'blur'
  mode: BlurMode
  /** 0–100. */
  amount: number
}

export interface BorderEffect {
  id: number
  /** Switched off with the eye toggle: kept in the list but not applied. */
  hidden?: boolean
  type: 'border'
  enabled: boolean
  color: string
  position: BorderPosition
  width: number
  /** Line ends (only visible on dashes). */
  cap: BorderCap
  join: BorderJoin
  /** Dash length in px; 0 = solid line. */
  dash: number
  gap: number
}

export interface ShadowEffect {
  id: number
  /** Switched off with the eye toggle: kept in the list but not applied. */
  hidden?: boolean
  type: 'shadow'
  /** `#rrggbb` or `#rrggbbaa`. */
  color: string
  x: number
  y: number
  /** Softness in px (gaussian radius). */
  blur: number
  /** Grows (outer) or shrinks the lit area (inner) by this many px before blurring. */
  spread: number
  /** Inner shadows fall inside the layer's shape instead of behind it. */
  inner: boolean
}

export type AdjustType = 'hue' | 'saturation' | 'brightness' | 'contrast'

/** A colour adjustment: -100 … 100, 0 leaves the pixels alone. */
export interface AdjustEffect {
  id: number
  /** Switched off with the eye toggle: kept in the list but not applied. */
  hidden?: boolean
  type: AdjustType
  amount: number
}

export const ADJUST_TYPES: AdjustType[] = ['hue', 'saturation', 'brightness', 'contrast']
export const isAdjust = (e: Effect): e is AdjustEffect => (ADJUST_TYPES as string[]).includes(e.type)

/** Effects that are a single 0…N value (`amount`) on the pixels, or nothing at all (`invert`). */
export type FilterType = 'pixelate' | 'posterize' | 'dither' | 'invert' | 'grayscale' | 'noise' | 'sharpen'

interface FilterBase {
  id: number
  hidden?: boolean
}
/** Block size in px (1–64). */
export interface PixelateEffect extends FilterBase { type: 'pixelate'; amount: number }
/** Levels per channel (2–32). */
export interface PosterizeEffect extends FilterBase { type: 'posterize'; amount: number }
/** `amount` = levels per channel (2–16). */
export interface DitherEffect extends FilterBase { type: 'dither'; mode: DitherMode; amount: number }
export interface InvertEffect extends FilterBase { type: 'invert' }
/** 0–100 %. */
export interface GrayscaleEffect extends FilterBase { type: 'grayscale'; amount: number }
/** `amount` 0–100. */
export interface NoiseEffect extends FilterBase { type: 'noise'; amount: number; mono: boolean }
/** 0–100. */
export interface SharpenEffect extends FilterBase { type: 'sharpen'; amount: number }

/**
 * Keeps only a rectangle of the layer, in fractions (0–1) of the layer box; everything outside becomes transparent.
 * The layer's box and bitmap are untouched, so the cut-away part can always be brought back. Edited in crop mode.
 */
export interface CropEffect extends FilterBase { type: 'crop'; x: number; y: number; w: number; h: number }

/**
 * Shears the picture (degrees, -60…60 per axis) about the layer's centre. The layer's box (selection, handles, the
 * panel's numbers) follows the sheared picture, which is why this is edited in skew mode on the canvas.
 */
export interface SkewEffect extends FilterBase { type: 'skew'; x: number; y: number }
export const MAX_SKEW = 60

/** Straightens the area between four corners (fractions of the layer box) into the whole box. Edited on the canvas. */
export interface DistortEffect extends FilterBase { type: 'distort'; points: Quad }

/** Swaps the colours close to `from` for `to`; `amount` = tolerance, 0–100. */
export interface ReplaceColorEffect extends FilterBase { type: 'replaceColor'; from: string; to: string; amount: number }

/** Removes a tinted backdrop (green screen). `amount` = range 0–100, `softness` 0–100, `spill` = remove the colour cast. */
export interface ChromaKeyEffect extends FilterBase { type: 'chromaKey'; color: string; amount: number; softness: number; spill: boolean }

export type Effect =
  | BlurEffect
  | BorderEffect
  | ShadowEffect
  | AdjustEffect
  | PixelateEffect
  | PosterizeEffect
  | DitherEffect
  | InvertEffect
  | GrayscaleEffect
  | NoiseEffect
  | SharpenEffect
  | CropEffect
  | SkewEffect
  | DistortEffect
  | ReplaceColorEffect
  | ChromaKeyEffect
export type EffectType = Effect['type']

export const EFFECT_LABELS: Record<EffectType, string> = {
  blur: 'Blur',
  border: 'Border',
  shadow: 'Shadow',
  hue: 'Adjust hue',
  saturation: 'Adjust saturation',
  brightness: 'Adjust brightness',
  contrast: 'Adjust contrast',
  pixelate: 'Pixelate',
  posterize: 'Posterize',
  dither: 'Dither',
  invert: 'Invert',
  replaceColor: 'Replace color',
  chromaKey: 'Chroma key',
  grayscale: 'Grayscale',
  noise: 'Noise',
  sharpen: 'Sharpen',
  crop: 'Crop',
  skew: 'Skew',
  distort: 'Distort',
}
export const DITHER_MODES: { id: DitherMode; label: string }[] = [
  { id: 'ordered', label: 'Ordered (Bayer)' },
  { id: 'diffusion', label: 'Error diffusion' },
]
export const BLUR_MODES: { id: BlurMode; label: string }[] = [
  { id: 'gaussian', label: 'Gaussian blur' },
  { id: 'motion', label: 'Motion blur' },
  { id: 'zoom', label: 'Zoom blur' },
]
/** Effects offered in the "add effect" menu. */
export const EFFECT_TYPES: EffectType[] = ['blur', 'border', 'shadow', 'hue', 'saturation', 'brightness', 'contrast', 'pixelate', 'posterize', 'dither', 'invert', 'grayscale', 'replaceColor', 'chromaKey', 'noise', 'sharpen', 'crop', 'skew', 'distort']

let nextEffectId = 1

export interface CropRect { x: number; y: number; w: number; h: number }
export const FULL_CROP: CropRect = { x: 0, y: 0, w: 1, h: 1 }
export const isFullCrop = (c: CropRect) => c.x <= 0 && c.y <= 0 && c.w >= 1 && c.h >= 1

/** The rectangle (fractions of the layer box) that is kept by the layer's visible crop effect, or null when it is not cropped. */
export function cropOf(l: { effects?: Effect[] }): CropRect | null {
  let found: CropRect | null = null
  for (const e of l.effects ?? []) if (e.type === 'crop' && isActive(e)) found = e
  return found
}

/** The effect list with its crop set to `rect` (added, updated in place, or removed when the rect is the whole layer). */
export function withCrop(effects: Effect[] | undefined, rect: CropRect | null): Effect[] {
  const list = effects ?? []
  const keep = rect && !isFullCrop(rect) ? { x: rect.x, y: rect.y, w: rect.w, h: rect.h } : null
  const at = list.findIndex((e) => e.type === 'crop')
  if (!keep) return list.filter((e) => e.type !== 'crop')
  if (at < 0) return [...list, { ...makeEffect('crop'), ...keep } as CropEffect]
  return list.map((e, i) => (i === at ? ({ ...e, ...keep, hidden: false } as CropEffect) : e))
}

export const hasSkew = (l: { effects?: Effect[] }) => !!l.effects?.some((e) => e.type === 'skew')

/** The shear of the layer's visible skew effect, or null when it is not skewed. */
export function skewOf(l: { effects?: Effect[] }): { x: number; y: number } | null {
  let found: { x: number; y: number } | null = null
  for (const e of l.effects ?? []) if (e.type === 'skew' && isActive(e)) found = e
  return found
}

/** The effect list with its skew set to `angles` (added, updated in place, or removed when `angles` is null). */
export function withSkew(effects: Effect[] | undefined, angles: { x: number; y: number } | null): Effect[] {
  const list = effects ?? []
  if (!angles) return list.filter((e) => e.type !== 'skew')
  const at = list.findIndex((e) => e.type === 'skew')
  if (at < 0) return [...list, { ...makeEffect('skew'), x: angles.x, y: angles.y } as SkewEffect]
  return list.map((e, i) => (i === at ? ({ ...e, x: angles.x, y: angles.y, hidden: false } as SkewEffect) : e))
}

export const hasDistort = (l: { effects?: Effect[] }) => !!l.effects?.some((e) => e.type === 'distort')

/** The corners of the layer's visible distort effect, or null when it is not distorted. */
export function distortOf(l: { effects?: Effect[] }): Quad | null {
  let found: Quad | null = null
  for (const e of l.effects ?? []) if (e.type === 'distort' && isActive(e)) found = e.points
  return found
}

/** The effect list with its distort set to `points` (added, updated in place, or removed when nothing is distorted). */
export function withDistort(effects: Effect[] | undefined, points: Quad | null): Effect[] {
  const list = effects ?? []
  if (!points || isFullQuad(points)) return list.filter((e) => e.type !== 'distort')
  const at = list.findIndex((e) => e.type === 'distort')
  if (at < 0) return [...list, { ...makeEffect('distort'), points } as DistortEffect]
  return list.map((e, i) => (i === at ? ({ ...e, points, hidden: false } as DistortEffect) : e))
}

export function makeEffect(type: EffectType): Effect {
  const id = nextEffectId++
  if (type === 'blur') return { id, type, mode: 'gaussian', amount: 50 }
  if (type === 'hue' || type === 'saturation' || type === 'brightness' || type === 'contrast') return { id, type, amount: 0 }
  if (type === 'pixelate') return { id, type, amount: 4 }
  if (type === 'posterize') return { id, type, amount: 4 }
  if (type === 'dither') return { id, type, mode: 'ordered', amount: 4 }
  if (type === 'invert') return { id, type }
  if (type === 'replaceColor') return { id, type, from: FALLBACK_REPLACE_FROM, to: DEFAULT_REPLACE_TO, amount: DEFAULT_TOLERANCE }
  if (type === 'grayscale') return { id, type, amount: 100 }
  if (type === 'noise') return { id, type, amount: 25, mono: true }
  if (type === 'chromaKey') return { id, type, color: DEFAULT_KEY_COLOR, amount: DEFAULT_KEY_RANGE, softness: DEFAULT_KEY_SOFTNESS, spill: true }
  if (type === 'skew') return { id, type, x: 0, y: 0 }
  if (type === 'crop') return { id, type, ...FULL_CROP }
  if (type === 'distort') return { id, type, points: FULL_QUAD }
  if (type === 'sharpen') return { id, type, amount: 50 }
  if (type === 'shadow') return { id, type, color: '#00000080', x: 0, y: 2, blur: 4, spread: 0, inner: false }
  return { id, type, enabled: true, color: '#000000', position: 'center', width: 1, cap: 'butt', join: 'miter', dash: 0, gap: 0 }
}

/** A copy with fresh ids (for pasted / duplicated layers, so effects never share ids). */
export const cloneEffects = (effects: Effect[] | undefined): Effect[] | undefined =>
  effects?.map((e) => ({ ...e, id: nextEffectId++ }))

/** Moves the effect at `from` to index `to`. */
export function moveEffect(effects: Effect[], from: number, to: number): Effect[] {
  if (from === to || from < 0 || to < 0 || from >= effects.length || to >= effects.length) return effects
  const next = effects.slice()
  next.splice(to, 0, next.splice(from, 1)[0])
  return next
}

/** tan of a skew angle in degrees (limited to ±MAX_SKEW). */
export const skewTan = (deg: number) => Math.tan((Math.max(-MAX_SKEW, Math.min(MAX_SKEW, deg)) * Math.PI) / 180)

const MAX_BLUR_RADIUS = 16
const MAX_MOTION_LENGTH = 32
const MAX_ZOOM = 0.5

/** Whether the effect changes the picture at all. */
export function isActive(e: Effect): boolean {
  if (e.hidden) return false
  switch (e.type) {
    case 'border': return e.enabled && e.width > 0
    case 'shadow': case 'posterize': case 'dither': case 'invert': case 'replaceColor': case 'chromaKey': return true
    case 'pixelate': return e.amount > 1
    case 'crop': return !isFullCrop(e)
    case 'skew': return e.x !== 0 || e.y !== 0
    case 'distort': return isValidQuad(e.points) && !isFullQuad(e.points) // (a file may hold anything)
    default: return e.amount !== 0 // blur, adjustments, grayscale, noise, sharpen
  }
}

/** Extra pixels an effect needs around the layer box. */
export function effectPadding(e: Effect, w = 0, h = 0): number {
  if (!isActive(e)) return 0
  if (e.type === 'skew') return Math.ceil(Math.max((Math.abs(skewTan(e.x)) * h) / 2, (Math.abs(skewTan(e.y)) * w) / 2))
  if (e.type === 'shadow') return e.inner ? 0 : Math.ceil(e.spread + e.blur) + Math.ceil(Math.max(Math.abs(e.x), Math.abs(e.y)))
  if (e.type === 'border') return e.position === 'inside' ? 0 : Math.ceil(e.width * 1.5)
  if (e.type !== 'blur') return 0
  if (e.mode === 'gaussian') return Math.ceil((e.amount / 100) * MAX_BLUR_RADIUS)
  if (e.mode === 'motion') return Math.ceil(((e.amount / 100) * MAX_MOTION_LENGTH) / 2)
  return 0
}

/** Blurs RGBA pixels in place (straight alpha in, straight alpha out; outside the image counts as transparent). */
export function blurPixels(img: { data: Uint8ClampedArray; width: number; height: number }, mode: BlurMode, amount: number) {
  if (amount <= 0) return
  const { width: W, height: H, data } = img
  // Work on premultiplied floats so transparent pixels don't bleed their colour.
  const src = new Float32Array(W * H * 4)
  for (let i = 0; i < W * H; i++) {
    const a = data[i * 4 + 3] / 255
    src[i * 4] = data[i * 4] * a
    src[i * 4 + 1] = data[i * 4 + 1] * a
    src[i * 4 + 2] = data[i * 4 + 2] * a
    src[i * 4 + 3] = data[i * 4 + 3]
  }
  let out: Float32Array
  if (mode === 'gaussian') {
    const r = (amount / 100) * MAX_BLUR_RADIUS
    const k = gaussianKernel(r)
    out = convolve(convolve(src, W, H, k, true), W, H, k, false)
  } else if (mode === 'motion') {
    const half = Math.round(((amount / 100) * MAX_MOTION_LENGTH) / 2)
    const k = new Float32Array(half * 2 + 1).fill(1 / (half * 2 + 1))
    out = convolve(src, W, H, k, true)
  } else {
    out = zoomBlur(src, W, H, (amount / 100) * MAX_ZOOM)
  }
  for (let i = 0; i < W * H; i++) {
    const a = out[i * 4 + 3]
    const f = a > 0 ? 255 / a : 0
    data[i * 4] = out[i * 4] * f
    data[i * 4 + 1] = out[i * 4 + 1] * f
    data[i * 4 + 2] = out[i * 4 + 2] * f
    data[i * 4 + 3] = a
  }
}

function gaussianKernel(radius: number): Float32Array {
  const n = Math.max(1, Math.ceil(radius))
  const sigma = Math.max(radius / 2, 0.01)
  const k = new Float32Array(n * 2 + 1)
  let sum = 0
  for (let i = -n; i <= n; i++) sum += k[i + n] = Math.exp(-(i * i) / (2 * sigma * sigma))
  for (let i = 0; i < k.length; i++) k[i] /= sum
  return k
}

function convolve(src: Float32Array, W: number, H: number, k: Float32Array, horizontal: boolean): Float32Array {
  const out = new Float32Array(src.length)
  const n = (k.length - 1) / 2
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let j = -n; j <= n; j++) {
        const sx = horizontal ? x + j : x
        const sy = horizontal ? y : y + j
        if (sx < 0 || sy < 0 || sx >= W || sy >= H) continue
        const s = (sy * W + sx) * 4
        const w = k[j + n]
        r += src[s] * w; g += src[s + 1] * w; b += src[s + 2] * w; a += src[s + 3] * w
      }
      const o = (y * W + x) * 4
      out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = a
    }
  }
  return out
}

/** Averages samples along the line from each pixel towards the centre. */
function zoomBlur(src: Float32Array, W: number, H: number, strength: number): Float32Array {
  const out = new Float32Array(src.length)
  const cx = (W - 1) / 2
  const cy = (H - 1) / 2
  const N = 16
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let i = 0; i < N; i++) {
        const s = 1 - (strength * i) / (N - 1)
        const sx = Math.round(cx + (x - cx) * s)
        const sy = Math.round(cy + (y - cy) * s)
        const p = (sy * W + sx) * 4
        r += src[p]; g += src[p + 1]; b += src[p + 2]; a += src[p + 3]
      }
      const o = (y * W + x) * 4
      out[o] = r / N; out[o + 1] = g / N; out[o + 2] = b / N; out[o + 3] = a / N
    }
  }
  return out
}

/** Applies a colour adjustment (-100…100) in place; alpha is untouched. */
export function adjustPixels(img: { data: Uint8ClampedArray }, type: AdjustType, amount: number) {
  if (amount === 0) return
  const d = img.data
  const t = amount / 100
  const contrast = Math.tan(((Math.max(-0.99, Math.min(0.99, t)) + 1) * Math.PI) / 4)
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], g = d[i + 1], b = d[i + 2]
    if (type === 'brightness') {
      r += t * 255; g += t * 255; b += t * 255
    } else if (type === 'contrast') {
      r = (r - 128) * contrast + 128; g = (g - 128) * contrast + 128; b = (b - 128) * contrast + 128
    } else if (type === 'saturation') {
      const l = 0.299 * r + 0.587 * g + 0.114 * b
      const f = 1 + t
      r = l + (r - l) * f; g = l + (g - l) * f; b = l + (b - l) * f
    } else {
      // Hue: rotate the colour about the grey axis by up to ±180°.
      const a = t * Math.PI
      const cos = Math.cos(a), sin = Math.sin(a)
      const nr = r * (0.213 + cos * 0.787 - sin * 0.213) + g * (0.715 - cos * 0.715 - sin * 0.715) + b * (0.072 - cos * 0.072 + sin * 0.928)
      const ng = r * (0.213 - cos * 0.213 + sin * 0.143) + g * (0.715 + cos * 0.285 + sin * 0.14) + b * (0.072 - cos * 0.072 - sin * 0.283)
      const nb = r * (0.213 - cos * 0.213 - sin * 0.787) + g * (0.715 - cos * 0.715 + sin * 0.715) + b * (0.072 + cos * 0.928 + sin * 0.072)
      r = nr; g = ng; b = nb
    }
    d[i] = r; d[i + 1] = g; d[i + 2] = b
  }
}

/** Parses `#rrggbb[aa]` (falls back to opaque black). */
function parseColor(hex: string) {
  const m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(hex)
  const n = m ? parseInt(m[1], 16) : 0
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: m && m[2] ? parseInt(m[2], 16) / 255 : 1 }
}

/** Square max-filter along one axis (grows the lit area by `r` px). */
function dilate(a: Float32Array, W: number, H: number, r: number, horizontal: boolean): Float32Array {
  const out = new Float32Array(a.length)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let m = 0
      for (let j = -r; j <= r; j++) {
        const sx = horizontal ? x + j : x
        const sy = horizontal ? y : y + j
        if (sx >= 0 && sy >= 0 && sx < W && sy < H) m = Math.max(m, a[sy * W + sx])
      }
      out[y * W + x] = m
    }
  }
  return out
}

/** Draws a drop shadow behind, or an inner shadow inside, the pixels (in place; straight alpha). */
export function shadowPixels(img: { data: Uint8ClampedArray; width: number; height: number }, e: Omit<ShadowEffect, 'id' | 'type'>) {
  const { data, width: W, height: H } = img
  const col = parseColor(e.color)
  const spread = Math.max(0, Math.round(e.spread))
  const ox = Math.round(e.x)
  const oy = Math.round(e.y)
  // Inner shadows come from outside the shape, so the work area needs a margin that counts as "outside".
  const m = e.inner ? spread + Math.ceil(e.blur) + Math.max(Math.abs(ox), Math.abs(oy)) + 1 : 0
  const WW = W + m * 2
  const HH = H + m * 2
  let mask: Float32Array = new Float32Array(WW * HH)
  for (let y = 0; y < HH; y++) {
    for (let x = 0; x < WW; x++) {
      const inside = x >= m && y >= m && x < m + W && y < m + H
      const a = inside ? data[((y - m) * W + (x - m)) * 4 + 3] / 255 : 0
      mask[y * WW + x] = e.inner ? 1 - a : a
    }
  }
  if (spread > 0) mask = dilate(dilate(mask, WW, HH, spread, true), WW, HH, spread, false)
  // Offset, then blur (the blur reuses the 4-channel convolution with the mask in the alpha channel).
  let four: Float32Array = new Float32Array(WW * HH * 4)
  for (let y = 0; y < HH; y++) {
    for (let x = 0; x < WW; x++) {
      const sx = x - ox
      const sy = y - oy
      // Beyond the work area the mask keeps its edge value (outside for inner shadows, empty for outer).
      const v = sx >= 0 && sy >= 0 && sx < WW && sy < HH ? mask[sy * WW + sx] : e.inner ? 1 : 0
      four[(y * WW + x) * 4 + 3] = v
    }
  }
  if (e.blur > 0) {
    const k = gaussianKernel(e.blur)
    four = convolve(convolve(four, WW, HH, k, true), WW, HH, k, false)
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4
      const s = four[((y + m) * WW + (x + m)) * 4 + 3] * col.a
      const ac = data[i + 3] / 255
      const pr = (data[i] * ac), pg = (data[i + 1] * ac), pb = (data[i + 2] * ac)
      let a: number, r: number, g: number, b: number
      if (e.inner) {
        const k = s * ac // clipped to the shape
        a = ac
        r = col.r * k + pr * (1 - s)
        g = col.g * k + pg * (1 - s)
        b = col.b * k + pb * (1 - s)
      } else {
        a = ac + s * (1 - ac)
        r = pr + col.r * s * (1 - ac)
        g = pg + col.g * s * (1 - ac)
        b = pb + col.b * s * (1 - ac)
      }
      const f = a > 0 ? 1 / a : 0
      data[i] = r * f
      data[i + 1] = g * f
      data[i + 2] = b * f
      data[i + 3] = a * 255
    }
  }
}

/**
 * The structuring element shaped like the line join, as one centred run per row: entry `dy + n` is the half-width
 * of row `dy` (-1 = the row is empty).
 */
function joinRows(r: number, join: BorderJoin): number[] {
  const n = Math.ceil(r)
  return Array.from({ length: n * 2 + 1 }, (_, i) => {
    const dy = i - n
    let dx = n
    while (dx >= 0 && !(join === 'miter' ? true : join === 'round' ? dx * dx + dy * dy <= r * r : dx + Math.abs(dy) <= r * 1.5)) dx--
    return dx
  })
}

/**
 * Max (grow) or min of every window of `2r + 1` samples along one line of `src`, outside counting as 0. Costs the
 * same for any `r` (van Herk / Gil-Werman): each window is a block's suffix joined with the next block's prefix.
 */
function slide(src: Float32Array, dst: Float32Array, start: number, step: number, n: number, r: number, grow: boolean) {
  const k = r * 2 + 1
  const len = n + r * 2
  const line = new Float32Array(len)
  for (let i = 0; i < n; i++) line[i + r] = src[start + i * step]
  const pick = grow ? Math.max : Math.min
  const pre = new Float32Array(len)
  const suf = new Float32Array(len)
  for (let i = 0; i < len; i++) pre[i] = i % k === 0 ? line[i] : pick(pre[i - 1], line[i])
  for (let i = len - 1; i >= 0; i--) suf[i] = i === len - 1 || i % k === k - 1 ? line[i] : pick(suf[i + 1], line[i])
  for (let i = 0; i < n; i++) dst[start + i * step] = pick(suf[i], pre[i + k - 1])
}

/** Grows (max) or shrinks (min) a mask by the element; outside the image counts as empty. */
function morph(a: Float32Array, W: number, H: number, rows: number[], grow: boolean): Float32Array {
  const n = (rows.length - 1) / 2
  const out = new Float32Array(a.length)
  const horizontal = (hw: number) => {
    const t = new Float32Array(a.length)
    for (let y = 0; y < H; y++) slide(a, t, y * W, 1, W, hw, grow)
    return t
  }
  // A square (every row the same) splits into a horizontal pass and a vertical one.
  if (rows.every((hw) => hw === n)) {
    const t = horizontal(n)
    for (let x = 0; x < W; x++) slide(t, out, x, W, H, n, grow)
    return out
  }
  if (!grow) out.fill(1)
  const passes = new Map<number, Float32Array>()
  for (let dy = -n; dy <= n; dy++) {
    const hw = rows[dy + n]
    if (hw < 0) continue
    let t = passes.get(hw)
    if (!t) passes.set(hw, (t = horizontal(hw)))
    for (let y = 0; y < H; y++) {
      const sy = y + dy
      for (let x = 0; x < W; x++) {
        const s = sy < 0 || sy >= H ? 0 : t[sy * W + x]
        const i = y * W + x
        if (grow ? s > out[i] : s < out[i]) out[i] = s
      }
    }
  }
  return out
}

/**
 * Text border: strokes the outline of the pixels' shape (not the layer box) in place. Line joins set the
 * corner shape (miter = square, round, bevel = cut); ends and dashes don't apply to filled shapes.
 */
export function outlinePixels(img: { data: Uint8ClampedArray; width: number; height: number }, e: BorderEffect) {
  const { data, width: W, height: H } = img
  const col = parseColor(e.color)
  const alpha = new Float32Array(W * H)
  for (let i = 0; i < W * H; i++) alpha[i] = data[i * 4 + 3] / 255
  const w = Math.max(0, e.width)
  const grow = e.position === 'outside' ? w : e.position === 'center' ? Math.ceil(w / 2) : 0
  const shrink = e.position === 'inside' ? w : e.position === 'center' ? Math.floor(w / 2) : 0
  const dil = grow > 0 ? morph(alpha, W, H, joinRows(grow, e.join), true) : alpha
  const ero = shrink > 0 ? morph(alpha, W, H, joinRows(shrink, e.join), false) : alpha
  for (let i = 0; i < W * H; i++) {
    const ring = (dil[i] - ero[i]) * col.a
    if (ring <= 0) continue
    const p = i * 4
    const ac = alpha[i]
    const a = ring + ac * (1 - ring)
    const f = a > 0 ? 1 / a : 0
    data[p] = (col.r * ring + data[p] * ac * (1 - ring)) * f
    data[p + 1] = (col.g * ring + data[p + 1] * ac * (1 - ring)) * f
    data[p + 2] = (col.b * ring + data[p + 2] * ac * (1 - ring)) * f
    data[p + 3] = a * 255
  }
}

function strokeBorder(ctx: CanvasRenderingContext2D, e: BorderEffect, x: number, y: number, w: number, h: number) {
  const inset = e.position === 'inside' ? e.width / 2 : e.position === 'outside' ? -e.width / 2 : 0
  ctx.save()
  ctx.strokeStyle = e.color
  ctx.lineWidth = e.width
  ctx.lineCap = e.cap
  ctx.lineJoin = e.join
  ctx.setLineDash(e.dash > 0 ? [e.dash, e.gap] : [])
  ctx.strokeRect(x + inset, y + inset, w - inset * 2, h - inset * 2)
  ctx.restore()
}

interface Stage {
  effect: Effect
  canvas: HTMLCanvasElement
  /** Padding around the layer box on this canvas. */
  pad: number
}

/** The effect results computed for one source bitmap + size/flip, one stage per active effect. */
interface Chain {
  w: number
  h: number
  flipX: boolean
  flipY: boolean
  textOutline: boolean
  base: HTMLCanvasElement
  stages: Stage[]
}

const MAX_CHAINS_PER_CANVAS = 4
/** Layer bitmaps are never drawn into after creation, so results can be cached against the canvas itself. */
const chains = new WeakMap<HTMLCanvasElement, Chain[]>()

const newCanvas = (w: number, h: number) => {
  const c = document.createElement('canvas')
  c.width = Math.max(1, w)
  c.height = Math.max(1, h)
  return c
}

type PixelRegion = { x: number; y: number; w: number; h: number }

/** Runs a pixel-based effect in place; `pad` is where the layer box starts (grids and noise are anchored there). */
function processPixels(e: Effect, img: ImageData, pad: number, region: PixelRegion) {
  switch (e.type) {
    case 'border': return outlinePixels(img, e)
    case 'shadow': return shadowPixels(img, e)
    case 'blur': return blurPixels(img, e.mode, e.amount)
    case 'pixelate': return pixelatePixels(img, e.amount, pad, pad, region)
    case 'posterize': return posterizePixels(img, e.amount)
    case 'dither': return ditherPixels(img, e.mode, e.amount, pad, pad)
    case 'invert': return invertPixels(img)
    case 'replaceColor': return replaceColorPixels(img, e.from, e.to, e.amount)
    case 'chromaKey': return chromaKeyPixels(img, e.color, e.amount, e.softness, e.spill)
    case 'grayscale': return grayscalePixels(img, e.amount)
    case 'noise': return noisePixels(img, e.amount, e.mono, pad, pad)
    case 'sharpen': return sharpenPixels(img, e.amount)
    case 'crop': case 'skew': case 'distort': return
    default: return adjustPixels(img, e.type, e.amount)
  }
}

/** Applies one effect on a copy of `input` (padded from `inPad` to the effect's own padding). */
function applyEffect(e: Effect, input: HTMLCanvasElement, inPad: number, w: number, h: number, textOutline: boolean, box: CropRect = FULL_CROP): Stage {
  const pad = inPad + effectPadding(e, w + inPad * 2, h + inPad * 2)
  const canvas = newCanvas(Math.round(w) + pad * 2, Math.round(h) + pad * 2)
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  if (e.type === 'skew') {
    const c = pad + w / 2
    const d = pad + h / 2
    ctx.translate(c, d)
    ctx.transform(1, skewTan(e.y), skewTan(e.x), 1, 0, 0)
    ctx.translate(-c, -d)
  }
  if (e.type === 'distort') {
    // Only the layer box is warped (earlier padding is left behind), and it comes out filling the box.
    const W = Math.max(1, Math.round(w))
    const H = Math.max(1, Math.round(h))
    const src = input.getContext('2d')!.getImageData(inPad, inPad, W, H)
    const out = ctx.createImageData(W, H)
    warpPixels(src.data, out.data, W, H, e.points)
    ctx.putImageData(out, pad, pad)
    return { effect: e, canvas, pad }
  }
  ctx.drawImage(input, pad - inPad, pad - inPad)
  if (e.type === 'skew') ctx.setTransform(1, 0, 0, 1, 0, 0)
  else if (e.type === 'crop') {
    // Keep only the rectangle: everything else (including padding from earlier effects) goes transparent.
    ctx.globalCompositeOperation = 'destination-in'
    ctx.fillRect(Math.round(pad + e.x * w), Math.round(pad + e.y * h), Math.max(1, Math.round(e.w * w)), Math.max(1, Math.round(e.h * h)))
    ctx.globalCompositeOperation = 'source-over'
  } else if (e.type === 'border' && !textOutline) strokeBorder(ctx, e, pad + Math.round(box.x * w), pad + Math.round(box.y * h), Math.max(1, Math.round(box.w * w)), Math.max(1, Math.round(box.h * h)))
  else {
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
    processPixels(e, img, pad, {
      x: pad + Math.round(box.x * w), y: pad + Math.round(box.y * h),
      w: Math.max(1, Math.round(box.w * w)), h: Math.max(1, Math.round(box.h * h)),
    })
    ctx.putImageData(img, 0, 0)
  }
  return { effect: e, canvas, pad }
}

/**
 * The layer bitmap (scaled to w×h, flipped) with its effects applied, on a canvas padded by `pad` on every side
 * so blurs and outside borders have room. Returns null when no effect changes anything.
 *
 * Results are cached per effect stage (by effect object identity), so moving or rotating a layer costs nothing
 * and editing one effect only recomputes it and the ones below it.
 */
export function renderEffects(
  src: HTMLCanvasElement,
  w: number,
  h: number,
  flipX: boolean,
  flipY: boolean,
  effects: Effect[],
  /** Text layers: borders follow the glyph outlines instead of the layer box. */
  textOutline = false,
): { canvas: HTMLCanvasElement; pad: number } | null {
  const active = effects.filter(isActive)
  if (active.length === 0) return null

  const list = chains.get(src) ?? []
  chains.set(src, list)
  const sameParams = (c: Chain) => c.w === w && c.h === h && c.flipX === flipX && c.flipY === flipY && c.textOutline === textOutline
  // Reuse the cached chain that shares the longest run of identical effects.
  const prefixLen = (c: Chain) => {
    let n = 0
    while (n < c.stages.length && n < active.length && c.stages[n].effect === active[n]) n++
    return n
  }
  let chain: Chain | undefined
  let best = -1
  for (const c of list) {
    if (!sameParams(c)) continue
    const n = prefixLen(c)
    if (n > best) {
      best = n
      chain = c
    }
  }
  // A chain sharing no effects with this layer (e.g. a pasted copy) is left alone for its own layer.
  if (chain && best === 0 && chain.stages.length > 0) {
    chain = { ...chain, stages: [] }
  }
  if (!chain) {
    const base = newCanvas(Math.round(w), Math.round(h))
    const ctx = base.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    ctx.translate(w / 2, h / 2)
    ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1)
    ctx.drawImage(src, -w / 2, -h / 2, w, h)
    chain = { w, h, flipX, flipY, textOutline, base, stages: [] }
    best = 0
  }
  // Most recently used first; the oldest chains fall out.
  list.splice(0, list.length, chain, ...list.filter((c) => c !== chain).slice(0, MAX_CHAINS_PER_CANVAS - 1))

  chain.stages.length = Math.min(best, chain.stages.length)
  for (let k = chain.stages.length; k < active.length; k++) {
    const prev = k === 0 ? { canvas: chain.base, pad: 0 } : chain.stages[k - 1]
    // Borders follow the area left by the crops applied before them.
    let box: CropRect = FULL_CROP
    for (let j = 0; j < k; j++) {
      const c = active[j]
      // A distort fills the whole box again.
      if (c.type === 'distort') box = FULL_CROP
      if (c.type !== 'crop') continue
      const x0 = Math.max(box.x, c.x), y0 = Math.max(box.y, c.y)
      const x1 = Math.min(box.x + box.w, c.x + c.w), y1 = Math.min(box.y + box.h, c.y + c.h)
      box = { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) }
    }
    chain.stages.push(applyEffect(active[k], prev.canvas, prev.pad, w, h, textOutline, box))
  }
  const last = chain.stages[chain.stages.length - 1]
  return { canvas: last.canvas, pad: last.pad }
}
