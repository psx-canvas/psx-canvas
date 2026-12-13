import { parseHex } from './color'
import { layerExtent, newLayerId, type Layer } from './layers'
import { forgetPng } from './pngCache'

export interface Pt {
  x: number
  y: number
}

export interface PencilSettings {
  /** `#rrggbb` / `#rrggbbaa`. */
  color: string
  /** Stroke width in texture px. */
  width: number
}

export const DEFAULT_PENCIL: PencilSettings = { color: '#979797', width: 1 }
export const MAX_PENCIL_WIDTH = 64

export interface EraserSettings {
  /** Side of the square eraser in texture px. */
  size: number
}

export const DEFAULT_ERASER: EraserSettings = { size: 1 }
export const MAX_ERASER_SIZE = 64

/** Top-left texture pixel and side of the square a brush/eraser of `size` covers when pointing at pixel (x, y). */
export const brushFootprint = (x: number, y: number, size: number) => brush({ x, y }, size)

/** Every integer pixel on the line between two integer points (Bresenham), both ends included. */
export function linePixels(a: Pt, b: Pt): Pt[] {
  const out: Pt[] = []
  let x = Math.round(a.x)
  let y = Math.round(a.y)
  const x1 = Math.round(b.x)
  const y1 = Math.round(b.y)
  const dx = Math.abs(x1 - x)
  const dy = -Math.abs(y1 - y)
  const sx = x < x1 ? 1 : -1
  const sy = y < y1 ? 1 : -1
  let err = dx + dy
  for (;;) {
    out.push({ x, y })
    if (x === x1 && y === y1) break
    const e2 = 2 * err
    if (e2 >= dy) {
      err += dy
      x += sx
    }
    if (e2 <= dx) {
      err += dx
      y += sy
    }
  }
  return out
}

/** The square brush footprint of a stroke point: its top-left pixel and size. */
const brush = (p: Pt, width: number) => {
  const w = Math.max(1, Math.round(width))
  return { x: Math.round(p.x) - Math.floor(w / 2), y: Math.round(p.y) - Math.floor(w / 2), w }
}

/** A drawing layer with no pixels yet (a 0×0 bitmap): the first stroke gives it its size. */
export const makeDrawingLayer = (): Layer => ({
  id: newLayerId(),
  name: 'Drawing',
  kind: 'drawing',
  canvas: Object.assign(document.createElement('canvas'), { width: 0, height: 0 }),
  x: 0,
  y: 0,
  w: 1,
  h: 1,
  rotation: 0,
  flipX: false,
  flipY: false,
  visible: true,
  locked: false,
  opacity: 1,
})

/** Whether a layer can be extended with the pencil: a drawing the canvas can currently pick. */
export const canDrawOn = (l: Layer | undefined): l is Layer => !!l && l.kind === 'drawing' && l.visible && !l.locked

/** The pixel rectangle a stroke covers (brush included). */
function strokeBounds(pixels: Pt[], width: number) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const p of pixels) {
    const b = brush(p, width)
    x0 = Math.min(x0, b.x)
    y0 = Math.min(y0, b.y)
    x1 = Math.max(x1, b.x + b.w)
    y1 = Math.max(y1, b.y + b.w)
  }
  return { x0, y0, x1, y1 }
}

const paint = (ctx: CanvasRenderingContext2D, pixels: Pt[], pencil: PencilSettings, ox: number, oy: number, erase: boolean) => {
  ctx.fillStyle = pencil.color
  for (const p of pixels) {
    const b = brush(p, pencil.width)
    if (erase) ctx.clearRect(b.x - ox, b.y - oy, b.w, b.w)
    else ctx.fillRect(b.x - ox, b.y - oy, b.w, b.w)
  }
}

/** Draws a layer, with its rotation, flips and scale applied, into a context whose origin is texture pixel (ox, oy). */
function flattenInto(ctx: CanvasRenderingContext2D, layer: Layer, ox: number, oy: number) {
  ctx.translate(-ox, -oy)
  ctx.translate(layer.x + layer.w / 2, layer.y + layer.h / 2)
  ctx.rotate((layer.rotation * Math.PI) / 180)
  ctx.scale(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1)
  ctx.drawImage(layer.canvas, -layer.w / 2, -layer.h / 2, layer.w, layer.h)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}

/** Whether a layer's bitmap is its box 1:1 and upright, so stroke pixels map straight onto it. */
const isUpright = (l: Layer) => l.rotation === 0 && !l.flipX && !l.flipY && l.w === l.canvas.width && l.h === l.canvas.height

/**
 * Returns the layer with a pencil stroke along `from → to` added (`from` = `to` paints a single dot).
 * Pixels are painted as crisp squares. The layer's bitmap grows to take in the stroke; a rotated, flipped
 * or scaled drawing is first flattened to an upright 1:1 bitmap (a new canvas: layers stay immutable).
 * A layer that hasn't been drawn on yet (empty bitmap) is simply replaced by the stroke's bounds.
 *
 * `owned` is a bitmap the caller made during the current gesture and nobody else has seen (the result of an
 * earlier call). When the stroke fits inside it, only the new segment is painted onto it, in place, instead of
 * copying the whole bitmap. That is skipped for layers with effects, whose results are cached per bitmap.
 *
 * With `erase`, the stroke clears pixels (`pencil.width` is the eraser size, the colour is ignored) instead of
 * painting them; the layer never grows, and a layer without pixels is returned as is.
 */
export function strokeLayer(layer: Layer, from: Pt, to: Pt, pencil: PencilSettings, owned?: HTMLCanvasElement, erase = false): Layer {
  const blank = layer.canvas.width === 0 || layer.canvas.height === 0
  if (erase && blank) return layer
  const pixels = linePixels(from, to)
  let { x0, y0, x1, y1 } = strokeBounds(pixels, pencil.width)
  const fits = erase || (x0 >= layer.x && y0 >= layer.y && x1 <= layer.x + layer.w && y1 <= layer.y + layer.h)
  if (owned && owned === layer.canvas && isUpright(layer) && !layer.effects?.length && fits) {
    paint(layer.canvas.getContext('2d')!, pixels, pencil, layer.x, layer.y, erase)
    forgetPng(layer.canvas)
    return { ...layer }
  }
  if (erase) {
    x0 = Infinity
    y0 = Infinity
    x1 = -Infinity
    y1 = -Infinity
  }
  if (!blank) {
    const e = layerExtent(layer)
    x0 = Math.min(x0, Math.floor(e.cx - e.w / 2))
    y0 = Math.min(y0, Math.floor(e.cy - e.h / 2))
    x1 = Math.max(x1, Math.ceil(e.cx + e.w / 2))
    y1 = Math.max(y1, Math.ceil(e.cy + e.h / 2))
  }
  const canvas = document.createElement('canvas')
  canvas.width = x1 - x0
  canvas.height = y1 - y0
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  if (!blank) {
    flattenInto(ctx, layer, x0, y0)
  }
  paint(ctx, pixels, pencil, x0, y0, erase)
  return { ...layer, canvas, x: x0, y: y0, w: canvas.width, h: canvas.height, rotation: 0, flipX: false, flipY: false }
}

/**
 * Flood fill (4-connected): recolours the run of pixels equal to the one at (x, y) with `rgba` (bytes), in place.
 * Returns whether anything changed (false when the start is out of range or already that colour).
 */
export function floodFill(data: Uint8ClampedArray, w: number, h: number, x: number, y: number, rgba: [number, number, number, number], tolerance = 0): boolean {
  if (x < 0 || y < 0 || x >= w || y >= h) return false
  const at = (px: number, py: number) => (py * w + px) * 4
  const s = at(x, y)
  const target = [data[s], data[s + 1], data[s + 2], data[s + 3]]
  // Colours within `tolerance` per channel count as equal; so do any two (nearly) transparent pixels, whatever their
  // colour bytes say. Browsers that perturb canvas readbacks (anti-fingerprinting) would otherwise leave specks.
  const near = (i: number, c: ArrayLike<number>, o = 0) =>
    (data[i + 3] <= tolerance && c[o + 3] <= tolerance) ||
    (Math.abs(data[i] - c[o]) <= tolerance && Math.abs(data[i + 1] - c[o + 1]) <= tolerance && Math.abs(data[i + 2] - c[o + 2]) <= tolerance && Math.abs(data[i + 3] - c[o + 3]) <= tolerance)
  if (near(s, rgba)) return false
  const matches = (i: number) => near(i, target)
  const stack: number[] = [x, y]
  while (stack.length) {
    const py = stack.pop()!
    let px = stack.pop()!
    while (px > 0 && matches(at(px - 1, py))) px--
    let up = false
    let down = false
    for (; px < w && matches(at(px, py)); px++) {
      const i = at(px, py)
      data[i] = rgba[0]
      data[i + 1] = rgba[1]
      data[i + 2] = rgba[2]
      data[i + 3] = rgba[3]
      if (py > 0) {
        const m = matches(at(px, py - 1))
        if (m && !up) stack.push(px, py - 1)
        up = m
      }
      if (py < h - 1) {
        const m = matches(at(px, py + 1))
        if (m && !down) stack.push(px, py + 1)
        down = m
      }
    }
  }
  return true
}

/** Per-channel slack when matching colours in a bucket fill (15-bit PSX colours differ by 8+, so this never merges them). */
const FILL_TOLERANCE = 3

/**
 * Bucket fill on a drawing at texture pixel (x, y). The fillable area is the canvas plus the drawing's own extent,
 * so empty space inside the canvas can be filled; the drawing grows to hold the result and is then cropped to its
 * pixels. Returns `null` when nothing changes, else the new layer (`null` inside when nothing visible is left).
 */
export function fillLayer(layer: Layer, x: number, y: number, color: string, canvasW: number, canvasH: number): { layer: Layer | null } | null {
  const rgb = parseHex(color)
  if (!rgb) return null
  const blank = layer.canvas.width === 0 || layer.canvas.height === 0
  let x0 = 0, y0 = 0, x1 = canvasW, y1 = canvasH
  if (!blank) {
    const e = layerExtent(layer)
    x0 = Math.min(x0, Math.floor(e.cx - e.w / 2))
    y0 = Math.min(y0, Math.floor(e.cy - e.h / 2))
    x1 = Math.max(x1, Math.ceil(e.cx + e.w / 2))
    y1 = Math.max(y1, Math.ceil(e.cy + e.h / 2))
  }
  const canvas = document.createElement('canvas')
  canvas.width = x1 - x0
  canvas.height = y1 - y0
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  const box = { ...layer, canvas, x: x0, y: y0, w: canvas.width, h: canvas.height, rotation: 0, flipX: false, flipY: false }
  if (blank) {
    // Nothing to read back: all of the area is empty, so it all gets the colour (no readback to be perturbed either).
    if (x < x0 || y < y0 || x >= x1 || y >= y1 || rgb.a === 0) return null
    ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${rgb.a})`
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    return { layer: box }
  }
  flattenInto(ctx, layer, x0, y0)
  try {
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const bytes: [number, number, number, number] = [rgb.r, rgb.g, rgb.b, Math.round(rgb.a * 255)]
    if (!floodFill(img.data, canvas.width, canvas.height, x - x0, y - y0, bytes, FILL_TOLERANCE)) return null
    ctx.putImageData(img, 0, 0)
  } catch {
    return null // unreadable bitmap: leave the drawing alone
  }
  return { layer: trimDrawing(box) }
}

/**
 * The drawing cropped to the pixels that are left (any alpha), e.g. after erasing; `null` when nothing is left.
 * The same layer comes back when there is nothing to crop, or when the bitmap can't be read or isn't upright 1:1.
 */
export function trimDrawing(layer: Layer): Layer | null {
  const { width: w, height: h } = layer.canvas
  if (w === 0 || h === 0) return null
  if (!isUpright(layer)) return layer
  let data: Uint8ClampedArray
  try {
    data = layer.canvas.getContext('2d')!.getImageData(0, 0, w, h).data
  } catch {
    return layer
  }
  let x0 = w, y0 = h, x1 = -1, y1 = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] === 0) continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
  if (x1 < 0) return null
  if (x0 === 0 && y0 === 0 && x1 === w - 1 && y1 === h - 1) return layer
  const canvas = document.createElement('canvas')
  canvas.width = x1 - x0 + 1
  canvas.height = y1 - y0 + 1
  canvas.getContext('2d')!.drawImage(layer.canvas, x0, y0, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height)
  return { ...layer, canvas, x: layer.x + x0, y: layer.y + y0, w: canvas.width, h: canvas.height }
}

/** Whether two versions of a drawing look exactly the same (same box and every pixel), e.g. after painting over the same colour. */
export function sameDrawing(a: Layer, b: Layer): boolean {
  if (a.x !== b.x || a.y !== b.y || a.w !== b.w || a.h !== b.h || a.rotation !== b.rotation || a.flipX !== b.flipX || a.flipY !== b.flipY) return false
  if (a.canvas.width !== b.canvas.width || a.canvas.height !== b.canvas.height) return false
  if (a.canvas === b.canvas) return true
  try {
    const da = a.canvas.getContext('2d')!.getImageData(0, 0, a.canvas.width, a.canvas.height).data
    const db = b.canvas.getContext('2d')!.getImageData(0, 0, b.canvas.width, b.canvas.height).data
    if (da.length !== db.length) return false
    for (let i = 0; i < da.length; i++) if (da[i] !== db[i]) return false
    return true
  } catch {
    return false // unreadable: assume it changed, so nothing is lost
  }
}
