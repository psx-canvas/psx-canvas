import { describe, expect, it } from 'vitest'
import { makeLayer } from '../../test/helpers'
import { cropBox, resizeLayer } from '../layers'
import { withCrop } from '../effects'
import { makeShapeLayer } from '../shapes'
import { snapMove, snapPoint, snapResize } from '../snapping'

const T = 3

describe('snapMove spacing patterns', () => {
  // Two 40×40 layers stacked 20px apart (y 0–40 and 60–100), at x 100.
  const a = makeLayer({ id: 1, x: 100, y: 0, w: 40, h: 40 })
  const b = makeLayer({ id: 2, x: 100, y: 60, w: 40, h: 40 })

  it('repeats the gap between two layers below them and labels it', () => {
    const m = makeLayer({ id: 3, x: 100, y: 200, w: 40, h: 40 })
    // Moving up by 62 puts the top at 138; the gap pattern wants 100 + 20 = 120... so aim near it.
    const r = snapMove([m], [a, b], 400, 400, 0, -81, T) // top would be at 119 → snaps to 120
    expect(m.y + r.dy).toBe(120)
    const labels = r.gaps.filter((g) => g.axis === 'y')
    expect(labels.map((g) => g.label)).toEqual([20, 20])
    expect(labels.map((g) => [g.from, g.to]).sort()).toEqual([[100, 120], [40, 60]])
  })

  it('works above the layers and horizontally', () => {
    const m = makeLayer({ id: 3, x: 100, y: 0, w: 40, h: 40 })
    const l = makeLayer({ id: 4, x: 0, y: 0, w: 40, h: 40 })
    const r = snapMove([m], [l, makeLayer({ id: 5, x: 60, y: 0, w: 40, h: 40 })], 400, 400, 22, 0, T)
    // Pattern gap 20 → right of the layer ending at 100 means x=120.
    expect(m.x + r.dx).toBe(120)
    expect(r.gaps.every((g) => g.axis === 'x' && g.label === 20)).toBe(true)
  })

  it('centres between two layers so both gaps are equal', () => {
    const top = makeLayer({ id: 1, x: 0, y: 0, w: 40, h: 40 })
    const bottom = makeLayer({ id: 2, x: 0, y: 100, w: 40, h: 40 })
    const m = makeLayer({ id: 3, x: 0, y: 200, w: 40, h: 20 })
    // Free space 60 minus 20 tall → 20 above and below → y = 60.
    const r = snapMove([m], [top, bottom], 400, 400, 0, -139, T)
    expect(m.y + r.dy).toBe(60)
    expect(r.gaps.map((g) => g.label)).toEqual([20, 20])
  })

  it('does not snap when too far, or when the layers do not face each other', () => {
    const m = makeLayer({ id: 3, x: 100, y: 200, w: 40, h: 40 })
    expect(snapMove([m], [a, b], 400, 400, 0, -70, T).gaps).toEqual([])
    const far = makeLayer({ id: 4, x: 300, y: 200, w: 40, h: 40 })
    expect(snapMove([far], [a, b], 400, 400, 0, -81, T).gaps).toEqual([])
  })
})

describe('snapMove', () => {
  it('lands on the same pixel every time when the centre falls on a half pixel', () => {
    // 317px tall layer on a 512px canvas: centred y is 97.5. Fractional pointer deltas must not flip it between 97 and 98.
    const a = makeLayer({ x: 0, y: 40, w: 100, h: 317 })
    const ys = new Set<number>()
    for (let i = 0; i < 400; i++) ys.add(a.y + snapMove([a], [], 512, 512, 0, 57.5 + (i - 200) * 0.00731, T).dy)
    expect(ys.size).toBe(1)
  })

  it('does nothing when nothing is near', () => {
    const a = makeLayer({ x: 20, y: 20, w: 10, h: 10 })
    const r = snapMove([a], [], 100, 100, 7, 5, T)
    expect(r).toEqual({ dx: 7, dy: 5, guides: [], gaps: [] })
  })

  it('snaps to the canvas edges', () => {
    const a = makeLayer({ x: 20, y: 20, w: 10, h: 10 })
    // left edge would land on x=-2 → snaps to 0; right edge would be at y=... bottom lands 98 → 100
    const r = snapMove([a], [], 100, 100, -22, 68, T)
    expect(r.dx).toBe(-20)
    expect(r.dy).toBe(70)
    expect(r.guides.map((g) => [g.axis, g.pos]).sort()).toEqual([['x', 0], ['y', 100]])
  })

  it('snaps the layer centre to the canvas centre', () => {
    const a = makeLayer({ x: 0, y: 0, w: 10, h: 10 })
    const r = snapMove([a], [], 100, 100, 46, 45, T) // centre would be 51 / 50
    expect(r.dx).toBe(45)
    expect(r.dy).toBe(45)
    expect(r.guides).toHaveLength(2)
  })

  it("snaps to another layer's edges", () => {
    const a = makeLayer({ x: 0, y: 0, w: 10, h: 10 })
    const b = makeLayer({ x: 40, y: 60, w: 20, h: 20 })
    const r = snapMove([a], [b], 200, 200, 31, 0, T) // a's right edge → 41, b's left edge is 40
    expect(r.dx).toBe(30)
    expect(r.guides.find((g) => g.axis === 'x')).toMatchObject({ pos: 40 })
  })

  it('snaps to several things at once (canvas centre and another layer)', () => {
    const a = makeLayer({ x: 0, y: 0, w: 10, h: 10 })
    const b = makeLayer({ x: 0, y: 70, w: 10, h: 10 })
    // x: centre → canvas centre (50); y: top edge → b's top (70)
    const r = snapMove([a], [b], 100, 100, 46, 68, T)
    expect(r.dx).toBe(45)
    expect(r.dy).toBe(70)
    expect(r.guides.map((g) => `${g.axis}${g.pos}`).sort()).toContain('x50')
    expect(r.guides.map((g) => `${g.axis}${g.pos}`).sort()).toContain('y70')
  })

  it('shows every line that coincides, not just the winner', () => {
    const a = makeLayer({ x: 0, y: 0, w: 10, h: 10 })
    const b = makeLayer({ x: 45, y: 80, w: 10, h: 10 }) // same centre x as the canvas
    const r = snapMove([a], [b], 100, 100, 45, 0, T)
    const xs = r.guides.filter((g) => g.axis === 'x').map((g) => g.pos)
    expect(xs).toContain(50)
    expect(xs).toContain(45) // left edge of a lines up with b's left edge too
  })

  it('releases once the pointer is further than the threshold', () => {
    const a = makeLayer({ x: 0, y: 0, w: 10, h: 10 })
    const r = snapMove([a], [], 100, 100, 4, 4, T) // 4px from the left/top canvas edges
    expect(r).toEqual({ dx: 4, dy: 4, guides: [], gaps: [] })
  })

  it('moves a group by its bounding box', () => {
    const a = makeLayer({ x: 10, y: 10, w: 10, h: 10 })
    const b = makeLayer({ x: 30, y: 10, w: 10, h: 10 })
    const r = snapMove([a, b], [], 100, 100, -11, 0, T) // group left edge 10 → -1 → 0
    expect(r.dx).toBe(-10)
  })

  it('snaps rotated corners together', () => {
    // A diamond (45°) whose right corner is at x = 20 + 7.07..; another diamond to its right.
    const a = makeLayer({ x: 0, y: 40, w: 20, h: 20, rotation: 45 })
    const b = makeLayer({ x: 100, y: 40, w: 20, h: 20, rotation: 45 })
    const ea = 10 + Math.SQRT2 * 10 // right vertex of a
    const eb = 110 - Math.SQRT2 * 10 // left vertex of b
    const r = snapMove([a], [b], 300, 300, eb - ea - 2, 0, T)
    expect(r.dx).toBe(Math.round(eb - ea))
    expect(r.guides.some((g) => g.axis === 'x' && Math.abs(g.pos - eb) < 1e-6)).toBe(true)
  })

  it('has no effect without moving layers', () => {
    expect(snapMove([], [], 10, 10, 1, 1, T)).toEqual({ dx: 1, dy: 1, guides: [], gaps: [] })
  })
})

describe('snapResize', () => {
  const a = () => makeLayer({ x: 10, y: 10, w: 20, h: 20 })

  it('snaps the dragged edge to the canvas edge', () => {
    const l = a()
    const { patch, guides } = snapResize(l, 1, 0, 98, 20, false, [], 100, 100, T)
    expect(patch).toMatchObject({ x: 10, w: 90 })
    expect(guides).toEqual([expect.objectContaining({ axis: 'x', pos: 100 })])
  })

  it("snaps a corner to another layer's edges on both axes", () => {
    const l = a()
    const b = makeLayer({ x: 60, y: 70, w: 10, h: 10 })
    const { patch, guides } = snapResize(l, 1, 1, 59, 71, false, [b], 200, 200, T)
    expect(patch).toMatchObject({ w: 50, h: 60 })
    expect(guides.map((g) => g.axis).sort()).toEqual(['x', 'y'])
  })

  it('snaps the left edge (anchor stays put)', () => {
    const l = a()
    const { patch } = snapResize(l, -1, 0, 2, 20, false, [], 100, 100, T)
    expect(patch).toMatchObject({ x: 0, w: 30 })
  })

  it('does not snap beyond the threshold or when rotated a quarter turn', () => {
    const l = a()
    expect(snapResize(l, 1, 0, 90, 20, false, [], 100, 100, T)).toEqual({ patch: resizeLayer(l, 1, 0, 90, 20, false), guides: [] })
    const r = makeLayer({ x: 10, y: 10, w: 20, h: 20, rotation: 90 })
    expect(snapResize(r, 1, 0, 98, 20, false, [], 100, 100, T).guides).toEqual([])
  })
})

describe('snapPoint', () => {
  it('latches each axis onto canvas edges/centre within the threshold, with guides', () => {
    const r = snapPoint(98, 52, [], 100, 100, 4)
    expect([r.x, r.y]).toEqual([100, 50])
    expect(r.guides.map((g) => `${g.axis}${g.pos}`).sort()).toEqual(['x100', 'y50'])
  })

  it('snaps to other layers and leaves far points alone', () => {
    const other = makeLayer({ x: 20, y: 30, w: 10, h: 10 })
    const r = snapPoint(31, 70, [other], 200, 200, 3)
    expect([r.x, r.y]).toEqual([30, 70])
    expect(r.guides).toHaveLength(1)
    expect(snapPoint(60, 70, [], 200, 200, 3).guides).toEqual([])
  })
})

describe('snapping with lines', () => {
  it('a line offers its two ends and its middle as targets, not its box edges', () => {
    const line = makeShapeLayer('line', 20, 30, 40, 20) // ends (20,30) and (60,50); middle (40,40)
    expect(snapPoint(21, 130, [line], 500, 500, 3).x).toBe(20)
    expect(snapPoint(130, 49, [line], 500, 500, 3).y).toBe(50)
    expect(snapPoint(41, 130, [line], 500, 500, 3).x).toBe(40) // the middle
    expect(snapPoint(130, 41, [line], 500, 500, 3).y).toBe(40)
  })

  it('a moving line snaps by its ends', () => {
    const line = makeShapeLayer('line', 20, 30, 40, 20)
    const other = makeLayer({ x: 100, y: 0, w: 10, h: 10 })
    const r = snapMove([line], [other], 300, 300, 39, 0, T)
    expect(r.dx).toBe(40) // right end 60 + 40 = 100
  })

  it('a moving line snaps by its middle, e.g. dead centre on the canvas', () => {
    const line = makeShapeLayer('line', 0, 10, 100, 1) // middle x = 50
    const r = snapMove([line], [], 200, 200, 48, 0, T)
    expect(r.dx).toBe(50) // middle lands on the canvas centre x = 100
    expect(r.guides.some((g) => g.axis === 'x' && g.pos === 100)).toBe(true)
  })
})

describe('snapping cropped layers', () => {
  it('a moving cropped layer snaps by its kept area', () => {
    // Picture x 0–100 with only its right half kept (x 50–100); another layer's left edge is at 200.
    const m = makeLayer({ id: 1, x: 0, y: 0, w: 100, h: 20, effects: withCrop([], { x: 0.5, y: 0, w: 0.5, h: 1 }) })
    const other = makeLayer({ id: 2, x: 200, y: 100, w: 40, h: 40 })
    const r = snapMove([m], [other], 400, 400, 99, 0, T) // kept right edge would be at 199 → snaps to 200
    expect(r.dx).toBe(100)
  })
  it('snaps to the kept area of other cropped layers', () => {
    const other = makeLayer({ id: 2, x: 200, y: 100, w: 100, h: 40, effects: withCrop([], { x: 0.5, y: 0, w: 0.5, h: 1 }) }) // kept: x 250–300
    const m = makeLayer({ id: 1, x: 0, y: 0, w: 40, h: 20 })
    const r = snapMove([m], [other], 400, 400, 209, 0, T) // right edge 249 → 250
    expect(r.dx).toBe(210)
  })
  it('resizing a cropped layer latches its kept edge', () => {
    const l = makeLayer({ x: 0, y: 0, w: 100, h: 20, effects: withCrop([], { x: 0.5, y: 0, w: 0.5, h: 1 }) })
    const other = makeLayer({ id: 9, x: 200, y: 100, w: 40, h: 40 })
    const r = snapResize(l, 1, 0, 198, 10, false, [other], 400, 400, T)
    expect(cropBox({ ...l, ...r.patch }).x + cropBox({ ...l, ...r.patch }).w).toBeCloseTo(200)
    expect(r.guides.length).toBeGreaterThan(0)
  })
})
