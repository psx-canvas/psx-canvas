import { parseHex, toHex } from './color'

/** A colour at a position (0–1) along the gradient axis. */
export interface GradientStop {
  pos: number
  /** `#rrggbb` / `#rrggbbaa`. */
  color: string
}

/**
 * A linear gradient. `start` and `end` are the axis end points as fractions of the layer's box
 * (0,0 = top-left, 1,1 = bottom-right; they may lie outside the box). Stops are sorted by position along
 * the axis (0 = start, 1 = end); the outermost ones start at the axis ends but can be moved inwards.
 */
export interface Gradient {
  stops: GradientStop[]
  start: { x: number; y: number }
  end: { x: number; y: number }
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))
const round3 = (n: number) => Math.round(n * 1000) / 1000

/** A new gradient from `color` to white, running corner to corner. */
export function makeGradient(color: string): Gradient {
  return {
    stops: [
      { pos: 0, color },
      { pos: 1, color: '#ffffff' },
    ],
    start: { x: 0, y: 0 },
    end: { x: 1, y: 1 },
  }
}

/** The colour of a gradient at `pos` (linear interpolation between its neighbouring stops, per channel). */
export function colorAt(g: Gradient, pos: number): string {
  const s = g.stops
  if (pos <= s[0].pos) return s[0].color
  for (let i = 1; i < s.length; i++) {
    if (pos <= s[i].pos) {
      const a = parseHex(s[i - 1].color) ?? { r: 0, g: 0, b: 0, a: 1 }
      const b = parseHex(s[i].color) ?? a
      const t = (pos - s[i - 1].pos) / (s[i].pos - s[i - 1].pos || 1)
      const mix = (x: number, y: number) => x + (y - x) * t
      return toHex({ r: mix(a.r, b.r), g: mix(a.g, b.g), b: mix(a.b, b.b), a: mix(a.a, b.a) })
    }
  }
  return s[s.length - 1].color
}

/** Adds a stop at `pos` (coloured as the gradient is there); returns the new gradient and the stop's index. */
export function addStop(g: Gradient, pos: number): { gradient: Gradient; index: number } {
  const p = round3(clamp01(pos))
  const index = g.stops.findIndex((s) => s.pos > p)
  const at = index === -1 ? g.stops.length : index
  const stops = [...g.stops.slice(0, at), { pos: p, color: colorAt(g, p) }, ...g.stops.slice(at)]
  return { gradient: { ...g, stops }, index: at }
}

/** Removes an intermediate stop (the two end stops stay). */
export function removeStop(g: Gradient, index: number): Gradient {
  if (index <= 0 || index >= g.stops.length - 1) return g
  return { ...g, stops: g.stops.filter((_, i) => i !== index) }
}

/** Moves a stop along the axis, never past its neighbours (or the axis ends, 0 and 1). */
export function moveStop(g: Gradient, index: number, pos: number): Gradient {
  if (index < 0 || index >= g.stops.length) return g
  const lo = index === 0 ? 0 : g.stops[index - 1].pos
  const hi = index === g.stops.length - 1 ? 1 : g.stops[index + 1].pos
  const p = round3(Math.min(hi, Math.max(lo, pos)))
  if (p === g.stops[index].pos) return g
  return { ...g, stops: g.stops.map((s, i) => (i === index ? { ...s, pos: p } : s)) }
}

export const setStopColor = (g: Gradient, index: number, color: string): Gradient =>
  g.stops[index]?.color === color ? g : { ...g, stops: g.stops.map((s, i) => (i === index ? { ...s, color } : s)) }

/**
 * Moves the points where the first and last stop sit to `a` and `b` (box fractions), turning/stretching the axis so
 * the stops keep their positions along it. With the end stops at 0 and 1 this simply moves the axis ends.
 */
export function setEndPoints(g: Gradient, a: { x: number; y: number }, b: { x: number; y: number }): Gradient {
  const p0 = g.stops[0].pos
  const p1 = g.stops[g.stops.length - 1].pos
  const span = p1 - p0
  if (span < 1e-6) return g
  const at = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
  return { ...g, start: at(-p0 / span), end: at((1 - p0) / span) }
}

/** Where along the axis (0 = start, 1 = end, unclamped) a point given as box fractions falls. */
export function axisPosition(g: Gradient, x: number, y: number): number {
  const dx = g.end.x - g.start.x
  const dy = g.end.y - g.start.y
  const len2 = dx * dx + dy * dy
  return len2 ? ((x - g.start.x) * dx + (y - g.start.y) * dy) / len2 : 0
}

/** The point on the axis at `pos`, as box fractions. */
export const axisPoint = (g: Gradient, pos: number) => ({
  x: g.start.x + (g.end.x - g.start.x) * pos,
  y: g.start.y + (g.end.y - g.start.y) * pos,
})

/** CSS for previews (swatches, the stop slider): the stops along `direction` (e.g. `to right`). */
export const gradientCss = (g: Gradient, direction = 'to right') =>
  `linear-gradient(${direction}, ${g.stops.map((s) => `${s.color} ${s.pos * 100}%`).join(', ')})`

/** Paints-ready canvas gradient for a w×h box. */
export function canvasGradient(ctx: CanvasRenderingContext2D, g: Gradient, w: number, h: number): CanvasGradient {
  const cg = ctx.createLinearGradient(g.start.x * w, g.start.y * h, g.end.x * w, g.end.y * h)
  for (const s of g.stops) cg.addColorStop(clamp01(s.pos), s.color)
  return cg
}

const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
const isPoint = (p: unknown): p is { x: number; y: number } =>
  typeof p === 'object' && p !== null && isNum((p as { x: unknown }).x) && isNum((p as { y: unknown }).y)

/** Validates untrusted data (project file, clipboard) as a gradient; null when it isn't one. */
export function parseGradient(v: unknown): Gradient | null {
  if (typeof v !== 'object' || v === null) return null
  const { stops, start, end } = v as { stops?: unknown; start?: unknown; end?: unknown }
  if (!Array.isArray(stops) || stops.length < 2 || !isPoint(start) || !isPoint(end)) return null
  const clean: GradientStop[] = []
  for (const s of stops) {
    if (typeof s !== 'object' || s === null || !isNum((s as GradientStop).pos) || typeof (s as GradientStop).color !== 'string') return null
    const c = parseHex((s as GradientStop).color)
    if (!c) return null
    clean.push({ pos: clamp01((s as GradientStop).pos), color: toHex(c) })
  }
  clean.sort((a, b) => a.pos - b.pos)
  return { stops: clean, start: { x: start.x, y: start.y }, end: { x: end.x, y: end.y } }
}

const CLIPBOARD_PREFIX = 'psx-gradient:'

/** Text form for the clipboard, so a copied gradient can be pasted into another gradient picker. */
export const gradientToText = (g: Gradient) => CLIPBOARD_PREFIX + JSON.stringify(g)

export function gradientFromText(text: string): Gradient | null {
  const t = text.trim()
  if (!t.startsWith(CLIPBOARD_PREFIX)) return null
  try {
    return parseGradient(JSON.parse(t.slice(CLIPBOARD_PREFIX.length)))
  } catch {
    return null
  }
}

interface Box {
  x: number
  y: number
  w: number
  h: number
  rotation: number
  flipX: boolean
  flipY: boolean
}

/** Box fractions of a texture point for a layer (undoes its rotation and flips): the space the gradient axis lives in. */
export function toBoxFraction(l: Box, tx: number, ty: number): { x: number; y: number } {
  const rad = (-l.rotation * Math.PI) / 180
  const dx = tx - (l.x + l.w / 2)
  const dy = ty - (l.y + l.h / 2)
  const rx = dx * Math.cos(rad) - dy * Math.sin(rad)
  const ry = dx * Math.sin(rad) + dy * Math.cos(rad)
  const u = rx / (l.w || 1) + 0.5
  const v = ry / (l.h || 1) + 0.5
  return { x: l.flipX ? 1 - u : u, y: l.flipY ? 1 - v : v }
}
