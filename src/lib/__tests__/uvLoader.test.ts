import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBitmap, makeFile } from '../../test/helpers'
import { isImageFile, isUVFile, loadImageLayer, loadUVLayer } from '../uvLoader'

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><rect width="100" height="50"/></svg>'

beforeEach(() => {
  // 20×10 bitmap for every raster file.
  vi.stubGlobal('createImageBitmap', async () => fakeBitmap(20, 10))
  // Images "decode" immediately; URLs are fake in jsdom.
  vi.stubGlobal('Image', function () {
    const img = document.createElement('img')
    Object.defineProperty(img, 'src', {
      set: () => {
        queueMicrotask(() => img.onload?.(new Event('load')))
      },
    })
    return img
  })
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
})

describe('file type checks', () => {
  it('isUVFile accepts png/svg by extension or mime', () => {
    expect(isUVFile(makeFile('a.PNG'))).toBe(true)
    expect(isUVFile(makeFile('a.svg'))).toBe(true)
    expect(isUVFile(makeFile('blob', 'image/png'))).toBe(true)
    expect(isUVFile(makeFile('blob', 'image/svg+xml'))).toBe(true)
    expect(isUVFile(makeFile('a.jpg', 'image/jpeg'))).toBe(false)
  })

  it('isImageFile accepts raster, svg and any image/* mime', () => {
    for (const n of ['a.png', 'a.jpg', 'a.jpeg', 'a.webp', 'a.gif', 'a.bmp', 'a.avif', 'a.svg']) {
      expect(isImageFile(makeFile(n))).toBe(true)
    }
    expect(isImageFile(makeFile('weird', 'image/tiff'))).toBe(true)
    expect(isImageFile(makeFile('a.txt', 'text/plain'))).toBe(false)
  })
})

describe('loadUVLayer', () => {
  it('rejects unsupported files', async () => {
    await expect(loadUVLayer(makeFile('a.jpg', 'image/jpeg'), 64, 64)).rejects.toThrow(/PNG or SVG/)
  })

  it('upscales a PNG to fit the texture, centred, locked, kind uv, named after the file', async () => {
    const l = await loadUVLayer(makeFile('layout.png', 'image/png'), 100, 100)
    expect(l).toMatchObject({ kind: 'uv', locked: true, visible: true, opacity: 1, name: 'layout', w: 100, h: 50, x: 0, y: 25 })
  })

  it('renders an SVG at the target size preserving its aspect ratio', async () => {
    const l = await loadUVLayer(makeFile('u.svg', 'image/svg+xml', SVG), 200, 200)
    expect(l).toMatchObject({ kind: 'uv', w: 200, h: 100, x: 0, y: 50 })
  })

  it('rejects invalid SVGs and SVGs without a size', async () => {
    await expect(loadUVLayer(makeFile('u.svg', '', 'not xml <'), 64, 64)).rejects.toThrow(/Invalid SVG/)
    await expect(
      loadUVLayer(makeFile('u.svg', '', '<svg xmlns="http://www.w3.org/2000/svg"/>'), 64, 64),
    ).rejects.toThrow(/no size/)
  })

  it('falls back to width/height when there is no viewBox', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="100"/>'
    const l = await loadUVLayer(makeFile('u.svg', '', svg), 100, 100)
    expect(l).toMatchObject({ w: 50, h: 100 })
  })
})

describe('loadImageLayer', () => {
  it('keeps native size when it fits, centred, unlocked, kind image', async () => {
    const l = await loadImageLayer(makeFile('pic.png', 'image/png'), 100, 100)
    expect(l).toMatchObject({ kind: 'image', locked: false, name: 'pic', w: 20, h: 10, x: 40, y: 45 })
  })

  it('shrinks images larger than the texture', async () => {
    const l = await loadImageLayer(makeFile('pic.png', 'image/png'), 10, 10)
    expect(l).toMatchObject({ w: 10, h: 5 })
  })

  it('does not upscale SVGs beyond their natural size', async () => {
    const l = await loadImageLayer(makeFile('v.svg', 'image/svg+xml', SVG), 1000, 1000)
    expect(l).toMatchObject({ w: 100, h: 50 })
  })

  it('rejects non-images and reports undecodable rasters', async () => {
    await expect(loadImageLayer(makeFile('a.txt', 'text/plain'), 64, 64)).rejects.toThrow(/Unsupported/)
    vi.stubGlobal('createImageBitmap', async () => {
      throw new Error('boom')
    })
    await expect(loadImageLayer(makeFile('a.png', 'image/png'), 64, 64)).rejects.toThrow('Could not decode the image')
  })
})
