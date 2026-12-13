/**
 * Distort (perspective crop): four freely placed corners mark an area of the layer, which is then straightened so it
 * fills the whole layer box. Corners are fractions of that box.
 */
export interface Point { x: number; y: number }
/** Top-left, top-right, bottom-right, bottom-left. */
export type Quad = [Point, Point, Point, Point]

export const FULL_QUAD: Quad = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]

export const isFullQuad = (q: Quad) => q.every((p, i) => p.x === FULL_QUAD[i].x && p.y === FULL_QUAD[i].y)

export const sameQuad = (a: Quad, b: Quad) => a.every((p, i) => p.x === b[i].x && p.y === b[i].y)

/** Smallest turn (cross product of two sides) a corner may make before the quad counts as flat. */
const MIN_TURN = 1e-4

/** Whether `q` is four points forming a convex quad in corner order: the only shapes that can be straightened. */
export function isValidQuad(q: unknown): q is Quad {
  if (!Array.isArray(q) || q.length !== 4 || !q.every((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y))) return false
  return q.every((p: Point, i) => {
    const b = q[(i + 1) % 4] as Point
    const c = q[(i + 2) % 4] as Point
    return (b.x - p.x) * (c.y - b.y) - (b.y - p.y) * (c.x - b.x) > MIN_TURN
  })
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Corner indices moved by the handle (hx, hy) ∈ {-1,0,1}²: one for a corner, two for an edge. */
export function handleCorners(hx: number, hy: number): number[] {
  if (hy === 0) return hx < 0 ? [0, 3] : [1, 2]
  if (hx === 0) return hy < 0 ? [0, 1] : [3, 2]
  return [hy < 0 ? (hx < 0 ? 0 : 1) : hx < 0 ? 3 : 2]
}

/**
 * The quad after dragging the handle (hx, hy) by (dx, dy) box fractions from `start`. A corner moves alone; an edge
 * takes both its corners along. Corners stay inside the box. Null when that would fold the quad over itself.
 */
export function dragQuad(start: Quad, hx: number, hy: number, dx: number, dy: number): Quad | null {
  const moved = handleCorners(hx, hy)
  // Limit the shift as a whole, so an edge keeps its slope when one end reaches the box.
  const sx = clamp(dx, Math.max(...moved.map((i) => -start[i].x)), Math.min(...moved.map((i) => 1 - start[i].x)))
  const sy = clamp(dy, Math.max(...moved.map((i) => -start[i].y)), Math.min(...moved.map((i) => 1 - start[i].y)))
  const next = start.map((p, i) => (moved.includes(i) ? { x: clamp(p.x + sx, 0, 1), y: clamp(p.y + sy, 0, 1) } : p)) as Quad
  return isValidQuad(next) ? next : null
}

/** The perspective mapping that takes the unit square onto the quad (its corners in order). */
export function squareToQuad([p0, p1, p2, p3]: Quad): (u: number, v: number) => Point {
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dx3 = p0.x - p1.x + p2.x - p3.x
  const dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, dy3 = p0.y - p1.y + p2.y - p3.y
  const den = dx1 * dy2 - dx2 * dy1
  const g = (dx3 * dy2 - dx2 * dy3) / den
  const h = (dx1 * dy3 - dx3 * dy1) / den
  const a = p1.x - p0.x + g * p1.x, b = p3.x - p0.x + h * p3.x
  const d = p1.y - p0.y + g * p1.y, e = p3.y - p0.y + h * p3.y
  return (u, v) => {
    const w = g * u + h * v + 1
    return { x: (a * u + b * v + p0.x) / w, y: (d * u + e * v + p0.y) / w }
  }
}

/** Fills `out` with the quad's part of `src` (both W×H RGBA), straightened. Nearest-neighbour, to stay crisp. */
export function warpPixels(src: Uint8ClampedArray, out: Uint8ClampedArray, W: number, H: number, quad: Quad) {
  const map = squareToQuad(quad)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = map((x + 0.5) / W, (y + 0.5) / H)
      const from = (clamp(Math.floor(p.y * H), 0, H - 1) * W + clamp(Math.floor(p.x * W), 0, W - 1)) * 4
      const to = (y * W + x) * 4
      for (let c = 0; c < 4; c++) out[to + c] = src[from + c]
    }
  }
}
