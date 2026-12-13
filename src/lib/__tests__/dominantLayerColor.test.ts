import { describe, expect, it, vi } from 'vitest'
import { makeLayer } from '../../test/helpers'
import { dominantLayerColor } from '../layers'

/** A layer whose bitmap reads back as the given RGBA pixels (the canvas mock holds none of its own). */
function layerOf(...pixels: number[][]) {
  const layer = makeLayer()
  const ctx = layer.canvas.getContext('2d')!
  vi.spyOn(ctx, 'getImageData').mockReturnValue({ data: new Uint8ClampedArray(pixels.flat()) } as ImageData)
  return layer
}

describe('dominantLayerColor', () => {
  it('counts the pixels of every layer together', () => {
    const red = [255, 0, 0, 255]
    const blue = [0, 0, 255, 255]
    expect(dominantLayerColor([layerOf(red, red), layerOf(blue, blue, blue)])).toBe('#0000ff')
  })

  it('is null for empty layers', () => {
    expect(dominantLayerColor([layerOf([0, 0, 0, 0])])).toBeNull()
  })
})
