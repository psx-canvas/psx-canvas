import type { CropRect } from './effects'

/** Smallest crop side, in layer-box pixels. */
const MIN_SIDE = 1

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Resizes a crop rectangle (fractions of a `boxW`×`boxH` layer box) by dragging the handle (hx, hy) ∈ {-1,0,1}² to the
 * pointer at (px, py), also fractions of the box. The opposite side stays put and the rectangle stays inside the box.
 * With `keep` the rectangle keeps its aspect ratio (as pixels).
 */
export function resizeCrop(start: CropRect, hx: number, hy: number, px: number, py: number, keep: boolean, boxW: number, boxH: number): CropRect {
  const minW = Math.min(1, MIN_SIDE / boxW)
  const minH = Math.min(1, MIN_SIDE / boxH)
  let x0 = start.x, x1 = start.x + start.w
  let y0 = start.y, y1 = start.y + start.h
  if (hx < 0) x0 = clamp(px, 0, x1 - minW)
  if (hx > 0) x1 = clamp(px, x0 + minW, 1)
  if (hy < 0) y0 = clamp(py, 0, y1 - minH)
  if (hy > 0) y1 = clamp(py, y0 + minH, 1)

  if (keep) {
    const aspect = (start.w * boxW) / (start.h * boxH)
    // Largest size the anchored side(s) allow inside the box.
    const maxW = hx < 0 ? start.x + start.w : hx > 0 ? 1 - start.x : 2 * Math.min(start.x + start.w / 2, 1 - start.x - start.w / 2)
    const maxH = hy < 0 ? start.y + start.h : hy > 0 ? 1 - start.y : 2 * Math.min(start.y + start.h / 2, 1 - start.y - start.h / 2)
    let w = x1 - x0
    let h = y1 - y0
    // Pixel size the drag asks for; edges follow their one axis, corners the larger change.
    const sw = w / start.w
    const sh = h / start.h
    const s = hx === 0 ? sh : hy === 0 ? sw : Math.max(sw, sh)
    w = start.w * s
    h = start.h * s
    // Limit to the room available, then re-derive the other side from the aspect ratio.
    const k = Math.min(1, maxW / w, maxH / h)
    w = Math.max(minW, w * k)
    h = (w * boxW) / aspect / boxH
    if (h < minH) {
      h = minH
      w = (h * boxH * aspect) / boxW
    }
    if (hx < 0) x0 = x1 - w
    else if (hx > 0) x1 = x0 + w
    else {
      const c = start.x + start.w / 2
      x0 = c - w / 2
      x1 = c + w / 2
    }
    if (hy < 0) y0 = y1 - h
    else if (hy > 0) y1 = y0 + h
    else {
      const c = start.y + start.h / 2
      y0 = c - h / 2
      y1 = c + h / 2
    }
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/** Moves a crop rectangle by (dx, dy) box fractions, keeping it inside the box. */
export function moveCrop(start: CropRect, dx: number, dy: number): CropRect {
  return { ...start, x: clamp(start.x + dx, 0, 1 - start.w), y: clamp(start.y + dy, 0, 1 - start.h) }
}
