import type { ComponentType } from 'react'
import { renderEffects, type Effect } from './effects'
import { dominantColor } from './replaceColor'
import { effectRect, sizeForRect } from './skew'
import type { ShapeData } from './shapes'
import type { TextData } from './textLayer'
import { IconPhoto, IconScribble, IconShape, IconSquareLetterU, IconTypography } from '@tabler/icons-react'

/**
 * - `image`: an ordinary raster layer.
 * - `uv`: an image layer the app knows is a UV layout (used by later features).
 * - `text`: rasterised from `text`. `shape`: rasterised from `shape`.
 * - `drawing`: pencil strokes; pixels like an image, grown by `strokeLayer`.
 */
export type LayerKind = 'image' | 'uv' | 'text' | 'shape' | 'drawing'

export interface Layer {
  id: number
  name: string
  kind: LayerKind
  /** Pixel contents, placed at (x, y) in texture coordinates. */
  canvas: HTMLCanvasElement
  /** Top-left of the (unrotated) layer box, in texture coordinates. */
  x: number
  y: number
  /** Displayed size; the canvas is scaled to fit it. */
  w: number
  h: number
  /** Degrees, clockwise, about the layer's centre. */
  rotation: number
  flipX: boolean
  flipY: boolean
  visible: boolean
  /** Locked layers can't be picked on the canvas. */
  locked: boolean
  /** 0 (transparent) to 1 (opaque). */
  opacity: number
  /** Present on text layers; `canvas` is re-rendered from it. */
  text?: TextData
  /** Present on shape layers; `canvas` is re-rendered from it. */
  shape?: ShapeData
  /** Effects, applied top-down when the layer is drawn. */
  effects?: Effect[]
  /** The group this layer is nested in. A group's layers are always adjacent in `Project.layers`. */
  groupId?: number
}

/** A (single-level) folder of layers. Hiding or locking it applies to every layer inside. */
export interface Group {
  /** Shares the id space of layers, so ids never clash in the selection or UI keys. */
  id: number
  name: string
  visible: boolean
  locked: boolean
}

/** A change to apply to layers: one patch for all, or one computed per layer (null = leave that layer alone). */
export type LayerPatch = Partial<Layer> | ((l: Layer) => Partial<Layer> | null)

/** Every layer kind must have an icon. */
export const LAYER_ICONS: Record<LayerKind, ComponentType<{ size?: number; stroke?: number }>> = {
  image: IconPhoto,
  uv: IconSquareLetterU,
  text: IconTypography,
  shape: IconShape,
  drawing: IconScribble,
}

let nextLayerId = 1
export const newLayerId = () => nextLayerId++

const rad = (deg: number) => (deg * Math.PI) / 180

/**
 * A cropped or skewed layer behaves as if it were only the area its crop and skew effects leave it (see `effectRect`):
 * this returns the layer with its box (x, y, w, h) swapped for that area, still turned by the same rotation. Layers
 * with neither are returned as they are. The result is for geometry only (hit-testing, outlines, snapping, the panel's
 * numbers): never draw it.
 */
export function cropBox(l: Layer): Layer {
  const r = effectRect(l)
  if (!r) return l
  const a = rad(l.rotation)
  const ox = (r.x0 + r.x1) / 2
  const oy = (r.y0 + r.y1) / 2
  const cx = l.x + l.w / 2 + ox * Math.cos(a) - oy * Math.sin(a)
  const cy = l.y + l.h / 2 + ox * Math.sin(a) + oy * Math.cos(a)
  const w = r.x1 - r.x0
  const h = r.y1 - r.y0
  return { ...l, x: cx - w / 2, y: cy - h / 2, w, h }
}

/**
 * The inverse of `cropBox`: the real box (and rotation) of layer `l` for a wanted box `v` of its crop/skew area. The
 * whole picture scales with it; the crop and skew themselves stay as they are.
 */
export function fromCropBox(l: Layer, v: { x: number; y: number; w: number; h: number; rotation?: number }): Pick<Layer, 'x' | 'y' | 'w' | 'h' | 'rotation'> {
  const rotation = v.rotation ?? l.rotation
  if (!effectRect(l)) return { x: v.x, y: v.y, w: v.w, h: v.h, rotation }
  const { w, h } = sizeForRect(l.effects, v.w, v.h, l.w, l.h)
  const r = effectRect({ w, h, effects: l.effects })!
  const a = rad(rotation)
  const ox = (r.x0 + r.x1) / 2
  const oy = (r.y0 + r.y1) / 2
  const cx = v.x + v.w / 2 - (ox * Math.cos(a) - oy * Math.sin(a))
  const cy = v.y + v.h / 2 - (ox * Math.sin(a) + oy * Math.cos(a))
  return { x: cx - w / 2, y: cy - h / 2, w, h, rotation }
}

/** Whether the layer is a line shape: it has no area, only the stroke between its two ends. */
export const isLine = (l: Layer) => l.kind === 'shape' && l.shape?.kind === 'line'

/** Size (width and length) of a line's arrowhead for a given stroke thickness. */
export const arrowSize = (thickness: number) => Math.max(8, thickness * 4)

/** How thick a line's box must be: the stroke, or its arrowheads when it has any. */
export function lineExtent(s?: { thickness: number; startArrow?: string; endArrow?: string }): number {
  const t = s?.thickness ?? 1
  const has = (h?: string) => !!h && h !== 'none'
  return Math.ceil(has(s?.startArrow) || has(s?.endArrow) ? Math.max(t, arrowSize(t)) : t)
}

/** Endpoints of a line inside its w×h box; a box no thicker than the stroke gives a straight horizontal/vertical line. */
export function lineEnds(w: number, h: number, thickness: number): [{ x: number; y: number }, { x: number; y: number }] {
  if (h <= thickness) return [{ x: 0, y: h / 2 }, { x: w, y: h / 2 }]
  if (w <= thickness) return [{ x: w / 2, y: 0 }, { x: w / 2, y: h }]
  return [{ x: 0, y: 0 }, { x: w, y: h }]
}

/** A line layer's two ends in texture coordinates (flips and rotation applied). */
export function lineEndpoints(l: Layer): { x: number; y: number }[] {
  const a = rad(l.rotation)
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  return lineEnds(l.w, l.h, lineExtent(l.shape)).map((p) => {
    const lx = (p.x - l.w / 2) * (l.flipX ? -1 : 1)
    const ly = (p.y - l.h / 2) * (l.flipY ? -1 : 1)
    return { x: l.x + l.w / 2 + lx * cos - ly * sin, y: l.y + l.h / 2 + lx * sin + ly * cos }
  })
}

function distToSegment(px: number, py: number, a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / len2)) : 0
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy))
}

/**
 * Whether a point in texture coordinates lies inside the (rotated) layer box. A line is only hit along its stroke,
 * within half its thickness or `tolerance` (texture px), whichever is larger.
 */
export function layerContains(l: Layer, tx: number, ty: number, tolerance = 0) {
  if (isLine(l)) {
    const [a, b] = lineEndpoints(l)
    return distToSegment(tx, ty, a, b) <= Math.max(l.shape!.thickness / 2, tolerance)
  }
  l = cropBox(l)
  const a = -rad(l.rotation)
  const dx = tx - (l.x + l.w / 2)
  const dy = ty - (l.y + l.h / 2)
  const lx = dx * Math.cos(a) - dy * Math.sin(a)
  const ly = dx * Math.sin(a) + dy * Math.cos(a)
  return Math.abs(lx) <= l.w / 2 && Math.abs(ly) <= l.h / 2
}

/** Axis-aligned bounding box of the rotated layer. */
export function layerExtent(l: Layer) {
  l = cropBox(l)
  const c = Math.abs(Math.cos(rad(l.rotation)))
  const s = Math.abs(Math.sin(rad(l.rotation)))
  return { cx: l.x + l.w / 2, cy: l.y + l.h / 2, w: l.w * c + l.h * s, h: l.w * s + l.h * c }
}

/** Axis-aligned bounding box around several layers, shaped like `layerExtent`. */
export function layersExtent(ls: Layer[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const l of ls) {
    const e = layerExtent(l)
    x0 = Math.min(x0, e.cx - e.w / 2)
    y0 = Math.min(y0, e.cy - e.h / 2)
    x1 = Math.max(x1, e.cx + e.w / 2)
    y1 = Math.max(y1, e.cy + e.h / 2)
  }
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 }
}

/** Whether the (rotated) layer box overlaps the axis-aligned rectangle (texture coordinates, any corner order). */
export function layerIntersectsRect(l: Layer, ax: number, ay: number, bx: number, by: number) {
  const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx)
  const y0 = Math.min(ay, by), y1 = Math.max(ay, by)
  if (isLine(l)) {
    // Clip the segment to the rectangle (Liang–Barsky): it is touched when any part survives.
    const [p, q] = lineEndpoints(l)
    let t0 = 0
    let t1 = 1
    const dx = q.x - p.x
    const dy = q.y - p.y
    for (const [d, dist] of [[-dx, p.x - x0], [dx, x1 - p.x], [-dy, p.y - y0], [dy, y1 - p.y]]) {
      if (d === 0) {
        if (dist < 0) return false
      } else {
        const t = dist / d
        if (d < 0) t0 = Math.max(t0, t)
        else t1 = Math.min(t1, t)
      }
    }
    return t0 <= t1
  }
  const e = layerExtent(l)
  l = cropBox(l) // its own axes and size: the kept area's
  // Separating-axis test: first the world axes (layer's bounding box)...
  if (e.cx + e.w / 2 < x0 || e.cx - e.w / 2 > x1 || e.cy + e.h / 2 < y0 || e.cy - e.h / 2 > y1) return false
  // ...then the layer's own axes, with the rectangle's corners expressed in the layer's frame.
  const a = -rad(l.rotation)
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  const pts = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => {
    const dx = x - e.cx
    const dy = y - e.cy
    return { x: dx * cos - dy * sin, y: dx * sin + dy * cos }
  })
  const xs = pts.map((p) => p.x)
  const ys = pts.map((p) => p.y)
  return !(Math.max(...xs) < -l.w / 2 || Math.min(...xs) > l.w / 2 || Math.max(...ys) < -l.h / 2 || Math.min(...ys) > l.h / 2)
}

/**
 * Whether any of the layer lies inside the w×h canvas (merely touching an edge doesn't count). Such a layer is only
 * shown inside the canvas; one completely outside it is shown in full on the workspace.
 */
export function overlapsCanvas(l: Layer, w: number, h: number) {
  const e = 1e-6
  return layerIntersectsRect(l, e, e, w - e, h - e)
}

/** `layerContains`, limited to the part of the layer that is shown on screen for a w×h canvas. */
export function shownContains(l: Layer, tx: number, ty: number, w: number, h: number, tolerance = 0) {
  if (!layerContains(l, tx, ty, tolerance)) return false
  return (tx >= 0 && ty >= 0 && tx <= w && ty <= h) || !overlapsCanvas(l, w, h)
}

/** `layerIntersectsRect`, limited to the part of the layer that is shown on screen for a w×h canvas. */
export function shownIntersectsRect(l: Layer, ax: number, ay: number, bx: number, by: number, w: number, h: number) {
  if (!overlapsCanvas(l, w, h)) return layerIntersectsRect(l, ax, ay, bx, by)
  const x0 = Math.max(0, Math.min(ax, bx)), x1 = Math.min(w, Math.max(ax, bx))
  const y0 = Math.max(0, Math.min(ay, by)), y1 = Math.min(h, Math.max(ay, by))
  return x0 <= x1 && y0 <= y1 && layerIntersectsRect(l, x0, y0, x1, y1)
}

/** The layer's effect-processed bitmap (cached inside `renderEffects`, independent of position/rotation/opacity). */
const withEffects = (l: Layer) =>
  l.effects?.length ? renderEffects(l.canvas, l.w, l.h, l.flipX, l.flipY, l.effects, l.kind === 'text' || l.kind === 'shape') : null

/**
 * The most common colour in the layers as they currently look (effects included, so a new effect at the end of the
 * list picks from what it will actually receive), or null when there is nothing but transparency.
 */
export function dominantLayerColor(layers: Layer[]): string | null {
  return dominantColor(
    layers.map((l) => {
      const c = withEffects(l)?.canvas ?? l.canvas
      return c.getContext('2d')!.getImageData(0, 0, c.width, c.height)
    }),
  )
}

/** A layer's effect bitmap at a given size, kept to stand in for the real thing while the layer is being resized. */
export interface EffectSnapshot {
  canvas: HTMLCanvasElement
  pad: number
  /** The layer box the bitmap was made for. */
  w: number
  h: number
  flipX: boolean
  flipY: boolean
}

/** Captures the layer's current effect result (null when it has no visible effects). */
export function effectSnapshot(l: Layer): EffectSnapshot | null {
  const fx = withEffects(l)
  return fx && { canvas: fx.canvas, pad: fx.pad, w: l.w, h: l.h, flipX: l.flipX, flipY: l.flipY }
}

/**
 * Draws the layer with its transform and effects applied. With a `stale` snapshot (taken before a resize began)
 * its effect bitmap is stretched to the new size instead of re-running the effects on every frame.
 */
export function drawLayer(ctx: CanvasRenderingContext2D, l: Layer, stale?: EffectSnapshot | null) {
  ctx.save()
  ctx.globalAlpha = l.opacity
  ctx.translate(l.x + l.w / 2, l.y + l.h / 2)
  ctx.rotate(rad(l.rotation))
  if (stale && l.effects?.length && stale.flipX === l.flipX && stale.flipY === l.flipY) {
    const sx = l.w / stale.w
    const sy = l.h / stale.h
    ctx.drawImage(stale.canvas, -l.w / 2 - stale.pad * sx, -l.h / 2 - stale.pad * sy, stale.canvas.width * sx, stale.canvas.height * sy)
    ctx.restore()
    return
  }
  const fx = withEffects(l)
  if (fx) {
    ctx.drawImage(fx.canvas, -l.w / 2 - fx.pad, -l.h / 2 - fx.pad)
  } else {
    ctx.scale(l.flipX ? -1 : 1, l.flipY ? -1 : 1)
    ctx.drawImage(l.canvas, -l.w / 2, -l.h / 2, l.w, l.h)
  }
  ctx.restore()
}

/**
 * Resizes by dragging the handle at (hx, hy) ∈ {-1,0,1}² (e.g. (1,1) = bottom-right corner,
 * (0,-1) = top edge) to texture point (tx, ty). The opposite corner/edge stays put, rotation included.
 * With `keep`, the aspect ratio is preserved (edges scale the other axis about its centre line).
 */
export function resizeLayer(start: Layer, hx: number, hy: number, tx: number, ty: number, keep: boolean): Pick<Layer, 'x' | 'y' | 'w' | 'h'> {
  const v = cropBox(start)
  const r = resizeBox(v, hx, hy, tx, ty, keep)
  if (v === start) return r
  const { x, y, w, h } = fromCropBox(start, r)
  return { x, y, w, h }
}

function resizeBox(
  start: Layer,
  hx: number,
  hy: number,
  tx: number,
  ty: number,
  keep: boolean,
): Pick<Layer, 'x' | 'y' | 'w' | 'h'> {
  const a = rad(start.rotation)
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  const c0 = { x: start.x + start.w / 2, y: start.y + start.h / 2 }
  // Pointer in the layer's unrotated frame, relative to its original centre.
  const dx = tx - c0.x
  const dy = ty - c0.y
  const lx = dx * cos + dy * sin
  const ly = -dx * sin + dy * cos

  let w = hx !== 0 ? hx * lx + start.w / 2 : start.w
  let h = hy !== 0 ? hy * ly + start.h / 2 : start.h
  if (keep) {
    const sw = w / start.w
    const sh = h / start.h
    const s = hx === 0 ? sh : hy === 0 ? sw : Math.max(sw, sh)
    const k = Math.max(s, 1 / start.w, 1 / start.h)
    w = start.w * k
    h = start.h * k
  }
  w = Math.max(1, Math.round(w))
  h = Math.max(1, Math.round(h))

  // The anchor (opposite handle) keeps its texture position; the new centre sits half a size from it.
  const ax = -hx * (start.w / 2)
  const ay = -hy * (start.h / 2)
  const anchor = { x: c0.x + ax * cos - ay * sin, y: c0.y + ax * sin + ay * cos }
  const ox = (hx * w) / 2
  const oy = (hy * h) / 2
  const cx = anchor.x + ox * cos - oy * sin
  const cy = anchor.y + ox * sin + oy * cos
  return { x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w, h }
}

/** Layers in paint order (bottom first). In crop mode the layer being cropped is painted last so nothing covers it. */
export const paintOrder = (layers: Layer[], cropId?: number): Layer[] => {
  const order = [...layers].reverse()
  const i = order.findIndex((l) => l.id === cropId)
  return i < 0 ? order : [...order.slice(0, i), ...order.slice(i + 1), order[i]]
}
