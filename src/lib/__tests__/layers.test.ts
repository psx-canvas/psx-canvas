import { describe, expect, it, vi } from 'vitest'
import { makeLayer } from '../../test/helpers'
import { makeShapeLayer } from '../shapes'
import { makeEffect, type Effect } from '../effects'
import { LAYER_ICONS, cropBox, fromCropBox, drawLayer, lineEndpoints, layerContains, layerExtent, layerIntersectsRect, overlapsCanvas, shownContains, shownIntersectsRect, layersExtent, newLayerId, paintOrder, resizeLayer } from '../layers'

describe('newLayerId', () => {
  it('returns increasing unique ids', () => {
    const a = newLayerId()
    expect(newLayerId()).toBeGreaterThan(a)
  })
})

describe('LAYER_ICONS', () => {
  it('has an icon for every layer kind', () => {
    for (const k of ['image', 'uv', 'text', 'shape'] as const) expect(LAYER_ICONS[k]).toBeTruthy()
  })
})

describe('layerContains', () => {
  const l = makeLayer({ x: 10, y: 20, w: 40, h: 20 })

  it('hits inside and on the edge, misses outside', () => {
    expect(layerContains(l, 30, 30)).toBe(true)
    expect(layerContains(l, 10, 20)).toBe(true)
    expect(layerContains(l, 9, 30)).toBe(false)
    expect(layerContains(l, 30, 41)).toBe(false)
  })

  it('accounts for rotation about the centre', () => {
    // 40×20 box rotated 90° becomes 20 wide, 40 tall around centre (30, 30).
    const r = { ...l, rotation: 90 }
    expect(layerContains(r, 30, 12)).toBe(true) // inside the rotated (tall) box
    expect(layerContains(r, 48, 30)).toBe(false) // inside the unrotated box only
  })
})

describe('layerExtent', () => {
  it('equals the box when unrotated', () => {
    expect(layerExtent(makeLayer({ x: 0, y: 0, w: 40, h: 20 }))).toEqual({ cx: 20, cy: 10, w: 40, h: 20 })
  })

  it('swaps width and height at 90°', () => {
    const e = layerExtent(makeLayer({ x: 0, y: 0, w: 40, h: 20, rotation: 90 }))
    expect(e.w).toBeCloseTo(20)
    expect(e.h).toBeCloseTo(40)
  })

  it('grows to the bounding box at 45°', () => {
    const e = layerExtent(makeLayer({ w: 10, h: 10, rotation: 45 }))
    expect(e.w).toBeCloseTo(Math.SQRT2 * 10)
    expect(e.h).toBeCloseTo(Math.SQRT2 * 10)
  })
})

describe('drawLayer', () => {
  it('draws the canvas centred on the layer with opacity, rotation and flips applied', () => {
    const l = makeLayer({ x: 4, y: 6, w: 10, h: 20, rotation: 90, flipX: true, opacity: 0.5 })
    const ctx = document.createElement('canvas').getContext('2d')!
    const translate = vi.spyOn(ctx, 'translate')
    const rotate = vi.spyOn(ctx, 'rotate')
    const scale = vi.spyOn(ctx, 'scale')
    const draw = vi.spyOn(ctx, 'drawImage')
    drawLayer(ctx, l)
    expect(ctx.globalAlpha).toBe(1) // restored after save/restore
    expect(translate).toHaveBeenCalledWith(9, 16)
    expect(rotate).toHaveBeenCalledWith(Math.PI / 2)
    expect(scale).toHaveBeenCalledWith(-1, 1)
    expect(draw).toHaveBeenCalledWith(l.canvas, -5, -10, 10, 20)
  })
})

describe('resizeLayer', () => {
  const start = makeLayer({ x: 10, y: 10, w: 20, h: 20 })

  it('dragging the bottom-right corner keeps the top-left fixed', () => {
    expect(resizeLayer(start, 1, 1, 50, 40, false)).toEqual({ x: 10, y: 10, w: 40, h: 30 })
  })

  it('dragging the top-left corner keeps the bottom-right fixed', () => {
    expect(resizeLayer(start, -1, -1, 0, 5, false)).toEqual({ x: 0, y: 5, w: 30, h: 25 })
  })

  it('edge handles only change one axis', () => {
    expect(resizeLayer(start, 1, 0, 50, 999, false)).toEqual({ x: 10, y: 10, w: 40, h: 20 })
    expect(resizeLayer(start, 0, -1, 999, 0, false)).toEqual({ x: 10, y: 0, w: 20, h: 30 })
  })

  it('never shrinks below 1px', () => {
    const r = resizeLayer(start, 1, 1, -100, -100, false)
    expect(r.w).toBe(1)
    expect(r.h).toBe(1)
  })

  it('keeps the aspect ratio with `keep`', () => {
    const wide = makeLayer({ x: 0, y: 0, w: 40, h: 20 })
    const r = resizeLayer(wide, 1, 1, 80, 20, true)
    expect(r.w / r.h).toBeCloseTo(2)
  })

  it('keep + edge handle scales the other axis about its centre line', () => {
    const r = resizeLayer(start, 1, 0, 50, 10, true) // w 20 → 40, so h 20 → 40
    expect(r).toEqual({ x: 10, y: 0, w: 40, h: 40 })
  })

  it('keeps the opposite corner fixed on screen for rotated layers', () => {
    const rot = makeLayer({ x: 10, y: 10, w: 20, h: 20, rotation: 90 })
    // Anchor = top-left (local) corner; at 90° it sits at the top-right of the bounding box (30, 10).
    const r = resizeLayer(rot, 1, 1, 20, 50, false)
    const cx = r.x + r.w / 2
    const cy = r.y + r.h / 2
    const lx = -r.w / 2
    const ly = -r.h / 2
    const anchor = { x: cx + lx * Math.cos(Math.PI / 2) - ly * Math.sin(Math.PI / 2), y: cy + lx * Math.sin(Math.PI / 2) + ly * Math.cos(Math.PI / 2) }
    expect(anchor.x).toBeCloseTo(30, 0)
    expect(anchor.y).toBeCloseTo(10, 0)
  })
})

describe('layerIntersectsRect / layersExtent', () => {
  const box = (patch = {}) => makeLayer({ x: 10, y: 10, w: 20, h: 10, ...patch })

  it('detects overlap with any corner order, including partial overlap and containment', () => {
    expect(layerIntersectsRect(box(), 0, 0, 12, 12)).toBe(true)
    expect(layerIntersectsRect(box(), 12, 12, 0, 0)).toBe(true)
    expect(layerIntersectsRect(box(), 0, 0, 100, 100)).toBe(true)
    expect(layerIntersectsRect(box(), 15, 12, 16, 13)).toBe(true) // rect inside the layer
  })

  it('rejects rectangles that miss', () => {
    expect(layerIntersectsRect(box(), 0, 0, 9, 9)).toBe(false)
    expect(layerIntersectsRect(box(), 31, 0, 40, 40)).toBe(false)
  })

  it('uses the rotated shape, not its bounding box', () => {
    // A thin 45° bar: the bounding-box corner is empty space.
    const bar = makeLayer({ x: 0, y: 45, w: 100, h: 4, rotation: 45 })
    expect(layerIntersectsRect(bar, 80, 12, 86, 18)).toBe(false) // top-right of the bounding box
    expect(layerIntersectsRect(bar, 45, 42, 55, 52)).toBe(true) // along the bar
  })

  it('layersExtent covers all layers', () => {
    const e = layersExtent([makeLayer({ x: 0, y: 0, w: 10, h: 10 }), makeLayer({ x: 20, y: 30, w: 10, h: 10 })])
    expect(e).toEqual({ cx: 15, cy: 20, w: 30, h: 40 })
  })
})

describe('line layers', () => {
  const line = (over = {}) => ({ ...makeShapeLayer('line', 10, 10, 40, 20), ...over })

  it('endpoints follow the box corners, flips and rotation', () => {
    expect(lineEndpoints(line())).toEqual([{ x: 10, y: 10 }, { x: 50, y: 30 }])
    const flipped = lineEndpoints(line({ flipY: true }))
    expect(flipped[0].x).toBeCloseTo(10)
    expect(flipped[0].y).toBeCloseTo(30)
    expect(flipped[1].y).toBeCloseTo(10)
    const turned = lineEndpoints(line({ w: 40, h: 1, rotation: 90, x: 0, y: 0 }))
    expect(turned[0].x).toBeCloseTo(20)
  })

  it('is only hit along the stroke, not across its bounding box', () => {
    const l = line()
    expect(layerContains(l, 30, 20)).toBe(true) // on the line
    expect(layerContains(l, 12, 11)).toBe(true)
    expect(layerContains(l, 48, 12)).toBe(false) // inside the box, far from the line
    expect(layerContains(l, 14, 26)).toBe(false)
    expect(layerContains(l, 30, 24)).toBe(false)
    expect(layerContains(l, 30, 24, 5)).toBe(true) // with a tolerance
    expect(layerContains(l, 100, 100, 5)).toBe(false)
  })

  it('marquee touches a line only where the line passes', () => {
    const l = line()
    expect(layerIntersectsRect(l, 25, 15, 35, 25)).toBe(true)
    expect(layerIntersectsRect(l, 40, 10, 50, 15)).toBe(false) // box corner, but no line
    expect(layerIntersectsRect(l, 0, 0, 12, 12)).toBe(true) // clips the end
    expect(layerIntersectsRect(l, 60, 60, 70, 70)).toBe(false)
  })
})

describe('paintOrder', () => {
  const [a, b, c] = [makeLayer(), makeLayer(), makeLayer()] // listed top-to-bottom
  it('paints bottom first', () => {
    expect(paintOrder([a, b, c]).map((l) => l.id)).toEqual([c.id, b.id, a.id])
  })
  it('paints the layer being cropped last, above everything', () => {
    expect(paintOrder([a, b, c], c.id).map((l) => l.id)).toEqual([b.id, a.id, c.id])
    expect(paintOrder([a, b, c], 999).map((l) => l.id)).toEqual([c.id, b.id, a.id])
  })
})

describe('skewed layers', () => {
  const skewedLayer = (patch = {}, x = 45, y = 0) => makeLayer({ x: 100, y: 50, w: 40, h: 20, effects: [{ ...makeEffect('skew'), x, y } as Effect], ...patch })

  it('their box is the bounds of the sheared picture, around the same centre', () => {
    const b = cropBox(skewedLayer())
    expect([b.x, b.y, b.w, b.h]).toEqual([90, 50, 60, 20])
    expect(cropBox(skewedLayer({}, 0, 45))).toMatchObject({ x: 100, y: 30, w: 40, h: 60 })
  })

  it('work for every layer kind, not only images', () => {
    for (const kind of ['image', 'uv', 'text', 'shape', 'drawing'] as const) {
      expect(cropBox(skewedLayer({ kind })).w).toBe(60)
    }
  })

  it('are hit, outlined and measured by that box', () => {
    const l = skewedLayer()
    expect(layerContains(l, 92, 60)).toBe(true) // past the picture's own box, inside the sheared bounds
    expect(layerContains(l, 88, 60)).toBe(false)
    expect(layerExtent(l)).toMatchObject({ cx: 120, cy: 60, w: 60, h: 20 })
    expect(layerIntersectsRect(l, 85, 55, 95, 65)).toBe(true)
  })

  it('resize against the bounds, keeping the shear', () => {
    const l = skewedLayer()
    const r = resizeLayer(l, 1, 0, 170, 60, false) // right edge of the bounds (150) dragged to 170
    const after = { ...l, ...r }
    const b = cropBox(after)
    expect(b.x).toBe(90)
    expect(Math.abs(b.x + b.w - 170)).toBeLessThanOrEqual(1)
    expect(after.h).toBe(20)
  })

  it('a crop and a skew combine in list order', () => {
    const l = makeLayer({ x: 100, y: 50, w: 40, h: 20, effects: [{ ...makeEffect('crop'), x: 0.5, y: 0, w: 0.5, h: 1 } as Effect, { ...makeEffect('skew'), x: 45 } as Effect] })
    const b = cropBox(l)
    expect([b.x, b.y, b.w, b.h]).toEqual([110, 50, 40, 20]) // right half (x 0…20 from centre) sheared: -10…30
    const back = fromCropBox(l, b)
    expect([back.x, back.y, back.w, back.h]).toEqual([100, 50, 40, 20])
  })

  it('fromCropBox inverts cropBox', () => {
    const l = skewedLayer()
    const b = cropBox(l)
    expect(fromCropBox(l, b)).toMatchObject({ x: 100, y: 50, w: 40, h: 20 })
  })
})

describe('hit-testing only what is shown around the canvas', () => {
  const straddling = makeLayer({ x: 80, y: 10, w: 40, h: 20 })
  const outside = makeLayer({ x: 150, y: 10, w: 40, h: 20 })

  it('counts a layer merely touching the canvas edge as outside', () => {
    expect(overlapsCanvas(straddling, 100, 100)).toBe(true)
    expect(overlapsCanvas(outside, 100, 100)).toBe(false)
    expect(overlapsCanvas(makeLayer({ x: 100, y: 10, w: 40, h: 20 }), 100, 100)).toBe(false)
    expect(overlapsCanvas(makeLayer({ x: 10, y: -20, w: 40, h: 20 }), 100, 100)).toBe(false)
  })

  it('ignores the hidden part of a layer sticking out, but not a layer entirely outside', () => {
    expect(shownContains(straddling, 90, 20, 100, 100)).toBe(true)
    expect(shownContains(straddling, 110, 20, 100, 100)).toBe(false)
    expect(shownContains(outside, 160, 20, 100, 100)).toBe(true)
  })

  it('applies the same to selection rectangles', () => {
    expect(shownIntersectsRect(straddling, 105, 0, 130, 50, 100, 100)).toBe(false)
    expect(shownIntersectsRect(straddling, 130, 50, 90, 0, 100, 100)).toBe(true)
    expect(shownIntersectsRect(outside, 140, 0, 160, 50, 100, 100)).toBe(true)
  })
})
