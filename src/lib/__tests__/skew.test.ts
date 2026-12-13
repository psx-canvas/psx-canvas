import { describe, expect, it } from 'vitest'
import { MAX_SKEW, makeEffect, type Effect } from '../effects'
import { effectRect, isNoSkew, shearRect, sizeForRect, skewFromHandle } from '../skew'

const fx = (type: 'skew' | 'crop', patch: object): Effect => ({ ...makeEffect(type), ...patch }) as Effect
const skew = (x: number, y = 0) => fx('skew', { x, y })
const crop = (x: number, y: number, w: number, h: number) => fx('crop', { x, y, w, h })
const box = (r: { x0: number; y0: number; x1: number; y1: number } | null) => r && [r.x0, r.y0, r.x1, r.y1]

describe('effectRect', () => {
  it('is null without an active crop or skew', () => {
    expect(effectRect({ w: 40, h: 20 })).toBeNull()
    expect(effectRect({ w: 40, h: 20, effects: [skew(0), makeEffect('blur')] })).toBeNull()
    expect(isNoSkew({ x: 0, y: 0 })).toBe(true)
  })

  it('a skew grows the area to the sheared bounds around the same centre', () => {
    expect(box(effectRect({ w: 40, h: 20, effects: [skew(45)] }))).toEqual([-30, -10, 30, 10])
    expect(box(effectRect({ w: 40, h: 20, effects: [skew(0, 45)] }))).toEqual([-20, -30, 20, 30])
    expect(box(effectRect({ w: 10, h: 10, effects: [skew(10)] }))).toEqual([-6, -5, 6, 5]) // tan 10° · 5 = 0.88 → 1
  })

  it('a crop keeps its part of the box', () => {
    expect(box(effectRect({ w: 40, h: 20, effects: [crop(0.5, 0, 0.5, 1)] }))).toEqual([0, -10, 20, 10])
  })

  it('applies crop and skew in list order', () => {
    const cropFirst = effectRect({ w: 40, h: 20, effects: [crop(0.5, 0, 0.5, 1), skew(45)] })
    // The right half (x 0…20) sheared about the box centre: rows slide ±10, so x spans -10…30.
    expect(box(cropFirst)).toEqual([-10, -10, 30, 10])
    const skewFirst = effectRect({ w: 40, h: 20, effects: [skew(45), crop(0.5, 0, 0.5, 1)] })
    // Sheared bounds (-30…30) cut down to the crop's own rectangle (0…20).
    expect(box(skewFirst)).toEqual([0, -10, 20, 10])
  })

  it('stops before a given effect', () => {
    const s = skew(45)
    const c = crop(0.5, 0, 0.5, 1)
    expect(box(effectRect({ w: 40, h: 20, effects: [c, s] }, s))).toEqual([0, -10, 20, 10])
    expect(effectRect({ w: 40, h: 20, effects: [s, c] }, s)).toBeNull()
  })

  it('ignores hidden effects', () => {
    expect(effectRect({ w: 40, h: 20, effects: [{ ...skew(45), hidden: true } as Effect] })).toBeNull()
  })
})

describe('shearRect', () => {
  it('rounds outwards to whole pixels', () => {
    expect(shearRect({ x0: -5, y0: -5, x1: 5, y1: 5 }, { x: 10, y: 0 })).toEqual({ x0: -6, x1: 6, y0: -5, y1: 5 })
  })
})

describe('sizeForRect', () => {
  it('inverts a skew', () => {
    const effects = [skew(45)]
    expect(sizeForRect(effects, 60, 20, 40, 20)).toEqual({ w: 40, h: 20 })
    expect(sizeForRect(effects, 90, 40, 40, 20)).toEqual({ w: 50, h: 40 }) // 50 + 40 = 90
  })

  it('inverts a crop and a crop + skew together', () => {
    expect(sizeForRect([crop(0.5, 0, 0.5, 1)], 40, 40, 40, 20)).toEqual({ w: 80, h: 40 })
    const effects = [crop(0, 0, 0.5, 1), skew(20, -10)]
    const r = effectRect({ w: 60, h: 30, effects })!
    const got = sizeForRect(effects, r.x1 - r.x0, r.y1 - r.y0, 40, 20)
    expect(Math.abs(got.w - 60)).toBeLessThanOrEqual(2)
    expect(Math.abs(got.h - 30)).toBeLessThanOrEqual(2)
  })

  it('never goes below one pixel, and survives steep shears on both axes', () => {
    expect(sizeForRect([skew(45)], 5, 20, 40, 20).w).toBe(1)
    const r = sizeForRect([skew(60, 60)], 100, 100, 20, 20)
    expect(r.w).toBeGreaterThanOrEqual(1)
    expect(Number.isFinite(r.h)).toBe(true)
  })
})

describe('skewFromHandle', () => {
  const start = { x: 0, y: 0 }
  const r = { x0: -20, y0: -10, x1: 20, y1: 10 }
  it('slides the top/bottom edge sideways: its midpoint follows the pointer', () => {
    expect(skewFromHandle(start, 0, -1, 10, -10, r)).toEqual({ x: -45, y: 0 })
    expect(skewFromHandle(start, 0, 1, 10, 10, r)).toEqual({ x: 45, y: 0 })
  })

  it('slides the left/right edges vertically and leaves the other angle alone', () => {
    expect(skewFromHandle({ x: 12, y: 0 }, 1, 0, 20, 20, r)).toEqual({ x: 12, y: 45 })
    expect(skewFromHandle({ x: 0, y: 7 }, 0, 1, 5, 10, r).y).toBe(7)
  })

  it('corner handles set both angles', () => {
    expect(skewFromHandle(start, 1, 1, 30, 30, r)).toEqual({ x: 45, y: 45 })
  })

  it('works on a cropped input rectangle off the centre', () => {
    // Bottom edge of a rect spanning y -10…30 sits at y = 30; the pointer 30px right of its middle (x = 10) → 45°.
    expect(skewFromHandle(start, 0, 1, 40, 30, { x0: 0, y0: -10, x1: 20, y1: 30 })).toEqual({ x: 45, y: 0 })
    // An edge on the shear's axis (y = 0) cannot move sideways.
    expect(skewFromHandle({ x: 9, y: 0 }, 0, -1, 40, 0, { x0: 0, y0: 0, x1: 20, y1: 30 }).x).toBe(9)
  })

  it('is limited to the maximum skew', () => {
    expect(skewFromHandle(start, 0, 1, 500, 10, r).x).toBe(MAX_SKEW)
    expect(skewFromHandle(start, 0, -1, 500, -10, r).x).toBe(-MAX_SKEW)
  })
})
