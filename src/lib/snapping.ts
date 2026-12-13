import { cropBox, isLine, layerExtent, layersExtent, lineEndpoints, resizeLayer, type Layer } from './layers'

/** A guide line to draw: a vertical line at x (axis 'x') or a horizontal one at y (axis 'y'), spanning [from, to] on the other axis. */
export interface SnapGuide {
  axis: 'x' | 'y'
  pos: number
  from: number
  to: number
}

/** A distance marker: on axis 'x' a horizontal span from `from` to `to` at height `at` (axis 'y': vertical span at x = `at`), labelled with its length. */
export interface SnapGap {
  axis: 'x' | 'y'
  from: number
  to: number
  at: number
  label: number
}

export interface SnapResult {
  /** The (possibly adjusted) movement to apply. */
  dx: number
  dy: number
  guides: SnapGuide[]
  /** Distance markers explaining a spacing-pattern snap (e.g. "20" between two layers the moving one now repeats). */
  gaps: SnapGap[]
}

/** A layer's bounding box along one axis (`lo`..`hi`) and across it (`clo`..`chi`). */
interface Span {
  lo: number
  hi: number
  clo: number
  chi: number
}

function spanOf(e: { cx: number; cy: number; w: number; h: number }, axis: 'x' | 'y'): Span {
  return axis === 'x'
    ? { lo: e.cx - e.w / 2, hi: e.cx + e.w / 2, clo: e.cy - e.h / 2, chi: e.cy + e.h / 2 }
    : { lo: e.cy - e.h / 2, hi: e.cy + e.h / 2, clo: e.cx - e.w / 2, chi: e.cx + e.w / 2 }
}

const crossOverlap = (a: Span, b: Span) => Math.min(a.chi, b.chi) - Math.max(a.clo, b.clo) > 0

/** Gap marker between `a` (before) and `b` (after), centred on the part of the layers that face each other. */
function gapBetween(axis: 'x' | 'y', a: Span, b: Span): SnapGap {
  const at = (Math.max(a.clo, b.clo) + Math.min(a.chi, b.chi)) / 2
  return { axis, from: a.hi, to: b.lo, at, label: Math.round(b.lo - a.hi) }
}

/** Adjacent facing pairs among `boxes`: a ends before b starts, they overlap across the axis, nothing sits between. */
function adjacentPairs(boxes: Span[]) {
  const out: { a: Span; b: Span; gap: number }[] = []
  for (const a of boxes) {
    for (const b of boxes) {
      const gap = b.lo - a.hi
      if (a === b || gap < 1 - EPS || !crossOverlap(a, b)) continue
      const blocked = boxes.some((c) => c !== a && c !== b && c.lo >= a.hi - EPS && c.hi <= b.lo + EPS && crossOverlap(c, a) && crossOverlap(c, b))
      if (!blocked) out.push({ a, b, gap })
    }
  }
  return out
}

type SpacingPick =
  | { diff: number; kind: 'step'; gap: number; ref: Span; side: 'after' | 'before' }
  | { diff: number; kind: 'between'; a: Span; b: Span }

/**
 * Looks for spacing that repeats: if two layers sit 20px apart, a moving box snaps 20px from another layer too
 * (before or after it), or centres itself between two layers so both gaps are equal. `m` is the moving box at its current position.
 */
function spacingSnap(m: Span, boxes: Span[], threshold: number): SpacingPick | null {
  const size = m.hi - m.lo
  const pairs = adjacentPairs(boxes)
  let best: SpacingPick | null = null
  const consider = (p: SpacingPick) => {
    if (Math.abs(p.diff) <= threshold && (best === null || Math.abs(p.diff) < Math.abs(best.diff))) best = p
  }
  const gaps = [...new Set(pairs.map((p) => Math.round(p.gap)))]
  for (const gap of gaps) {
    for (const ref of boxes) {
      if (!crossOverlap(m, ref)) continue
      consider({ diff: ref.hi + gap - m.lo, kind: 'step', gap, ref, side: 'after' })
      consider({ diff: ref.lo - gap - m.hi, kind: 'step', gap, ref, side: 'before' })
    }
  }
  for (const { a, b, gap } of pairs) {
    const space = gap - size
    if (space < 1 - EPS || !crossOverlap(m, a) || !crossOverlap(m, b)) continue
    consider({ diff: a.hi + space / 2 - m.lo, kind: 'between', a, b })
  }
  return best
}

/** Distance markers for a spacing pick, with the moving box `m` already at its final position. */
function spacingGaps(axis: 'x' | 'y', pick: SpacingPick, m: Span, boxes: Span[]): SnapGap[] {
  if (pick.kind === 'between') return [gapBetween(axis, pick.a, m), gapBetween(axis, m, pick.b)]
  const out = adjacentPairs(boxes).filter((p) => Math.abs(p.gap - pick.gap) <= EPS).map((p) => gapBetween(axis, p.a, p.b))
  out.push(pick.side === 'after' ? gapBetween(axis, pick.ref, m) : gapBetween(axis, m, pick.ref))
  return out
}

/** A moving/target feature on one axis, with the extent (on the other axis) it occupies. */
interface Feature {
  v: number
  lo: number
  hi: number
}

/** Layers' corner points (texture coordinates, rotation applied). */
function corners(layer: Layer) {
  const l = cropBox(layer)
  const a = (l.rotation * Math.PI) / 180
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  const cx = l.x + l.w / 2
  const cy = l.y + l.h / 2
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
    const px = (sx * l.w) / 2
    const py = (sy * l.h) / 2
    return { x: cx + px * cos - py * sin, y: cy + px * sin + py * cos }
  })
}

/**
 * Snap lines a set of layers offers: the bounding box's edges and centre, plus every corner of each layer
 * (so rotated blocks can touch corner to corner). `lo`/`hi` span the layers on the perpendicular axis.
 */
/** The points of a line that snap: both ends and the midpoint. */
function linePoints(l: Layer) {
  const [a, b] = lineEndpoints(l)
  return [a, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, b]
}

function features(all: Layer[], axis: 'x' | 'y'): Feature[] {
  // A line has no box to snap: only its two ends and its middle count.
  const out: Feature[] = all.filter(isLine).flatMap((l) => linePoints(l).map((p) => ({ v: axis === 'x' ? p.x : p.y, lo: axis === 'x' ? p.y : p.x, hi: axis === 'x' ? p.y : p.x })))
  const ls = all.filter((l) => !isLine(l))
  if (!ls.length) return out
  const e = layersExtent(ls)
  const c = axis === 'x' ? e.cx : e.cy
  const s = axis === 'x' ? e.w : e.h
  const lo = axis === 'x' ? e.cy - e.h / 2 : e.cx - e.w / 2
  const hi = axis === 'x' ? e.cy + e.h / 2 : e.cx + e.w / 2
  out.push(...[c - s / 2, c, c + s / 2].map((v) => ({ v, lo, hi })))
  // Corners only add something for rotated layers (otherwise they coincide with the box).
  for (const l of ls) {
    if (l.rotation % 90 === 0) continue
    for (const p of corners(l)) {
      const w = axis === 'x' ? p.y : p.x
      out.push({ v: axis === 'x' ? p.x : p.y, lo: w, hi: w })
    }
  }
  return out
}

/** Tolerance for "this line coincides with that one" (positions are whole pixels, centres may be half). */
const EPS = 0.51

/** Lines other things offer on one axis: the canvas edges/centre, and each layer's box (and corners if rotated). */
function snapTargets(axis: 'x' | 'y', others: Layer[], canvasW: number, canvasH: number): Feature[] {
  const size = axis === 'x' ? canvasW : canvasH
  const cross = axis === 'x' ? canvasH : canvasW
  const t: Feature[] = [0, size / 2, size].map((v) => ({ v, lo: 0, hi: cross }))
  for (const l of others) {
    if (isLine(l)) {
      for (const p of linePoints(l)) t.push({ v: axis === 'x' ? p.x : p.y, lo: axis === 'x' ? p.y : p.x, hi: axis === 'x' ? p.y : p.x })
      continue
    }
    const e = layerExtent(l)
    const lo = axis === 'x' ? e.cy - e.h / 2 : e.cx - e.w / 2
    const hi = axis === 'x' ? e.cy + e.h / 2 : e.cx + e.w / 2
    const c = axis === 'x' ? e.cx : e.cy
    const s = axis === 'x' ? e.w : e.h
    for (const v of [c - s / 2, c, c + s / 2]) t.push({ v, lo, hi })
    if (l.rotation % 90 !== 0) {
      for (const p of corners(l)) {
        const w = axis === 'x' ? p.y : p.x
        t.push({ v: axis === 'x' ? p.x : p.y, lo: w, hi: w })
      }
    }
  }
  return t
}

/**
 * Rounds to a whole pixel, always breaking half-pixel ties upward. `dx + (target - (feature + dx))` is mathematically
 * constant while snapped, but float error nudges a tie like 97.5 to 97.4999999 or 97.5000001, which made the layer
 * flicker between two pixels (e.g. a 317px layer centred on a 512px canvas: y = 97.5).
 */
function roundTie(v: number): number {
  return Math.round(v + 1e-6)
}

/**
 * Snaps a drag of `moving` layers by (dx, dy) against the canvas edges/centre and the other layers.
 * Each axis snaps independently, to the nearest line within `threshold` (texture px); every line that
 * then coincides produces a guide, so several snaps (e.g. canvas centre + another layer's edge) work at once.
 * Pass the *unsnapped* delta each time: moving further than `threshold` from a line simply releases it.
 */
export function snapMove(
  moving: Layer[],
  others: Layer[],
  canvasW: number,
  canvasH: number,
  dx: number,
  dy: number,
  threshold: number,
): SnapResult {
  if (!moving.length) return { dx, dy, guides: [], gaps: [] }
  const result: SnapResult = { dx, dy, guides: [], gaps: [] }
  const snapAxis = (axis: 'x' | 'y') => {
    const delta = axis === 'x' ? dx : dy
    const mine = features(moving, axis)
    const targets = snapTargets(axis, others, canvasW, canvasH)
    let best: number | null = null
    for (const m of mine) {
      for (const t of targets) {
        const diff = t.v - (m.v + delta)
        if (Math.abs(diff) <= threshold && (best === null || Math.abs(diff) < Math.abs(best))) best = diff
      }
    }
    return { best, mine, targets }
  }

  // Spacing patterns: layers (not lines) only. The other axis' raw delta places the moving box across the axis.
  const movingBoxes = moving.filter((l) => !isLine(l))
  const otherBoxes = others.filter((l) => !isLine(l)).map(layerExtent)
  const mext = movingBoxes.length ? layersExtent(movingBoxes) : null
  const spacing = (axis: 'x' | 'y', delta: number, od: number) => {
    if (!mext || otherBoxes.length < 1) return null
    const m = spanOf(mext, axis)
    const moved: Span = { lo: m.lo + delta, hi: m.hi + delta, clo: m.clo + od, chi: m.chi + od }
    const pick = spacingSnap(moved, otherBoxes.map((e) => spanOf(e, axis)), threshold)
    return pick
  }

  const sx = snapAxis('x')
  const sy = snapAxis('y')
  const px = spacing('x', dx, dy)
  const py = spacing('y', dy, dx)
  if (px && (sx.best === null || Math.abs(px.diff) < Math.abs(sx.best))) sx.best = px.diff
  if (py && (sy.best === null || Math.abs(py.diff) < Math.abs(sy.best))) sy.best = py.diff
  if (sx.best !== null) result.dx = roundTie(dx + sx.best)
  if (sy.best !== null) result.dy = roundTie(dy + sy.best)

  // Guides are drawn with the final movement applied, so they span the layers' actual positions.
  for (const axis of ['x', 'y'] as const) {
    const s = axis === 'x' ? sx : sy
    if (s.best === null) continue
    const d = axis === 'x' ? result.dx : result.dy
    const od = axis === 'x' ? result.dy : result.dx
    for (const m of s.mine) {
      for (const t of s.targets) {
        if (Math.abs(t.v - (m.v + d)) <= EPS) {
          result.guides.push({ axis, pos: t.v, from: Math.min(t.lo, m.lo + od), to: Math.max(t.hi, m.hi + od) })
        }
      }
    }
  }
  result.guides = mergeGuides(result.guides)

  // Show the distances behind a spacing snap, but only while the moving box really sits at that spacing.
  if (mext) {
    for (const [axis, pick] of [['x', px], ['y', py]] as const) {
      if (!pick) continue
      const d = axis === 'x' ? result.dx : result.dy
      const od = axis === 'x' ? result.dy : result.dx
      const m = spanOf(mext, axis)
      const moved: Span = { lo: m.lo + d, hi: m.hi + d, clo: m.clo + od, chi: m.chi + od }
      const target = pick.kind === 'between' ? pick.a.hi + (pick.b.lo - pick.a.hi - (m.hi - m.lo)) / 2 : pick.side === 'after' ? pick.ref.hi + pick.gap : pick.ref.lo - pick.gap - (m.hi - m.lo)
      if (Math.abs(moved.lo - target) > EPS) continue
      result.gaps.push(...spacingGaps(axis, pick, moved, otherBoxes.map((e) => spanOf(e, axis))))
    }
  }
  return result
}

/**
 * Snaps a single point (e.g. a corner of a shape being drawn) to the canvas edges/centre and other layers' lines.
 * Each axis snaps independently to the nearest line within `threshold` texture px.
 */
export function snapPoint(x: number, y: number, others: Layer[], canvasW: number, canvasH: number, threshold: number): { x: number; y: number; guides: SnapGuide[] } {
  const pick = (axis: 'x' | 'y', v: number) => {
    const ts = snapTargets(axis, others, canvasW, canvasH)
    let best: number | null = null
    for (const t of ts) if (Math.abs(t.v - v) <= threshold && (best === null || Math.abs(t.v - v) < Math.abs(best - v))) best = t.v
    return { best, ts }
  }
  const sx = pick('x', x)
  const sy = pick('y', y)
  const p = { x: Math.round(sx.best ?? x), y: Math.round(sy.best ?? y) }
  const guides: SnapGuide[] = []
  for (const [axis, s] of [['x', sx], ['y', sy]] as const) {
    if (s.best === null) continue
    const along = axis === 'x' ? p.y : p.x
    for (const t of s.ts) if (Math.abs(t.v - s.best) <= 1e-6) guides.push({ axis, pos: s.best, from: Math.min(t.lo, along), to: Math.max(t.hi, along) })
  }
  return { ...p, guides: mergeGuides(guides) }
}

/** Combines guides on the same line into one spanning all of them. */
function mergeGuides(gs: SnapGuide[]): SnapGuide[] {
  const out = new Map<string, SnapGuide>()
  for (const g of gs) {
    const key = `${g.axis}${g.pos}`
    const o = out.get(key)
    if (o) {
      o.from = Math.min(o.from, g.from)
      o.to = Math.max(o.to, g.to)
    } else out.set(key, { ...g })
  }
  return [...out.values()]
}

/**
 * Resizes like `resizeLayer`, but the edge(s) being dragged latch onto the canvas edges/centre and other layers' lines
 * (within `threshold` texture px). Only layers that are not turned by a quarter/three-quarter turn snap, since otherwise the
 * dragged edge isn't along a world axis. Guides are returned for every dragged edge that ends up on a line.
 */
export function snapResize(
  start: Layer,
  hx: number,
  hy: number,
  tx: number,
  ty: number,
  keep: boolean,
  others: Layer[],
  canvasW: number,
  canvasH: number,
  threshold: number,
): { patch: Pick<Layer, 'x' | 'y' | 'w' | 'h'>; guides: SnapGuide[] } {
  if (start.rotation % 180 !== 0) return { patch: resizeLayer(start, hx, hy, tx, ty, keep), guides: [] }
  const nearest = (v: number, ts: Feature[]) => {
    let best: number | null = null
    for (const t of ts) if (Math.abs(t.v - v) <= threshold && (best === null || Math.abs(t.v - v) < Math.abs(best - v))) best = t.v
    return best
  }
  const xt = snapTargets('x', others, canvasW, canvasH)
  const yt = snapTargets('y', others, canvasW, canvasH)
  const sx = hx !== 0 ? nearest(tx, xt) : null
  const sy = hy !== 0 ? nearest(ty, yt) : null
  const patch = resizeLayer(start, hx, hy, sx ?? tx, sy ?? ty, keep)
  const guides: SnapGuide[] = []
  const box = cropBox({ ...start, ...patch }) // the visible area (the whole box unless cropped)
  const flipped = start.rotation % 360 !== 0 // 180°: the handle's world side is mirrored
  const sign = flipped ? -1 : 1
  for (const axis of ['x', 'y'] as const) {
    const snapped = axis === 'x' ? sx : sy
    const h = (axis === 'x' ? hx : hy) * sign
    if (snapped === null || h === 0) continue
    const edge = axis === 'x' ? (h > 0 ? box.x + box.w : box.x) : h > 0 ? box.y + box.h : box.y
    if (Math.abs(edge - snapped) > EPS) continue
    const lo = axis === 'x' ? box.y : box.x
    const hi = axis === 'x' ? box.y + box.h : box.x + box.w
    for (const t of axis === 'x' ? xt : yt) {
      if (Math.abs(t.v - snapped) <= 1e-6) guides.push({ axis, pos: snapped, from: Math.min(lo, t.lo), to: Math.max(hi, t.hi) })
    }
  }
  return { patch, guides: mergeGuides(guides) }
}
