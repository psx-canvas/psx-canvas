import { describe, expect, it, vi } from 'vitest'
import { addStop, makeGradient } from '../gradient'
import { patchLayer } from '../textLayer'
import { ARROW_HEADS, constrainLineEnd, lineAngle, lineAnglePatch, lineFitPatch, lineExtent, drawShape, clickBox, CLICK_SIZE, DEFAULT_BORDER, DEFAULT_FILL, lineEnds, makeShapeData, makeShapeLayer, renderShape, shapeBox, shapeVertices, SHAPE_KINDS, SHAPE_LABELS } from '../shapes'
import { LAYER_ICONS, lineEndpoints } from '../layers'
import { makeClipboard, pasteLayers } from '../clipboard'

describe('makeShapeLayer', () => {
  it('uses the default fill and a 1px inside #979797 border', () => {
    const l = makeShapeLayer('rectangle', 3, 4, 20, 10)
    expect(l).toMatchObject({ kind: 'shape', name: 'Rectangle', x: 3, y: 4, w: 20, h: 10 })
    expect(l.shape).toMatchObject({ kind: 'rectangle', fill: DEFAULT_FILL, corners: 0, points: 5 })
    expect(l.effects).toHaveLength(1)
    expect(l.effects![0]).toMatchObject({ type: 'border', color: DEFAULT_BORDER, position: 'inside', width: 1, enabled: true })
  })

  it('gives every kind a name and defaults; lines get no border', () => {
    for (const k of SHAPE_KINDS) expect(makeShapeLayer(k, 0, 0).name).toBe(SHAPE_LABELS[k])
    expect(makeShapeLayer('line', 0, 0).effects).toBeUndefined()
    expect(makeShapeData('star')).toMatchObject({ points: 5, distance: 40 })
    expect(makeShapeData('polygon').sides).toBe(5)
    expect(makeShapeData('triangle').sides).toBe(3)
    // a line has no fill, so its colour starts as the border grey
    expect(makeShapeData('line').fill).toBe('#979797')
    expect(makeShapeLayer('line', 0, 0).shape!.fill).toBe('#979797')
  })

  it('has a layer icon', () => {
    expect(LAYER_ICONS.shape).toBeDefined()
  })
})

describe('shapeVertices', () => {
  const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 5)

  it('fills the box exactly: a triangle has its apex at the top centre', () => {
    const v = shapeVertices(makeShapeData('triangle'), 40, 30)
    expect(v).toHaveLength(3)
    near(v[0].x, 20)
    near(v[0].y, 0)
    near(Math.max(...v.map((p) => p.y)), 30)
    near(Math.min(...v.map((p) => p.x)), 0)
    near(Math.max(...v.map((p) => p.x)), 40)
  })

  it('a star has two vertices per point, alternating outer and inner', () => {
    const v = shapeVertices({ ...makeShapeData('star'), points: 7 }, 100, 100)
    expect(v).toHaveLength(14)
  })

  it('a polygon has one vertex per side, and the side count may exceed 10', () => {
    expect(shapeVertices({ ...makeShapeData('polygon'), sides: 8 }, 10, 10)).toHaveLength(8)
    expect(shapeVertices({ ...makeShapeData('polygon'), sides: 25 }, 10, 10)).toHaveLength(25)
  })

  it('degenerate counts are clamped to a drawable minimum', () => {
    expect(shapeVertices({ ...makeShapeData('polygon'), sides: 0 }, 10, 10)).toHaveLength(3)
    expect(shapeVertices({ ...makeShapeData('star'), points: 0 }, 10, 10)).toHaveLength(6)
  })

  it('a smaller center distance pulls the inner vertices towards the centre', () => {
    const inner = (distance: number) => {
      const v = shapeVertices({ ...makeShapeData('star'), distance }, 100, 100)
      return Math.hypot(v[1].x - 50, v[1].y - 50)
    }
    expect(inner(20)).toBeLessThan(inner(60))
  })
})

describe('renderShape', () => {
  it('returns a canvas of the display size (at least 1px)', () => {
    const c = renderShape(makeShapeData('oval'), 30, 12)
    expect([c.width, c.height]).toEqual([30, 12])
    const tiny = renderShape(makeShapeData('rectangle'), 0, 0)
    expect([tiny.width, tiny.height]).toEqual([1, 1])
  })

  it('rounds corners with arcs and leaves square ones as plain lines', () => {
    const round = renderShape({ ...makeShapeData('rectangle'), corners: 10 }, 40, 40).getContext('2d')!
    expect((round as unknown as { __getDrawCalls(): unknown[] }).__getDrawCalls().length).toBeGreaterThan(0)
  })
})

describe('lineEnds', () => {
  it('runs corner to corner, or straight when the box is as thin as the stroke', () => {
    expect(lineEnds(20, 10, 2)).toEqual([{ x: 0, y: 0 }, { x: 20, y: 10 }])
    expect(lineEnds(20, 2, 2)).toEqual([{ x: 0, y: 1 }, { x: 20, y: 1 }])
    expect(lineEnds(2, 20, 2)).toEqual([{ x: 1, y: 0 }, { x: 1, y: 20 }])
  })
})

describe('shapeBox', () => {
  it('normalises a drag in any direction to a top-left box', () => {
    expect(shapeBox('rectangle', 10, 10, 30, 25)).toMatchObject({ x: 10, y: 10, w: 20, h: 15, flipY: false })
    expect(shapeBox('rectangle', 30, 25, 10, 10)).toMatchObject({ x: 10, y: 10, w: 20, h: 15 })
  })

  it('Shift constrains boxes to a square', () => {
    expect(shapeBox('oval', 0, 0, 30, 10, true)).toMatchObject({ w: 30, h: 30 })
    expect(shapeBox('oval', 50, 50, 40, 20, true)).toMatchObject({ x: 20, y: 20, w: 30, h: 30 })
  })

  it('Shift snaps a line to 45° steps', () => {
    expect(shapeBox('line', 0, 0, 40, 5, true)).toMatchObject({ w: 40, h: 1, rotation: 0 })
    const d = shapeBox('line', 0, 0, 30, 28, true)
    expect(d.rotation).toBeCloseTo(45, 6)
    expect(constrainLineEnd(0, 0, 30, 28)).toEqual([29, 29])
  })

  const ends = (shape: object, box: object) => {
    const l = makeShapeLayer('line', 0, 0)
    return lineEndpoints({ ...l, shape: { ...l.shape!, ...shape }, ...box })
  }
  const near = (got: { x: number; y: number }[], want: [number, number][]) =>
    got.forEach((p, i) => {
      expect(p.x).toBeCloseTo(want[i][0], 6)
      expect(p.y).toBeCloseTo(want[i][1], 6)
    })

  it('a line is a straight box turned to its angle: its ends are exactly where it was dragged', () => {
    for (const [a, b] of [[[0, 0], [20, 20]], [[20, 20], [0, 0]], [[20, 0], [0, 20]], [[30, 10], [5, 10]], [[10, 30], [10, 5]], [[3, 4], [40, 17]]] as [number, number][][]) {
      const box = shapeBox('line', a[0], a[1], b[0], b[1], false, 4)
      near(ends({ thickness: 4 }, box), [a, b])
      expect(box.h).toBe(4)
      expect(box.w).toBeCloseTo(Math.hypot(b[0] - a[0], b[1] - a[1]), 6)
      expect(Math.abs(box.rotation)).toBeLessThanOrEqual(90)
    }
  })

  it('pointing left mirrors the line instead of turning it past 90°, so start stays start', () => {
    expect(shapeBox('line', 20, 0, 0, 0)).toMatchObject({ flipX: true, rotation: 0 })
    expect(shapeBox('line', 0, 0, 20, 0)).toMatchObject({ flipX: false, rotation: 0 })
  })

  it('stays put when the ends or thickness change: ends sit on the points whatever the cap or head', () => {
    const l = makeShapeLayer('line', 0, 0)
    for (const over of [{ cap: 'round' }, { cap: 'square' }, { thickness: 9 }, { endArrow: 'arrow-filled' }, { startArrow: 'circle', thickness: 6 }] as object[]) {
      const shape = { ...l.shape!, ...over } as typeof l.shape
      const box = shapeBox('line', 10, 12, 70, 52, false, lineExtent(shape))
      near(ends(over, box), [[10, 12], [70, 52]])
    }
  })

  it('boxes never collapse', () => {
    expect(shapeBox('rectangle', 5, 5, 5, 5)).toMatchObject({ w: 1, h: 1 })
    expect(shapeBox('line', 0, 0, 20, 0, false, 3)).toMatchObject({ w: 20, h: 3 })
    expect(shapeBox('line', 5, 5, 5, 5).w).toBe(1)
  })
})

describe('clickBox', () => {
  it('centres a default-size shape on the point', () => {
    expect(clickBox('rectangle', 100, 100)).toMatchObject({ x: 100 - CLICK_SIZE / 2, y: 100 - CLICK_SIZE / 2, w: CLICK_SIZE, h: CLICK_SIZE })
    expect(clickBox('line', 100, 100).h).toBe(1)
  })
})

describe('patchLayer with shapes', () => {
  it('redraws the bitmap when the size changes', () => {
    const l = makeShapeLayer('rectangle', 0, 0, 20, 20)
    const next = patchLayer(l, { w: 40, h: 10 })
    expect(next.canvas).not.toBe(l.canvas)
    expect([next.canvas.width, next.canvas.height]).toEqual([40, 10])
  })

  it('redraws when shape settings change, and keeps the bitmap for a plain move', () => {
    const l = makeShapeLayer('star', 0, 0, 20, 20)
    const edited = patchLayer(l, { shape: { ...l.shape!, points: 9 } })
    expect(edited.canvas).not.toBe(l.canvas)
    expect(edited.shape!.points).toBe(9)
    expect(patchLayer(l, { x: 5 }).canvas).toBe(l.canvas)
  })
})

describe('clipboard', () => {
  it('copies and pastes shapes with their settings', () => {
    const l = makeShapeLayer('polygon', 0, 0, 20, 20)
    const [copy] = pasteLayers(makeClipboard([l]))
    expect(copy.shape).toEqual(l.shape)
    expect(copy.shape).not.toBe(l.shape)
    expect(copy.id).not.toBe(l.id)
  })
})

describe('line angle', () => {
  const line = (o = {}) => ({ ...makeShapeLayer('line', 0, 0, 40, 40), ...o })

  it('reads the direction the line points in, clockwise from horizontal', () => {
    expect(lineAngle(line())).toBe(45)
    expect(lineAngle(line({ flipY: true }))).toBe(-45)
    expect(lineAngle(line({ w: 40, h: 1 }))).toBe(0)
    expect(lineAngle(line({ w: 1, h: 40 }))).toBe(90)
    expect(lineAngle(line({ w: 40, h: 1, rotation: 30 }))).toBe(30)
  })

  it('a line has no head or tail: the angle stays within (-90, 90]', () => {
    expect(lineAngle(line({ w: 40, h: 1, rotation: 150 }))).toBe(-30)
    expect(lineAngle(line({ w: 40, h: 1, rotation: -90 }))).toBe(90)
  })

  it('setting the angle turns the line about its centre, keeping its length, and reads back exactly', () => {
    const l = line({ x: 10, y: 20, w: 30, h: 40 }) // length 50, centre (25, 40)
    const turned = { ...l, ...lineAnglePatch(l, 20) }
    expect(lineAngle(turned)).toBe(20)
    const [a, b] = lineEndpoints(turned)
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(50, 0)
    expect((a.x + b.x) / 2).toBeCloseTo(25, 0)
    expect(Math.abs((a.y + b.y) / 2 - 40)).toBeLessThanOrEqual(0.5) // whole-pixel box position
    expect(turned).toMatchObject({ rotation: 20, flipX: false, flipY: false, h: 1 })
    // editing again from the new state is stable
    expect(lineAngle({ ...turned, ...lineAnglePatch(turned, -75) })).toBe(-75)
  })

  it('non-lines just rotate', () => {
    expect(lineAnglePatch(makeShapeLayer('rectangle', 0, 0, 10, 10), 33)).toEqual({ rotation: 33 })
  })
})

describe('rectangle corner radii', () => {
  const draw = (over: Partial<ReturnType<typeof makeShapeData>>) => {
    const ctx = document.createElement('canvas').getContext('2d')!
    const spy = vi.spyOn(ctx, 'arcTo')
    drawShape(ctx, { ...makeShapeData('rectangle'), ...over }, 40, 40)
    return spy.mock.calls.map((c) => c[4])
  }

  it('uses one radius for every corner by default', () => {
    expect(draw({ corners: 6 })).toEqual([6, 6, 6, 6])
  })

  it('uses a radius per corner (top-left, top-right, bottom-right, bottom-left) when set', () => {
    expect(draw({ corners: 6, radii: [1, 2, 3, 4] })).toEqual([1, 2, 3, 4])
  })

  it('still clamps each radius to half the edge', () => {
    expect(draw({ radii: [0, 500, 0, 0] })[1]).toBeLessThanOrEqual(20)
  })

  it('radii are ignored for other shapes', () => {
    const d = { ...makeShapeData('triangle'), radii: [9, 9, 9, 9] as [number, number, number, number] }
    const ctx = document.createElement('canvas').getContext('2d')!
    const spy = vi.spyOn(ctx, 'arcTo')
    drawShape(ctx, d, 40, 40)
    expect(spy).not.toHaveBeenCalled()
  })
})

describe('line caps and arrowheads', () => {
  const lineCalls = (over: Partial<ReturnType<typeof makeShapeData>>, w = 40, h = 4) => {
    const ctx = document.createElement('canvas').getContext('2d')!
    const fill = vi.spyOn(ctx, 'fill')
    const arc = vi.spyOn(ctx, 'arc')
    const line = vi.spyOn(ctx, 'lineTo')
    const move = vi.spyOn(ctx, 'moveTo')
    drawShape(ctx, { ...makeShapeData('line'), cap: 'butt', thickness: 4, ...over }, w, h)
    return { fill, arc, line, move }
  }

  it('lines are solid by default; a dash and gap set the stroke pattern', () => {
    expect(makeShapeData('line')).toMatchObject({ dash: 0, gap: 0 })
    const ctx = document.createElement('canvas').getContext('2d')!
    const dash = vi.spyOn(ctx, 'setLineDash')
    drawShape(ctx, makeShapeData('line'), 40, 1)
    expect(dash.mock.calls[0][0]).toEqual([])
    drawShape(ctx, { ...makeShapeData('line'), dash: 6, gap: 3 }, 40, 1)
    expect(dash.mock.calls.some((c) => JSON.stringify(c[0]) === '[6,3]')).toBe(true)
    expect(dash.mock.calls.at(-1)![0]).toEqual([]) // reset so the caps and heads are solid
  })

  it('lines default to square ends', () => {
    expect(makeShapeData('line').cap).toBe('square')
    expect(makeShapeLayer('line', 0, 0).shape!.cap).toBe('square')
  })

  it('a plain line just strokes', () => {
    const c = lineCalls({})
    expect(c.fill).not.toHaveBeenCalled()
    expect(c.arc).not.toHaveBeenCalled()
  })

  it('round caps add a half disc at each end', () => {
    const c = lineCalls({ cap: 'round' })
    expect(c.arc).toHaveBeenCalledTimes(2)
  })

  it('square caps fill a rectangle at each end', () => {
    const c = lineCalls({ cap: 'square' })
    expect(c.fill).toHaveBeenCalledTimes(2)
    expect(c.arc).not.toHaveBeenCalled()
  })

  it('an arrowhead is a filled triangle, and the other end stays plain', () => {
    const c = lineCalls({ endArrow: 'arrow-filled' }, 60, 16)
    expect(c.fill).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['circle', 'arc', 1, 'stroke'],
    ['circle-filled', 'arc', 1, 'fill'],
    ['square', 'closePath', 1, 'stroke'],
    ['square-filled', 'closePath', 1, 'fill'],
    ['arrow', 'lineTo', 1, 'stroke'],
    ['bar', 'closePath', 1, 'fill'],
  ] as const)('the %s head is painted (%s) at the end only, with a %s', (head, call, n, paint) => {
    const ctx = document.createElement('canvas').getContext('2d')!
    const spies = { arc: vi.spyOn(ctx, 'arc'), closePath: vi.spyOn(ctx, 'closePath'), lineTo: vi.spyOn(ctx, 'lineTo'), fill: vi.spyOn(ctx, 'fill'), stroke: vi.spyOn(ctx, 'stroke') }
    drawShape(ctx, { ...makeShapeData('line'), cap: 'butt', thickness: 2, endArrow: head }, 60, 8)
    expect(spies[call]).toHaveBeenCalled()
    if (call === 'arc') expect(spies.arc).toHaveBeenCalledTimes(n)
    expect(spies[paint]).toHaveBeenCalled()
    if (paint === 'fill') expect(spies.fill).toHaveBeenCalledTimes(1)
  })

  it('every head and both ends stay inside the box', () => {
    for (const head of ARROW_HEADS) {
      const ctx = document.createElement('canvas').getContext('2d')!
      const pts: [number, number][] = []
      vi.spyOn(ctx, 'moveTo').mockImplementation((x, y) => void pts.push([x, y]))
      vi.spyOn(ctx, 'lineTo').mockImplementation((x, y) => void pts.push([x, y]))
      drawShape(ctx, { ...makeShapeData('line'), thickness: 3, startArrow: head, endArrow: head }, 80, 30)
      for (const [x, y] of pts) {
        expect(x).toBeGreaterThanOrEqual(-0.01)
        expect(x).toBeLessThanOrEqual(80.01)
        expect(y).toBeGreaterThanOrEqual(-0.01)
        expect(y).toBeLessThanOrEqual(30.01)
      }
    }
  })

  it('arrowheads need a box at least as thick as the head; plain lines need only the stroke', () => {
    expect(lineExtent({ thickness: 2 })).toBe(2)
    expect(lineExtent({ thickness: 2, endArrow: 'arrow-filled' })).toBe(8)
    expect(lineExtent({ thickness: 5, startArrow: 'arrow-filled' })).toBe(20)
  })

  it('everything is drawn inside the box, even on a shallow diagonal', () => {
    const ctx = document.createElement('canvas').getContext('2d')!
    const pts: [number, number][] = []
    vi.spyOn(ctx, 'moveTo').mockImplementation((x, y) => void pts.push([x, y]))
    vi.spyOn(ctx, 'lineTo').mockImplementation((x, y) => void pts.push([x, y]))
    drawShape(ctx, { ...makeShapeData('line'), thickness: 2, endArrow: 'arrow-filled', startArrow: 'arrow-filled' }, 100, 20)
    for (const [x, y] of pts) {
      expect(x).toBeGreaterThanOrEqual(-0.01)
      expect(x).toBeLessThanOrEqual(100.01)
      expect(y).toBeGreaterThanOrEqual(-0.01)
      expect(y).toBeLessThanOrEqual(20.01)
    }
  })

  it('turning an arrow on thickens a straight line\'s box about its centre; turning it off shrinks it back', () => {
    const l = makeShapeLayer('line', 10, 20, 50, 2)
    l.shape = { ...l.shape!, thickness: 2 }
    const on = patchLayer(l, { shape: { ...l.shape!, endArrow: 'arrow-filled' } })
    expect(on).toMatchObject({ h: 8, y: 17, w: 50, x: 10 })
    const off = patchLayer(on, { shape: { ...on.shape!, endArrow: 'none' } })
    expect(off).toMatchObject({ h: 2, y: 20 })
    expect(lineFitPatch(makeShapeLayer('line', 0, 0, 40, 30), { ...makeShapeData('line'), endArrow: 'arrow-filled' })).toEqual({}) // a diagonal keeps its box
  })

  it('setting the angle keeps the direction: a line pointing left keeps its start on the right', () => {
    const l = { ...makeShapeLayer('line', 0, 0), ...shapeBox('line', 40, 0, 0, 0), shape: { ...makeShapeData('line'), endArrow: 'arrow-filled' } } as unknown as ReturnType<typeof makeShapeLayer>
    const [a0, b0] = lineEndpoints(l)
    expect(a0.x).toBeGreaterThan(b0.x)
    const turned = { ...l, ...lineAnglePatch(l, 30) }
    const [a, b] = lineEndpoints(turned)
    expect(a.x).toBeGreaterThan(b.x)
    expect(lineAngle(turned)).toBe(30)
    expect(turned.h).toBe(8) // the arrowhead's thickness
  })
})

describe('gradient fill', () => {
  it('fills with a canvas gradient along the axis scaled to the box', () => {
    const ctx = document.createElement('canvas').getContext('2d')!
    const spy = vi.spyOn(ctx, 'createLinearGradient')
    const gradient = addStop(makeGradient('#ff0000'), 0.5).gradient
    drawShape(ctx, { ...makeShapeData('rectangle'), gradient: { ...gradient, start: { x: 0, y: 0 }, end: { x: 1, y: 0.5 } } }, 40, 20)
    expect(spy).toHaveBeenCalledWith(0, 0, 40, 10)
  })

  it('uses the plain fill without a gradient, and lines ignore gradients', () => {
    const ctx = document.createElement('canvas').getContext('2d')!
    const spy = vi.spyOn(ctx, 'createLinearGradient')
    drawShape(ctx, makeShapeData('rectangle'), 10, 10)
    drawShape(ctx, { ...makeShapeData('line'), gradient: makeGradient('#ff0000') }, 10, 10)
    expect(spy).not.toHaveBeenCalled()
  })

  it('copying a layer keeps its gradient', () => {
    const l = makeShapeLayer('oval', 0, 0, 10, 10)
    const gradient = makeGradient('#00ff00')
    const copy = makeClipboard([{ ...l, shape: { ...l.shape!, gradient } }]).layers[0]
    expect(copy.shape?.gradient).toEqual(gradient)
  })
})
