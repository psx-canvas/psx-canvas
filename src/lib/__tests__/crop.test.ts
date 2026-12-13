import { describe, expect, it } from 'vitest'
import { moveCrop, resizeCrop } from '../crop'
import { cropOf, FULL_CROP, isActive, makeEffect, renderEffects, withCrop, type CropEffect } from '../effects'
import { cropBox, fromCropBox, layerContains, layerExtent, layerIntersectsRect, resizeLayer } from '../layers'
import { makeLayer } from '../../test/helpers'

const rect = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }

describe('resizeCrop', () => {
  it('drags an edge and keeps the opposite one', () => {
    expect(resizeCrop(rect, 1, 0, 0.9, 0.5, false, 100, 100)).toEqual({ x: 0.25, y: 0.25, w: 0.65, h: 0.5 })
    expect(resizeCrop(rect, 0, -1, 0.5, 0.1, false, 100, 100)).toMatchObject({ y: 0.1, h: expect.closeTo(0.65) })
  })
  it('stays inside the picture and never collapses', () => {
    expect(resizeCrop(rect, 1, 1, 5, 5, false, 100, 100)).toMatchObject({ w: 0.75, h: 0.75 })
    expect(resizeCrop(rect, -1, -1, 0.9, 0.9, false, 100, 100).w).toBeGreaterThan(0)
  })
  it('keeps proportions with keep', () => {
    const wide = { x: 0.1, y: 0.1, w: 0.4, h: 0.2 } // 2:1 on a square box
    const r = resizeCrop(wide, 1, 1, 0.8, 0.9, true, 100, 100)
    expect(r.w / r.h).toBeCloseTo(2)
    expect(r.x).toBeCloseTo(0.1)
    expect(r.y).toBeCloseTo(0.1)
    const e = resizeCrop(wide, 1, 0, 0.7, 0.15, true, 100, 100)
    expect(e.w / e.h).toBeCloseTo(2)
    expect(e.y + e.h / 2).toBeCloseTo(0.2) // an edge grows about the other axis' centre
  })
  it('limits proportional growth to the picture', () => {
    const r = resizeCrop(rect, 1, 1, 3, 3, true, 100, 100)
    expect(r.x + r.w).toBeLessThanOrEqual(1 + 1e-9)
    expect(r.y + r.h).toBeLessThanOrEqual(1 + 1e-9)
    expect(r.w / r.h).toBeCloseTo(1)
  })
})

describe('moveCrop', () => {
  it('moves and clamps to the picture', () => {
    expect(moveCrop(rect, 0.1, -0.1)).toMatchObject({ x: expect.closeTo(0.35), y: expect.closeTo(0.15), w: 0.5, h: 0.5 })
    expect(moveCrop(rect, 5, 5)).toMatchObject({ x: 0.5, y: 0.5 })
    expect(moveCrop(rect, -5, -5)).toMatchObject({ x: 0, y: 0 })
  })
})

describe('crop effect', () => {
  it('is inactive for the whole picture and active otherwise', () => {
    expect(isActive(makeEffect('crop'))).toBe(false)
    expect(isActive({ ...(makeEffect('crop') as CropEffect), ...rect })).toBe(true)
  })
  it('withCrop adds, updates in place and removes', () => {
    const blur = makeEffect('blur')
    const added = withCrop([blur], rect)
    expect(added.map((e) => e.type)).toEqual(['blur', 'crop'])
    const moved = withCrop([makeEffect('crop'), blur].map((e, i) => (i === 0 ? { ...e, ...rect } : e)), { ...rect, x: 0.1 })
    expect(moved.map((e) => e.type)).toEqual(['crop', 'blur'])
    expect(cropOf({ effects: moved })).toMatchObject({ x: 0.1 })
    expect(withCrop(moved, FULL_CROP).map((e) => e.type)).toEqual(['blur'])
    expect(withCrop(undefined, null)).toEqual([])
  })
  it('a hidden crop is ignored', () => {
    expect(cropOf({ effects: [{ ...(makeEffect('crop') as CropEffect), ...rect, hidden: true }] })).toBeNull()
  })
  it('renders a bitmap the size of the box', () => {
    const src = document.createElement('canvas')
    src.width = src.height = 20
    const out = renderEffects(src, 20, 20, false, false, withCrop([], rect))
    expect(out).toMatchObject({ pad: 0 })
    expect(out!.canvas.width).toBe(20)
  })
  it('layers cannot be picked where the picture is cropped away', () => {
    const l = makeLayer({ x: 0, y: 0, w: 100, h: 100, effects: withCrop([], rect) })
    expect(layerContains(l, 50, 50)).toBe(true)
    expect(layerContains(l, 10, 10)).toBe(false)
    expect(layerContains(makeLayer({ w: 100, h: 100 }), 10, 10)).toBe(true)
  })
})

describe('a cropped layer acts like its kept area', () => {
  // 100×50 picture at (10, 20); the kept area is its right half: x 60–110, y 20–70.
  const layer = (patch = {}) => makeLayer({ x: 10, y: 20, w: 100, h: 50, effects: withCrop([], { x: 0.5, y: 0, w: 0.5, h: 1 }), ...patch })

  it('cropBox is the kept area; layers without a crop are returned as they are', () => {
    expect(cropBox(layer())).toMatchObject({ x: 60, y: 20, w: 50, h: 50 })
    const plain = makeLayer()
    expect(cropBox(plain)).toBe(plain)
  })
  it('cropBox follows rotation about the picture centre', () => {
    const l = layer({ rotation: 90 })
    const b = cropBox(l)
    // Picture centre (60, 45); the kept area's centre is 25 right of it, i.e. 25 below once turned.
    expect(b.x + b.w / 2).toBeCloseTo(60)
    expect(b.y + b.h / 2).toBeCloseTo(70)
  })
  it('fromCropBox inverts cropBox', () => {
    for (const rotation of [0, 30, 90, 200]) {
      const l = layer({ rotation })
      const r = fromCropBox(l, cropBox(l))
      expect(r.x).toBeCloseTo(l.x)
      expect(r.y).toBeCloseTo(l.y)
      expect(r.w).toBe(l.w)
      expect(r.h).toBe(l.h)
    }
  })
  it('extent, picking and marquee use the kept area only', () => {
    const l = layer()
    expect(layerExtent(l)).toMatchObject({ cx: 85, cy: 45, w: 50, h: 50 })
    expect(layerContains(l, 30, 45)).toBe(false)
    expect(layerContains(l, 100, 45)).toBe(true)
    expect(layerIntersectsRect(l, 0, 0, 50, 100)).toBe(false) // only touches the cut-away left half
    expect(layerIntersectsRect(l, 0, 0, 70, 100)).toBe(true)
  })
  it('resizing by the kept area scales the whole picture and keeps the opposite edge', () => {
    const l = layer()
    // Drag the kept area's right edge (x = 110) out to 160: it grows from 50 to 100 wide.
    const r = resizeLayer(l, 1, 0, 160, 45, false)
    expect(r.w).toBe(200)
    expect(r.h).toBe(50)
    const after = cropBox({ ...l, ...r })
    expect(after.x).toBeCloseTo(60) // the left edge stayed
    expect(after.w).toBe(100)
  })
})
