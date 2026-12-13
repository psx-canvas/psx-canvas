import { describe, expect, it } from 'vitest'
import { setEndPoints, addStop, axisPoint, axisPosition, colorAt, gradientCss, gradientFromText, gradientToText, makeGradient, moveStop, parseGradient, removeStop, setStopColor, toBoxFraction } from '../gradient'

const g = () => makeGradient('#000000')

describe('gradient', () => {
  it('starts as two stops running corner to corner', () => {
    expect(g()).toEqual({ stops: [{ pos: 0, color: '#000000' }, { pos: 1, color: '#ffffff' }], start: { x: 0, y: 0 }, end: { x: 1, y: 1 } })
  })

  it('interpolates colours between stops', () => {
    expect(colorAt(g(), 0.5)).toBe('#808080')
    expect(colorAt(g(), 0)).toBe('#000000')
    expect(colorAt(g(), 1)).toBe('#ffffff')
  })

  it('adds a stop in order, coloured as the gradient is there', () => {
    const { gradient, index } = addStop(g(), 0.25)
    expect(index).toBe(1)
    expect(gradient.stops.map((s) => s.pos)).toEqual([0, 0.25, 1])
    expect(gradient.stops[1].color).toBe('#404040')
  })

  it('moves stops within their neighbours', () => {
    const { gradient } = addStop(g(), 0.5)
    expect(moveStop(gradient, 1, 2).stops[1].pos).toBe(1)
    expect(moveStop(gradient, 1, -1).stops[1].pos).toBe(0)
  })

  it('end stops can move inwards, but not past their neighbour or the axis ends', () => {
    const { gradient } = addStop(g(), 0.5)
    expect(moveStop(gradient, 2, 0.7).stops[2].pos).toBe(0.7)
    expect(moveStop(gradient, 2, 0.2).stops[2].pos).toBe(0.5)
    expect(moveStop(gradient, 0, 0.3).stops[0].pos).toBe(0.3)
    expect(moveStop(gradient, 0, -1).stops[0].pos).toBe(0)
    expect(moveStop(gradient, 2, 5).stops[2].pos).toBe(1)
  })

  it('setEndPoints keeps stop positions while moving where the outer stops sit', () => {
    const a = g()
    const b = setEndPoints(a, { x: 0, y: 0.5 }, { x: 1, y: 0.5 })
    expect(b.start).toEqual({ x: 0, y: 0.5 })
    expect(b.end).toEqual({ x: 1, y: 0.5 })
    // with the outer stops pulled in to 0.25 / 0.75, the points they sit at move, the axis extends past them
    const inner = { ...a, stops: [{ pos: 0.25, color: '#000000' }, { pos: 0.75, color: '#ffffff' }] }
    const c = setEndPoints(inner, { x: 0.25, y: 0.5 }, { x: 0.75, y: 0.5 })
    expect(c.start.x).toBeCloseTo(0)
    expect(c.end.x).toBeCloseTo(1)
    expect(axisPoint(c, 0.25).x).toBeCloseTo(0.25)
  })

  it('removes middle stops only', () => {
    const { gradient } = addStop(g(), 0.5)
    expect(removeStop(gradient, 1).stops).toHaveLength(2)
    expect(removeStop(gradient, 0)).toBe(gradient)
    expect(removeStop(gradient, 2)).toBe(gradient)
  })

  it('changes a stop colour without touching the original', () => {
    const a = g()
    const b = setStopColor(a, 1, '#ff0000')
    expect(b.stops[1].color).toBe('#ff0000')
    expect(a.stops[1].color).toBe('#ffffff')
  })

  it('maps points onto the axis and back', () => {
    const a = g()
    expect(axisPosition(a, 0.5, 0.5)).toBeCloseTo(0.5)
    expect(axisPosition(a, 1, 0)).toBeCloseTo(0.5)
    expect(axisPoint(a, 0.25)).toEqual({ x: 0.25, y: 0.25 })
  })

  it('builds css for previews', () => {
    expect(gradientCss(g())).toBe('linear-gradient(to right, #000000 0%, #ffffff 100%)')
  })

  it('un-rotates and un-flips texture points into box fractions', () => {
    const box = { x: 0, y: 0, w: 100, h: 50, rotation: 0, flipX: false, flipY: false }
    expect(toBoxFraction(box, 50, 25)).toEqual({ x: 0.5, y: 0.5 })
    expect(toBoxFraction({ ...box, flipX: true }, 100, 0)).toEqual({ x: 0, y: 0 })
    const r = toBoxFraction({ ...box, rotation: 90 }, 50, 75) // centre (50,25); 50px below the centre is "right" once turned back
    expect(r.x).toBeCloseTo(1.0)
    expect(r.y).toBeCloseTo(0.5)
  })

  it('validates untrusted gradients and normalises them', () => {
    expect(parseGradient(null)).toBeNull()
    expect(parseGradient({ stops: [{ pos: 0, color: '#fff' }], start: { x: 0, y: 0 }, end: { x: 1, y: 1 } })).toBeNull()
    expect(parseGradient({ stops: [{ pos: 0, color: 'red' }, { pos: 1, color: '#fff' }], start: { x: 0, y: 0 }, end: { x: 1, y: 1 } })).toBeNull()
    const ok = parseGradient({ stops: [{ pos: 0.9, color: '#fff' }, { pos: 0.2, color: '#000' }], start: { x: 0, y: 0 }, end: { x: 1, y: 1 } })
    expect(ok?.stops).toEqual([{ pos: 0.2, color: '#000000' }, { pos: 0.9, color: '#ffffff' }])
  })

  it('round-trips through clipboard text', () => {
    const a = addStop(g(), 0.4).gradient
    expect(gradientFromText(gradientToText(a))).toEqual(a)
    expect(gradientFromText('#ff0000')).toBeNull()
    expect(gradientFromText('psx-gradient:{nope')).toBeNull()
  })
})
