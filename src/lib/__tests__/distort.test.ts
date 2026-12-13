import { describe, expect, it } from 'vitest'
import { dragQuad, FULL_QUAD, isFullQuad, isValidQuad, squareToQuad, warpPixels, type Quad } from '../distort'
import { distortOf, isActive, makeEffect, withDistort, type Effect } from '../effects'
import { effectRect } from '../skew'

const trapezoid: Quad = [{ x: 0.25, y: 0 }, { x: 0.75, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]

describe('quads', () => {
  it('only accepts convex quads in corner order', () => {
    expect(isValidQuad(FULL_QUAD)).toBe(true)
    expect(isValidQuad(trapezoid)).toBe(true)
    expect(isValidQuad([FULL_QUAD[0], FULL_QUAD[2], FULL_QUAD[1], FULL_QUAD[3]])).toBe(false)
    expect(isValidQuad([FULL_QUAD[0], FULL_QUAD[0], FULL_QUAD[2], FULL_QUAD[3]])).toBe(false)
    expect(isValidQuad(undefined)).toBe(false)
    expect(isFullQuad(FULL_QUAD)).toBe(true)
    expect(isFullQuad(trapezoid)).toBe(false)
  })

  it('maps the unit square onto the quad corners, with perspective', () => {
    const map = squareToQuad(trapezoid)
    FULL_QUAD.forEach((c, i) => {
      expect(map(c.x, c.y).x).toBeCloseTo(trapezoid[i].x)
      expect(map(c.x, c.y).y).toBeCloseTo(trapezoid[i].y)
    })
    // The narrow top is further away, so the middle of the picture sits above the middle of the quad.
    expect(map(0.5, 0.5).y).toBeCloseTo(1 / 3)
  })

  it('a corner moves alone, an edge takes both corners, within the box', () => {
    const corner = dragQuad(FULL_QUAD, -1, -1, 0.25, 0.1)!
    expect(corner[0]).toEqual({ x: 0.25, y: 0.1 })
    expect(corner.slice(1)).toEqual(FULL_QUAD.slice(1))
    const edge = dragQuad(FULL_QUAD, 0, -1, 0.5, 0.25)!
    expect(edge).toEqual([{ x: 0, y: 0.25 }, { x: 1, y: 0.25 }, FULL_QUAD[2], FULL_QUAD[3]])
    expect(dragQuad(FULL_QUAD, -1, -1, -0.5, -0.5)).toEqual(FULL_QUAD)
  })

  it('refuses a drag that would fold the quad', () => {
    expect(dragQuad(FULL_QUAD, -1, -1, 0.9, 0.9)).toBeNull()
  })
})

describe('warpPixels', () => {
  const W = 4
  const H = 4
  // Each pixel's red is its index.
  const src = Uint8ClampedArray.from({ length: W * H * 4 }, (_, i) => (i % 4 === 0 ? i / 4 : 255))
  const reds = (out: Uint8ClampedArray) => Array.from({ length: W * H }, (_, i) => out[i * 4])

  it('leaves the picture alone for the full quad', () => {
    const out = new Uint8ClampedArray(src.length)
    warpPixels(src, out, W, H, FULL_QUAD)
    expect(out).toEqual(src)
  })

  it('stretches the marked area over the whole box', () => {
    const out = new Uint8ClampedArray(src.length)
    // The top-left quarter.
    warpPixels(src, out, W, H, [{ x: 0, y: 0 }, { x: 0.5, y: 0 }, { x: 0.5, y: 0.5 }, { x: 0, y: 0.5 }])
    expect(reds(out)).toEqual([0, 0, 1, 1, 0, 0, 1, 1, 4, 4, 5, 5, 4, 4, 5, 5])
  })
})

describe('distort effect', () => {
  it('is active only for a valid, changed quad', () => {
    const fx = makeEffect('distort')
    expect(isActive(fx)).toBe(false)
    expect(isActive({ ...fx, points: trapezoid } as Effect)).toBe(true)
    expect(isActive({ ...fx, points: undefined } as unknown as Effect)).toBe(false)
  })

  it('withDistort adds, updates and removes the effect', () => {
    const added = withDistort(undefined, trapezoid)
    expect(distortOf({ effects: added })).toEqual(trapezoid)
    expect(withDistort(added, trapezoid)).toHaveLength(1)
    expect(withDistort(added, FULL_QUAD)).toEqual([])
    expect(withDistort(added, null)).toEqual([])
  })

  it('fills the whole layer box again, undoing an earlier crop for geometry', () => {
    const crop = { ...makeEffect('crop'), x: 0, y: 0, w: 0.5, h: 1 } as Effect
    const distort = { ...makeEffect('distort'), points: trapezoid } as Effect
    expect(effectRect({ w: 40, h: 20, effects: [crop, distort] })).toBeNull()
    expect(effectRect({ w: 40, h: 20, effects: [distort, crop] })).toEqual({ x0: -20, y0: -10, x1: 0, y1: 10 })
  })
})
