import { describe, expect, it } from 'vitest'
import { ditherPixels, grayscalePixels, invertPixels, noisePixels, pixelatePixels, posterizePixels, sharpenPixels, type Pixels } from '../filters'

const img = (w: number, h: number, fill: number[] = [0, 0, 0, 255]): Pixels => {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) data.set(fill, i * 4)
  return { data, width: w, height: h }
}
const px = (i: Pixels, x: number, y: number) => Array.from(i.data.slice((y * i.width + x) * 4, (y * i.width + x) * 4 + 4))
const put = (i: Pixels, x: number, y: number, c: number[]) => i.data.set(c, (y * i.width + x) * 4)

describe('pixelatePixels', () => {
  it('averages each block', () => {
    const i = img(4, 4)
    put(i, 0, 0, [200, 0, 0, 255])
    put(i, 1, 0, [100, 0, 0, 255])
    pixelatePixels(i, 2)
    expect(px(i, 0, 0)).toEqual([75, 0, 0, 255]) // (200+100+0+0)/4
    expect(px(i, 1, 1)).toEqual([75, 0, 0, 255])
    expect(px(i, 2, 0)).toEqual([0, 0, 0, 255])
  })
  it('anchors the grid at the origin and handles partial edge blocks', () => {
    const i = img(5, 1)
    ;[0, 10, 20, 30, 40].forEach((v, x) => put(i, x, 0, [v, 0, 0, 255]))
    pixelatePixels(i, 2, 1, 0) // blocks: [0] [1,2] [3,4]
    expect(px(i, 0, 0)[0]).toBe(0)
    expect(px(i, 1, 0)[0]).toBe(15)
    expect(px(i, 2, 0)[0]).toBe(15)
    expect(px(i, 4, 0)[0]).toBe(35)
  })
  it('does not spill alpha outside the layer box', () => {
    const i = img(7, 1, [0, 0, 0, 0])
    for (let x = 2; x < 5; x++) put(i, x, 0, [90, 0, 0, 255]) // box is x 2..4, grid of 2 straddles it
    pixelatePixels(i, 2, 2, 0, { x: 2, y: 0, w: 3, h: 1 })
    expect(px(i, 1, 0)[3]).toBe(0)
    expect(px(i, 5, 0)[3]).toBe(0)
    expect(px(i, 4, 0)[3]).toBe(255)
  })
  it('weights colour by alpha so transparent pixels do not darken it', () => {
    const i = img(2, 1, [0, 0, 0, 0])
    put(i, 0, 0, [200, 100, 50, 255])
    pixelatePixels(i, 2)
    expect(px(i, 1, 0)).toEqual([200, 100, 50, 128])
  })
  it('size 1 does nothing', () => {
    const i = img(2, 1)
    put(i, 0, 0, [9, 9, 9, 255])
    pixelatePixels(i, 1)
    expect(px(i, 0, 0)).toEqual([9, 9, 9, 255])
  })
})

describe('posterizePixels', () => {
  it('snaps to evenly spaced levels and keeps alpha', () => {
    const i = img(3, 1)
    put(i, 0, 0, [10, 130, 250, 77])
    put(i, 1, 0, [127, 128, 255, 255])
    posterizePixels(i, 2)
    expect(px(i, 0, 0)).toEqual([0, 255, 255, 77])
    expect(px(i, 1, 0)).toEqual([0, 255, 255, 255])
    const j = img(1, 1, [100, 100, 100, 255])
    posterizePixels(j, 4)
    expect(px(j, 0, 0)[0]).toBe(85)
  })
})

describe('ditherPixels', () => {
  const grey = (v: number, w = 8, h = 8) => img(w, h, [v, v, v, 255])
  const levelsUsed = (i: Pixels) => new Set(Array.from({ length: i.width * i.height }, (_, p) => i.data[p * 4]))
  const mean = (i: Pixels) => Array.from({ length: i.width * i.height }, (_, p) => i.data[p * 4]).reduce((a, b) => a + b, 0) / (i.width * i.height)

  it('ordered: only emits the allowed levels, mixing them to approximate mid-grey', () => {
    const i = grey(128)
    ditherPixels(i, 'ordered', 2)
    expect([...levelsUsed(i)].sort()).toEqual([0, 255])
    expect(mean(i)).toBeGreaterThan(110)
    expect(mean(i)).toBeLessThan(145)
  })
  it('ordered: pure black / white stay put, and the pattern is anchored to the origin', () => {
    const b = grey(0)
    ditherPixels(b, 'ordered', 2)
    expect([...levelsUsed(b)]).toEqual([0])
    const a = grey(100), c = grey(100)
    ditherPixels(a, 'ordered', 2, 0, 0)
    ditherPixels(c, 'ordered', 2, 1, 0)
    expect(Array.from(a.data)).not.toEqual(Array.from(c.data))
  })
  it('diffusion: emits only allowed levels and preserves the average tone', () => {
    const i = grey(64, 16, 16)
    ditherPixels(i, 'diffusion', 2)
    expect([...levelsUsed(i)].sort()).toEqual([0, 255])
    expect(mean(i)).toBeGreaterThan(55)
    expect(mean(i)).toBeLessThan(73)
  })
  it('skips transparent pixels', () => {
    const i = img(2, 1, [50, 50, 50, 0])
    ditherPixels(i, 'ordered', 2)
    ditherPixels(i, 'diffusion', 2)
    expect(px(i, 0, 0)).toEqual([50, 50, 50, 0])
  })
})

describe('invert / grayscale', () => {
  it('invert flips colour, not alpha', () => {
    const i = img(1, 1, [10, 200, 255, 90])
    invertPixels(i)
    expect(px(i, 0, 0)).toEqual([245, 55, 0, 90])
  })
  it('grayscale blends towards luminance', () => {
    const full = img(1, 1, [255, 0, 0, 255])
    grayscalePixels(full, 100)
    expect(px(full, 0, 0)[0]).toBe(px(full, 0, 0)[1])
    expect(px(full, 0, 0)[1]).toBe(px(full, 0, 0)[2])
    const none = img(1, 1, [255, 0, 0, 255])
    grayscalePixels(none, 0)
    expect(px(none, 0, 0)).toEqual([255, 0, 0, 255])
    const half = img(1, 1, [255, 0, 0, 255])
    grayscalePixels(half, 50)
    expect(px(half, 0, 0)[0]).toBeGreaterThan(px(half, 0, 0)[1])
  })
})

describe('noisePixels', () => {
  it('is deterministic, leaves alpha and transparent pixels alone, and scales with amount', () => {
    const a = img(8, 8, [128, 128, 128, 255]), b = img(8, 8, [128, 128, 128, 255])
    noisePixels(a, 30, true)
    noisePixels(b, 30, true)
    expect(Array.from(a.data)).toEqual(Array.from(b.data))
    expect(a.data[3]).toBe(255)
    const spread = (i: Pixels) => Math.max(...Array.from(i.data).filter((_, k) => k % 4 === 0)) - Math.min(...Array.from(i.data).filter((_, k) => k % 4 === 0))
    const big = img(8, 8, [128, 128, 128, 255])
    noisePixels(big, 100, true)
    expect(spread(big)).toBeGreaterThan(spread(a))
    const clear = img(2, 2, [128, 128, 128, 0])
    noisePixels(clear, 100, true)
    expect(px(clear, 0, 0)).toEqual([128, 128, 128, 0])
  })
  it('mono keeps channels equal; colour noise does not', () => {
    const m = img(8, 8, [128, 128, 128, 255])
    noisePixels(m, 50, true)
    expect(Array.from({ length: 64 }, (_, p) => m.data[p * 4] === m.data[p * 4 + 1] && m.data[p * 4] === m.data[p * 4 + 2]).every(Boolean)).toBe(true)
    const c = img(8, 8, [128, 128, 128, 255])
    noisePixels(c, 50, false)
    expect(Array.from({ length: 64 }, (_, p) => c.data[p * 4] !== c.data[p * 4 + 1]).some(Boolean)).toBe(true)
  })
  it('is anchored to the origin (same pixel of the box, same grain)', () => {
    const a = img(8, 8, [128, 128, 128, 255]), b = img(10, 10, [128, 128, 128, 255])
    noisePixels(a, 40, true, 0, 0)
    noisePixels(b, 40, true, 2, 2)
    expect(px(b, 2, 2)).toEqual(px(a, 0, 0))
    expect(px(b, 5, 4)).toEqual(px(a, 3, 2))
  })
})

describe('sharpenPixels', () => {
  const edge = () => {
    const i = img(5, 1, [100, 100, 100, 255])
    for (let x = 3; x < 5; x++) put(i, x, 0, [150, 150, 150, 255])
    return i
  }
  it('exaggerates edges and leaves flat areas alone', () => {
    const i = edge()
    sharpenPixels(i, 100)
    expect(px(i, 2, 0)[0]).toBeLessThan(100) // dark side gets darker
    expect(px(i, 3, 0)[0]).toBeGreaterThan(150) // bright side brighter
    expect(px(i, 0, 0)[0]).toBe(100)
    expect(px(i, 4, 0)[0]).toBe(150)
  })
  it('amount 0 does nothing, and alpha / transparent pixels are untouched', () => {
    const i = edge()
    sharpenPixels(i, 0)
    expect(px(i, 3, 0)[0]).toBe(150)
    const t = img(3, 1, [100, 100, 100, 255])
    put(t, 1, 0, [200, 200, 200, 0])
    sharpenPixels(t, 100)
    expect(px(t, 1, 0)).toEqual([200, 200, 200, 0])
    expect(px(t, 0, 0)).toEqual([100, 100, 100, 255]) // transparent neighbour counts as itself: no halo
  })
})
