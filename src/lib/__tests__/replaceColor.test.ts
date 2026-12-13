import { describe, expect, it } from 'vitest'
import { dominantColor, replaceColorPixels } from '../replaceColor'

const px = (...pixels: number[][]) => ({ data: new Uint8ClampedArray(pixels.flat()) })

describe('dominantColor', () => {
  it('returns the most common colour across all images, ignoring transparent pixels', () => {
    const a = px([0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [255, 0, 0, 255])
    const b = px([0, 0, 255, 255], [0, 0, 255, 255])
    expect(dominantColor([a, b])).toBe('#0000ff')
  })

  it('weighs pixels by opacity', () => {
    expect(dominantColor([px([1, 1, 1, 40], [1, 1, 1, 40], [2, 2, 2, 255])])).toBe('#020202')
  })

  it('is null when there is nothing to pick from', () => {
    expect(dominantColor([px([9, 9, 9, 0])])).toBeNull()
    expect(dominantColor([])).toBeNull()
  })
})

describe('replaceColorPixels', () => {
  it('replaces only the exact colour at 0 tolerance', () => {
    const img = px([10, 20, 30, 255], [11, 20, 30, 255])
    replaceColorPixels(img, '#0a141e', '#ff0000', 0)
    expect([...img.data]).toEqual([255, 0, 0, 255, 11, 20, 30, 255])
  })

  it('takes nearby shades as the tolerance grows', () => {
    const img = px([20, 255, 14, 255], [40, 235, 30, 255], [255, 0, 255, 255])
    replaceColorPixels(img, '#14ff0e', '#000000', 10)
    expect([...img.data]).toEqual([0, 0, 0, 255, 0, 0, 0, 255, 255, 0, 255, 255])
  })

  it('replaces everything at 100', () => {
    const img = px([255, 255, 255, 255])
    replaceColorPixels(img, '#000000', '#123456', 100)
    expect([...img.data]).toEqual([0x12, 0x34, 0x56, 255])
  })

  it('removes the colour with a transparent replacement', () => {
    const img = px([20, 255, 14, 255])
    replaceColorPixels(img, '#14ff0e', '#ffffff00', 0)
    expect(img.data[3]).toBe(0)
  })

  it('keeps soft edges soft and leaves empty pixels alone', () => {
    const img = px([0, 0, 0, 100], [0, 0, 0, 0])
    replaceColorPixels(img, '#000000', '#ffffff', 0)
    expect([...img.data]).toEqual([255, 255, 255, 100, 0, 0, 0, 0])
  })
})
