import { describe, expect, it } from 'vitest'
import { chromaKeyPixels, hasTint } from '../chromaKey'

/** Keys the pixels against green with the default settings (unless overridden) and returns them. */
function key(pixels: number[][], { color = '#14ff0e', range = 75, softness = 30, spill = true } = {}) {
  const img = { data: new Uint8ClampedArray(pixels.map((p) => (p.length === 3 ? [...p, 255] : p)).flat()) }
  chromaKeyPixels(img, color, range, softness, spill)
  return pixels.map((_, i) => [...img.data.slice(i * 4, i * 4 + 4)])
}
const alphas = (out: number[][]) => out.map((p) => p[3])

describe('chromaKeyPixels', () => {
  it('removes light and dark shades of the backdrop', () => {
    expect(alphas(key([[20, 255, 14], [9, 180, 9], [5, 120, 5]]))).toEqual([0, 0, 0])
  })

  it('keeps colours without the tint, including ones near the backdrop in plain distance', () => {
    const car = [[255, 255, 255], [112, 125, 143], [26, 33, 47], [22, 85, 105], [0, 0, 0], [200, 30, 30]]
    expect(alphas(key(car, { spill: false }))).toEqual(car.map(() => 255))
  })

  it('makes partly tinted pixels partly transparent, and hard-edged with no softness', () => {
    const mix = [[100, 180, 100]]
    const soft = key(mix, { softness: 60 })[0][3]
    expect(soft).toBeGreaterThan(0)
    expect(soft).toBeLessThan(255)
    expect([0, 255]).toContain(key(mix, { softness: 0 })[0][3])
  })

  it('takes more with a larger range', () => {
    const faint = [[120, 160, 120]]
    expect(key(faint, { range: 40, softness: 0 })[0][3]).toBe(255)
    expect(key(faint, { range: 95, softness: 0 })[0][3]).toBe(0)
  })

  it('still removes the exact key colour at range 0 with no softness', () => {
    expect(alphas(key([[20, 255, 14]], { range: 0, softness: 0 }))).toEqual([0])
  })

  it('takes the colour cast off what remains, only when asked', () => {
    expect(key([[100, 130, 110]], { range: 0 })[0]).toEqual([100, 110, 110, 255])
    expect(key([[100, 130, 110]], { range: 0, spill: false })[0]).toEqual([100, 130, 110, 255])
  })

  it('works with other backdrops', () => {
    expect(alphas(key([[0, 0, 255], [20, 255, 14]], { color: '#0000ff' }))).toEqual([0, 255])
    // A two-channel key leaves a red subject's colour alone.
    expect(key([[200, 30, 30]], { color: '#ffff00' })[0]).toEqual([200, 30, 30, 255])
  })

  it('does nothing with an untinted key colour', () => {
    expect(alphas(key([[255, 255, 255]], { color: '#ffffff' }))).toEqual([255])
  })
})

describe('hasTint', () => {
  it('tells backdrop colours from black, gray and white', () => {
    expect(['#14ff0e', '#0000ff', '#ff00ff'].map(hasTint)).toEqual([true, true, true])
    expect(['#000000', '#808080', '#ffffff'].map(hasTint)).toEqual([false, false, false])
  })
})
