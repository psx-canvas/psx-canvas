import { isActive, MAX_SKEW, skewTan, type Effect } from './effects'

/** Shear angles in degrees: `x` slides the picture horizontally (by row), `y` vertically (by column). */
export interface SkewAngles { x: number; y: number }
export const isNoSkew = (s: SkewAngles) => s.x === 0 && s.y === 0

const clampDeg = (d: number) => Math.max(-MAX_SKEW, Math.min(MAX_SKEW, d))
const atanDeg = (t: number) => clampDeg((Math.atan(t) * 180) / Math.PI)
const EPS = 1e-6

/** A rectangle in pixels relative to the layer box's centre (in the layer's own, unrotated axes). */
export interface Rect { x0: number; y0: number; x1: number; y1: number }

const clean = (v: number) => Math.round(v * 1e9) / 1e9

/** The smallest rectangle holding `r` sheared about the layer centre, grown outwards to whole pixels (unless `exact`). */
export function shearRect(r: Rect, s: SkewAngles, exact = false): Rect {
  const tx = skewTan(s.x)
  const ty = skewTan(s.y)
  const xs = [r.x0, r.x1].flatMap((x) => [r.y0, r.y1].map((y) => x + tx * y))
  const ys = [r.x0, r.x1].flatMap((x) => [r.y0, r.y1].map((y) => y + ty * x))
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  if (exact) return { x0, x1, y0, y1 }
  return { x0: Math.floor(x0 + EPS), x1: Math.ceil(x1 - EPS), y0: Math.floor(y0 + EPS), y1: Math.ceil(y1 - EPS) }
}

/**
 * The area a layer's crop and skew effects leave it with, applied in list order, as a rectangle around the layer
 * box's centre: a crop keeps its part of the layer box, a skew takes the bounds of what the shear makes of it, and a
 * distort fills the whole box again. Null when the area is left as the plain box. With `before`, only the effects ahead of that one count (the input of that effect).
 */
export function effectRect(l: { w: number; h: number; effects?: Effect[] }, before?: Effect, exact = false): Rect | null {
  const full: Rect = { x0: -l.w / 2, y0: -l.h / 2, x1: l.w / 2, y1: l.h / 2 }
  let r = full
  let changed = false
  for (const e of l.effects ?? []) {
    if (e === before) break
    if (!isActive(e)) continue
    if (e.type === 'crop') {
      const c = { x0: (e.x - 0.5) * l.w, y0: (e.y - 0.5) * l.h, x1: (e.x + e.w - 0.5) * l.w, y1: (e.y + e.h - 0.5) * l.h }
      r = { x0: Math.max(r.x0, c.x0), y0: Math.max(r.y0, c.y0), x1: Math.min(r.x1, c.x1), y1: Math.min(r.y1, c.y1) }
      r.x1 = Math.max(r.x0, r.x1)
      r.y1 = Math.max(r.y0, r.y1)
      changed = true
    } else if (e.type === 'skew') {
      r = shearRect(r, e, exact)
      changed = true
    } else if (e.type === 'distort') {
      r = full
      changed = false
    }
  }
  return changed ? { x0: clean(r.x0), y0: clean(r.y0), x1: clean(r.x1), y1: clean(r.y1) } : null
}

/**
 * The layer size (w, h) whose effect area is `bw`×`bh`: the inverse of `effectRect`'s size. The area is piecewise
 * linear in the size, so Newton steps converge in a few rounds; if they fail the layer is just scaled along.
 */
export function sizeForRect(effects: Effect[] | undefined, bw: number, bh: number, curW: number, curH: number): { w: number; h: number } {
  const size = (w: number, h: number) => {
    const r = effectRect({ w, h, effects }, undefined, true)
    return r ? { w: r.x1 - r.x0, h: r.y1 - r.y0 } : { w, h }
  }
  const cur = size(curW, curH)
  const proportional = () => ({ w: Math.max(1, Math.round((curW * bw) / Math.max(1, cur.w))), h: Math.max(1, Math.round((curH * bh) / Math.max(1, cur.h))) })
  let w = curW
  let h = curH
  for (let i = 0; i < 16; i++) {
    const f = size(w, h)
    const ew = bw - f.w
    const eh = bh - f.h
    if (Math.abs(ew) < 0.01 && Math.abs(eh) < 0.01) break
    const d = Math.max(1, Math.min(w, h) * 0.05)
    const fw = size(w + d, h)
    const fh = size(w, h + d)
    const a = (fw.w - f.w) / d, b = (fh.w - f.w) / d
    const c = (fw.h - f.h) / d, e = (fh.h - f.h) / d
    const det = a * e - b * c
    if (Math.abs(det) < 1e-3) return proportional()
    w = Math.max(1, w + (ew * e - b * eh) / det)
    h = Math.max(1, h + (a * eh - c * ew) / det)
    if (!Number.isFinite(w) || !Number.isFinite(h)) return proportional()
  }
  return { w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) }
}

/**
 * The shear that puts the grabbed handle (hx, hy) ∈ {-1,0,1}² of the rectangle `r` (the skew's input, around the layer
 * centre) under the pointer at (px, py), also from the centre in the layer's own axes. Edge handles slide their edge
 * along itself (one angle changes); corner handles set both. An edge lying on the shear's axis cannot move sideways,
 * so its angle stays. Angles are limited to ±MAX_SKEW.
 */
export function skewFromHandle(start: SkewAngles, hx: number, hy: number, px: number, py: number, r: Rect): SkewAngles {
  const at = (h: number, lo: number, hi: number) => (h < 0 ? lo : h > 0 ? hi : (lo + hi) / 2)
  const hxPos = at(hx, r.x0, r.x1)
  const hyPos = at(hy, r.y0, r.y1)
  // A point (x, y) moves to (x + tx·y, y + ty·x); at the handle that gives the pointer.
  const x = hy !== 0 && Math.abs(hyPos) >= 0.5 ? atanDeg((px - hxPos) / hyPos) : start.x
  const y = hx !== 0 && Math.abs(hxPos) >= 0.5 ? atanDeg((py - hyPos) / hxPos) : start.y
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }
}
