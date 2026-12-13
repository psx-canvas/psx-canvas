import { makeEffect } from './effects'
import { canvasGradient, type Gradient } from './gradient'
import { arrowSize, isLine, lineEndpoints, lineEnds, lineExtent, newLayerId, type Layer } from './layers'

export { lineEnds, lineExtent }

export type ShapeKind = 'rectangle' | 'oval' | 'line' | 'triangle' | 'star' | 'polygon'

export type LineCap = 'butt' | 'round' | 'square'
export const LINE_CAPS: LineCap[] = ['butt', 'round', 'square']
export type ArrowHead = 'none' | 'circle' | 'circle-filled' | 'square' | 'square-filled' | 'arrow' | 'arrow-filled' | 'bar'
export const ARROW_HEADS: ArrowHead[] = ['none', 'circle', 'circle-filled', 'square', 'square-filled', 'arrow', 'arrow-filled', 'bar']
export const ARROW_LABELS: Record<ArrowHead, string> = {
  none: 'None',
  circle: 'Open circle',
  'circle-filled': 'Filled circle',
  square: 'Open square',
  'square-filled': 'Filled square',
  arrow: 'Open arrow',
  'arrow-filled': 'Filled arrow',
  bar: 'Bar',
}
/** Radii of a rectangle's four corners: top-left, top-right, bottom-right, bottom-left. */
export type CornerRadii = [number, number, number, number]
/** Largest value the Points / Sides inputs accept (the sliders stop much earlier). */
export const MAX_POINTS = 200
export const MAX_SIDES = 200

export interface ShapeData {
  kind: ShapeKind
  /** Fill colour (`#rrggbb` / `#rrggbbaa`); for a line, its colour. */
  fill: string
  /** Linear gradient used instead of `fill` (not for lines); `fill` is kept so switching back restores it. */
  gradient?: Gradient | null
  /** Corner radius in px (rectangle, triangle, star, polygon). */
  corners: number
  /** Rectangle: a radius per corner; null = every corner uses `corners`. */
  radii: CornerRadii | null
  /** Line: shape of its two ends. */
  cap: LineCap
  /** Line: dash and gap lengths in px (dash 0 = solid). */
  dash: number
  gap: number
  /** Line: what its start / end carries. */
  startArrow: ArrowHead
  endArrow: ArrowHead
  /** Star: number of points. */
  points: number
  /** Star: distance of the inner vertices from the centre, as a % of the outer radius. */
  distance: number
  /** Polygon: number of sides. */
  sides: number
  /** Line: stroke width in px. */
  thickness: number
}

export const SHAPE_KINDS: ShapeKind[] = ['rectangle', 'oval', 'line', 'triangle', 'star', 'polygon']

export const SHAPE_LABELS: Record<ShapeKind, string> = {
  rectangle: 'Rectangle',
  oval: 'Oval',
  line: 'Line',
  triangle: 'Triangle',
  star: 'Star',
  polygon: 'Polygon',
}

/** Shapes whose corners can be rounded. */
export const hasCorners = (k: ShapeKind) => k === 'rectangle' || k === 'triangle' || k === 'star' || k === 'polygon'

export const DEFAULT_FILL = '#D8D8D8'
export const DEFAULT_BORDER = '#979797'
/** A line has no fill, so its colour starts as the border colour. */
export const DEFAULT_LINE_COLOR = DEFAULT_BORDER
/** Size of a shape inserted with a plain click instead of a drag. */
export const CLICK_SIZE = 64
export const MIN_POINTS = 3
export const MIN_SIDES = 3

export const DEFAULT_SHAPE: Omit<ShapeData, 'kind'> = {
  fill: DEFAULT_FILL,
  corners: 0,
  radii: null,
  cap: 'square',
  startArrow: 'none',
  endArrow: 'none',
  dash: 0,
  gap: 0,
  points: 5,
  distance: 40,
  sides: 5,
  thickness: 1,
}

export const makeShapeData = (kind: ShapeKind): ShapeData => ({
  ...DEFAULT_SHAPE,
  kind,
  sides: kind === 'triangle' ? 3 : DEFAULT_SHAPE.sides,
  fill: kind === 'line' ? DEFAULT_LINE_COLOR : DEFAULT_SHAPE.fill,
})

type Pt = { x: number; y: number }
type Path = Pick<CanvasRenderingContext2D, 'moveTo' | 'lineTo' | 'arcTo' | 'closePath' | 'ellipse'>

/** Vertices of a regular polygon / star, scaled to exactly fill a w×h box (apex up). */
export function shapeVertices(d: ShapeData, w: number, h: number): Pt[] {
  let raw: Pt[]
  if (d.kind === 'star') {
    const n = Math.max(MIN_POINTS, Math.round(d.points))
    const inner = Math.min(1, Math.max(0, d.distance / 100))
    raw = Array.from({ length: n * 2 }, (_, i) => {
      const a = -Math.PI / 2 + (i * Math.PI) / n
      const r = i % 2 === 0 ? 1 : inner
      return { x: Math.cos(a) * r, y: Math.sin(a) * r }
    })
  } else if (d.kind === 'rectangle') {
    raw = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]
  } else {
    const n = d.kind === 'triangle' ? 3 : Math.max(MIN_SIDES, Math.round(d.sides))
    raw = Array.from({ length: n }, (_, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / n
      return { x: Math.cos(a), y: Math.sin(a) }
    })
  }
  const xs = raw.map((p) => p.x)
  const ys = raw.map((p) => p.y)
  const x0 = Math.min(...xs)
  const y0 = Math.min(...ys)
  const sx = w / (Math.max(...xs) - x0 || 1)
  const sy = h / (Math.max(...ys) - y0 || 1)
  return raw.map((p) => ({ x: (p.x - x0) * sx, y: (p.y - y0) * sy }))
}

/** Closed polygon path with every corner rounded by (at most) `radius`. */
function roundedPolygon(ctx: Path, pts: Pt[], radius: number | number[]) {
  const n = pts.length
  const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
  if (typeof radius === 'number' ? radius <= 0 : radius.every((r) => r <= 0)) {
    ctx.moveTo(pts[0].x, pts[0].y)
    for (let i = 1; i < n; i++) ctx.lineTo(pts[i].x, pts[i].y)
    ctx.closePath()
    return
  }
  const start = mid(pts[n - 1], pts[0])
  ctx.moveTo(start.x, start.y)
  for (let i = 0; i < n; i++) {
    const p = pts[i]
    const a = pts[(i + n - 1) % n]
    const b = pts[(i + 1) % n]
    const l1 = Math.hypot(a.x - p.x, a.y - p.y)
    const l2 = Math.hypot(b.x - p.x, b.y - p.y)
    const cos = ((a.x - p.x) * (b.x - p.x) + (a.y - p.y) * (b.y - p.y)) / ((l1 * l2) || 1)
    const t = Math.tan(Math.acos(Math.max(-1, Math.min(1, cos))) / 2)
    // The arc may use at most half of each adjacent edge, so neighbouring corners never overlap.
    const r = t > 1e-6 ? Math.min(typeof radius === 'number' ? radius : radius[i], (Math.min(l1, l2) / 2) * t) : 0
    const m = mid(p, b)
    ctx.arcTo(p.x, p.y, m.x, m.y, r)
  }
  ctx.closePath()
}

/** Traces the shape's outline (not a line) inside a w×h box at the origin. */
export function traceShape(ctx: Path, d: ShapeData, w: number, h: number) {
  if (d.kind === 'oval') {
    ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
    ctx.closePath()
    return
  }
  const radius = !hasCorners(d.kind) ? 0 : d.kind === 'rectangle' && d.radii ? d.radii.map((r) => Math.max(0, r)) : Math.max(0, d.corners)
  roundedPolygon(ctx, shapeVertices(d, w, h), radius)
}

type Dir = { x: number; y: number; dx: number; dy: number }
/** A point `al` along a line end's direction (into the line) and `pp` across it, from the end's tip. */
const at = (e: Dir, al: number, pp: number) => ({ x: e.x + e.dx * al - e.dy * pp, y: e.y + e.dy * al + e.dx * pp })

/** Where a head's outline reaches, as (along, across) offsets from the tip. */
function headReach(h: ArrowHead, size: number): [number, number][] {
  if (h === 'arrow' || h === 'arrow-filled') return [[0, 0], [size, size / 2], [size, -size / 2]]
  return [[0, size / 2], [0, -size / 2], [size, size / 2], [size, -size / 2]]
}

/** How far from the tip the line's stroke stops, so it runs under (or up to) the head. */
function headStop(h: ArrowHead, size: number, t: number): number {
  switch (h) {
    case 'arrow-filled': return size - 0.5
    case 'arrow': return t / 2
    case 'circle-filled':
    case 'square-filled': return size / 2
    case 'circle':
    case 'square': return size - t / 2
    case 'bar': return t / 2
    default: return 0
  }
}

/** Paints one arrowhead whose tip is at `e` (stroke and fill use the current colour). */
function drawHead(ctx: CanvasRenderingContext2D, h: ArrowHead, e: Dir, t: number) {
  const size = arrowSize(t)
  const poly = (pts: { x: number; y: number }[]) => {
    ctx.beginPath()
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
    ctx.closePath()
  }
  ctx.lineWidth = t
  ctx.lineJoin = 'miter'
  ctx.lineCap = 'butt'
  if (h === 'arrow-filled') {
    poly([at(e, 0, 0), at(e, size, size / 2), at(e, size, -size / 2)])
    ctx.fill()
  } else if (h === 'arrow') {
    // Two arms meeting at a round-joined vertex that is just inside the tip.
    const half = (size - t) / 2
    ctx.beginPath()
    const a = at(e, size, half)
    ctx.moveTo(a.x, a.y)
    const v = at(e, t / 2, 0)
    ctx.lineTo(v.x, v.y)
    const b = at(e, size, -half)
    ctx.lineTo(b.x, b.y)
    ctx.lineJoin = 'round'
    ctx.stroke()
  } else if (h === 'circle-filled' || h === 'circle') {
    const c = at(e, size / 2, 0)
    ctx.beginPath()
    if (h === 'circle-filled') {
      ctx.arc(c.x, c.y, size / 2, 0, Math.PI * 2)
      ctx.fill()
    } else {
      ctx.arc(c.x, c.y, (size - t) / 2, 0, Math.PI * 2)
      ctx.stroke()
    }
  } else if (h === 'square-filled') {
    poly([at(e, 0, size / 2), at(e, size, size / 2), at(e, size, -size / 2), at(e, 0, -size / 2)])
    ctx.fill()
  } else if (h === 'square') {
    const i = t / 2
    poly([at(e, i, (size - t) / 2), at(e, size - i, (size - t) / 2), at(e, size - i, -(size - t) / 2), at(e, i, -(size - t) / 2)])
    ctx.stroke()
  } else if (h === 'bar') {
    poly([at(e, 0, size / 2), at(e, t, size / 2), at(e, t, -size / 2), at(e, 0, -size / 2)])
    ctx.fill()
  }
}

/** Paints a line's stroke, end caps and arrowheads into a w×h box; everything stays inside the box. */
function drawLine(ctx: CanvasRenderingContext2D, d: ShapeData, w: number, h: number) {
  const t = d.thickness
  const [a, b] = lineEnds(w, h, lineExtent(d))
  const len = Math.hypot(b.x - a.x, b.y - a.y)
  if (len < 1e-6) return
  const ux = (b.x - a.x) / len
  const uy = (b.y - a.y) / len
  const size = arrowSize(t)
  const r = t / 2
  const round = Array.from({ length: 12 }, (_, i) => [r + Math.cos((i * Math.PI) / 6) * r, Math.sin((i * Math.PI) / 6) * r] as [number, number])
  const reach = (head: ArrowHead): [number, number][] => (head !== 'none' ? headReach(head, size) : d.cap === 'round' ? round : d.cap === 'square' ? [[0, r], [0, -r]] : [])
  const fits = (x: number, y: number) => x >= -0.01 && x <= w + 0.01 && y >= -0.01 && y <= h + 0.01
  const ends = [0, 1].map((i) => {
    const p = i === 0 ? a : b
    const dx = i === 0 ? ux : -ux // pointing into the line
    const dy = i === 0 ? uy : -uy
    const head = i === 0 ? d.startArrow : d.endArrow
    const offsets = reach(head)
    // On a diagonal the corner clips whatever sticks out sideways, so slide the end inwards until it all fits.
    let inset = 0
    while (inset < len / 2 && !offsets.every(([al, pp]) => fits(p.x + dx * (inset + al) - dy * pp, p.y + dy * (inset + al) + dx * pp))) inset += 0.25
    return { x: p.x + dx * inset, y: p.y + dy * inset, dx, dy, head }
  })
  // The stroke itself, shortened where a head or round cap takes over.
  const stop = ends.map((e) => {
    const k = e.head !== 'none' ? headStop(e.head, size, t) : d.cap === 'round' ? r : 0
    return { x: e.x + e.dx * k, y: e.y + e.dy * k }
  })
  ctx.beginPath()
  ctx.moveTo(stop[0].x, stop[0].y)
  ctx.lineTo(stop[1].x, stop[1].y)
  ctx.strokeStyle = d.fill
  ctx.lineWidth = t
  ctx.lineCap = 'butt'
  ctx.setLineDash(d.dash > 0 ? [d.dash, Math.max(0, d.gap)] : [])
  ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = d.fill
  for (const e of ends) {
    if (e.head !== 'none') {
      drawHead(ctx, e.head, e, t)
    } else if (d.cap === 'round') {
      // Half a disc facing away from the line.
      const c = at(e, r, 0)
      const out = Math.atan2(-e.dy, -e.dx)
      ctx.beginPath()
      ctx.arc(c.x, c.y, r, out - Math.PI / 2, out + Math.PI / 2)
      ctx.closePath()
      ctx.fill()
    } else if (d.cap === 'square') {
      // The stroke runs on to the tip.
      ctx.beginPath()
      ;[at(e, 0, r), at(e, 0, -r), at(e, r, -r), at(e, r, r)].forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
      ctx.closePath()
      ctx.fill()
    }
  }
}

/** Paints the shape (fill, or a stroke for lines) into a w×h box at the origin. */
export function drawShape(ctx: CanvasRenderingContext2D, d: ShapeData, w: number, h: number) {
  if (d.kind === 'line') {
    drawLine(ctx, d, w, h)
    return
  }
  ctx.beginPath()
  traceShape(ctx, d, w, h)
  ctx.fillStyle = d.gradient ? canvasGradient(ctx, d.gradient, w, h) : d.fill
  ctx.fill()
}

/** The shape's bitmap at its display size. */
export function renderShape(d: ShapeData, w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w))
  canvas.height = Math.max(1, Math.round(h))
  drawShape(canvas.getContext('2d')!, d, canvas.width, canvas.height)
  return canvas
}

/** The border every new shape (except lines) starts with: 1px, inside. */
const defaultBorder = () => ({ ...makeEffect('border'), color: DEFAULT_BORDER, position: 'inside' as const, width: 1 })

export function makeShapeLayer(kind: ShapeKind, x: number, y: number, w = 1, h = 1): Layer {
  const shape = makeShapeData(kind)
  return {
    id: newLayerId(),
    name: SHAPE_LABELS[kind],
    kind: 'shape',
    visible: true,
    locked: false,
    opacity: 1,
    canvas: renderShape(shape, w, h),
    x,
    y,
    w,
    h,
    rotation: 0,
    flipX: false,
    flipY: false,
    shape,
    effects: kind === 'line' ? undefined : [defaultBorder()],
  }
}

/** The layer box produced by dragging a shape out from `(ax, ay)` to `(bx, by)` (texture px). `square` constrains it (Shift). */
export function shapeBox(kind: ShapeKind, ax: number, ay: number, bx: number, by: number, square = false, thickness = DEFAULT_SHAPE.thickness) {
  if (kind === 'line') {
    const [cx, cy] = square ? constrainLineEnd(ax, ay, bx, by) : [bx, by]
    return lineBox(ax, ay, cx, cy, thickness)
  }
  let dx = bx - ax
  let dy = by - ay
  if (square) {
    const s = Math.max(Math.abs(dx), Math.abs(dy))
    dx = Math.sign(dx || 1) * s
    dy = Math.sign(dy || 1) * s
  }
  const w = Math.max(1, Math.abs(dx))
  const h = Math.max(1, Math.abs(dy))
  return { x: dx < 0 ? ax - w : ax, y: dy < 0 ? ay - h : ay, w, h, rotation: 0, flipX: false, flipY: false }
}

/** Snaps the end `(bx, by)` of a line starting at `(ax, ay)` to the nearest 45° step (Shift). */
export function constrainLineEnd(ax: number, ay: number, bx: number, by: number): [number, number] {
  const dx = bx - ax
  const dy = by - ay
  const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
  const len = Math.hypot(dx, dy)
  return [ax + Math.round(Math.cos(a) * len), ay + Math.round(Math.sin(a) * len)]
}

/**
 * The layer box of a line from `a` to `b`. It is always a straight box (as thick as the stroke or its
 * arrowheads) turned to the line's angle, so its ends — caps, arrowheads and all — sit exactly on `a` and `b`
 * and nothing is clipped. A line pointing left is mirrored instead of turned past 90°, which keeps its start/end.
 */
export function lineBox(ax: number, ay: number, bx: number, by: number, extent = DEFAULT_SHAPE.thickness) {
  const w = Math.max(1, Math.hypot(bx - ax, by - ay))
  const h = Math.max(1, Math.ceil(extent))
  const deg = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI
  const reversed = deg > 90 || deg <= -90
  const rotation = reversed ? (deg > 0 ? deg - 180 : deg + 180) : deg
  const cx = (ax + bx) / 2
  const cy = (ay + by) / 2
  return { x: cx - w / 2, y: cy - h / 2, w, h, rotation: Math.round(rotation * 1e9) / 1e9 + 0, flipX: reversed, flipY: false }
}

/** The direction of a line in degrees, clockwise from horizontal, in (-90, 90] (a line has no head or tail). */
export function lineAngle(l: Layer): number {
  const [a, b] = lineEndpoints(l)
  let deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
  if (deg > 90) deg -= 180
  else if (deg <= -90) deg += 180
  return Math.round(deg * 1e6) / 1e6 + 0 // + 0: never -0
}

/**
 * Turns a line to the given angle about its centre, keeping its length. It becomes a straight box
 * (as thick as the stroke) rotated by exactly that angle, so the angle reads back unchanged.
 */
export function lineAnglePatch(l: Layer, deg: number): Partial<Layer> {
  if (!isLine(l)) return { rotation: deg }
  const [a, b] = lineEndpoints(l)
  const len = Math.hypot(b.x - a.x, b.y - a.y)
  // A line pointing "backwards" (left) stays that way, so its arrowheads don't swap ends.
  const raw = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
  const reversed = raw > 90 || raw <= -90
  const dir = ((reversed ? deg + 180 : deg) * Math.PI) / 180
  const cx = (a.x + b.x) / 2
  const cy = (a.y + b.y) / 2
  const hx = (Math.cos(dir) * len) / 2
  const hy = (Math.sin(dir) * len) / 2
  return lineBox(cx - hx, cy - hy, cx + hx, cy + hy, lineExtent(l.shape))
}

/** The box change that keeps a line's box matching its new stroke/arrowhead size (a straight line's box is exactly that thick). */
export function lineFitPatch(l: Layer, next: ShapeData): Partial<Layer> {
  const was = lineExtent(l.shape)
  const now = Math.max(1, Math.round(lineExtent(next)))
  if (!isLine(l) || was === now) return {}
  if (l.h <= was) return { h: now, y: Math.round(l.y + l.h / 2 - now / 2) }
  if (l.w <= was) return { w: now, x: Math.round(l.x + l.w / 2 - now / 2) }
  return {}
}

/** The box of a shape placed with a plain click, centred on the point. */
export function clickBox(kind: ShapeKind, x: number, y: number, thickness = DEFAULT_SHAPE.thickness) {
  const h = kind === 'line' ? Math.max(1, thickness) : CLICK_SIZE
  return { x: Math.round(x - CLICK_SIZE / 2), y: Math.round(y - h / 2), w: CLICK_SIZE, h, flipX: false, flipY: false }
}
