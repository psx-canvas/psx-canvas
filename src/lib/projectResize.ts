import { MAX_SIZE, MIN_SIZE } from './project'

export interface ProjectResize {
  width: number
  height: number
  /** How far the layers move so they stay put relative to the edge that stayed fixed (left/top handles). */
  shiftX: number
  shiftY: number
}

const clamp = (n: number) => Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(n)))

/**
 * Canvas size after dragging handle (hx, hy) (-1/0/1 per axis) by (dx, dy) texels from a `w`×`h` canvas.
 * The opposite edge stays fixed: dragging the left/top edge grows the canvas that way and shifts the layers.
 */
export function resizeProject(w: number, h: number, hx: number, hy: number, dx: number, dy: number, keep: boolean): ProjectResize {
  let nw = w + hx * dx
  let nh = h + hy * dy
  if (keep) {
    if (hx !== 0 && hy !== 0) {
      const s = Math.abs(nw / w - 1) >= Math.abs(nh / h - 1) ? nw / w : nh / h
      nw = w * s
      nh = h * s
    } else if (hx !== 0) nh = (nw * h) / w
    else nw = (nh * w) / h
  }
  const width = clamp(nw)
  const height = clamp(nh)
  return { width, height, shiftX: hx === -1 ? width - w : 0, shiftY: hy === -1 ? height - h : 0 }
}
