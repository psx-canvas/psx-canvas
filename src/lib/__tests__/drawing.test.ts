import { describe, expect, it, vi } from 'vitest'
import { makeEffect } from '../effects'
import { makeLayer } from '../../test/helpers'
import { brushFootprint, canDrawOn, DEFAULT_PENCIL, linePixels, makeDrawingLayer, sameDrawing, strokeLayer, trimDrawing, floodFill, fillLayer } from '../drawing'

const pencil = { color: '#ff0000', width: 1 }

describe('linePixels', () => {
  it('is a single pixel for a dot', () => {
    expect(linePixels({ x: 3, y: 4 }, { x: 3, y: 4 })).toEqual([{ x: 3, y: 4 }])
  })
  it('covers every pixel between two points, ends included, in either direction', () => {
    expect(linePixels({ x: 0, y: 0 }, { x: 3, y: 0 }).map((p) => p.x)).toEqual([0, 1, 2, 3])
    expect(linePixels({ x: 3, y: 0 }, { x: 0, y: 0 }).map((p) => p.x)).toEqual([3, 2, 1, 0])
    const diag = linePixels({ x: 0, y: 0 }, { x: 4, y: 2 })
    expect(diag[0]).toEqual({ x: 0, y: 0 })
    expect(diag.at(-1)).toEqual({ x: 4, y: 2 })
    expect(diag).toHaveLength(5)
  })
})

describe('defaults', () => {
  it('the pencil starts grey and 1px wide', () => {
    expect(DEFAULT_PENCIL).toEqual({ color: '#979797', width: 1 })
  })
})

describe('makeDrawingLayer', () => {
  it('is an empty layer called Drawing', () => {
    const l = makeDrawingLayer()
    expect(l).toMatchObject({ name: 'Drawing', kind: 'drawing', visible: true, locked: false, opacity: 1 })
    expect(l.canvas.width).toBe(0)
  })
})

describe('strokeLayer', () => {
  it('a first dot sizes the layer to the brush', () => {
    const l = strokeLayer(makeDrawingLayer(), { x: 5, y: 7 }, { x: 5, y: 7 }, pencil)
    expect(l).toMatchObject({ x: 5, y: 7, w: 1, h: 1 })
    expect(l.canvas).toMatchObject({ width: 1, height: 1 })
  })

  it('a first stroke bounds the layer tightly', () => {
    const l = strokeLayer(makeDrawingLayer(), { x: 2, y: 3 }, { x: 6, y: 9 }, pencil)
    expect(l).toMatchObject({ x: 2, y: 3, w: 5, h: 7 })
  })

  it('a wider brush is centred on the path', () => {
    const l = strokeLayer(makeDrawingLayer(), { x: 10, y: 10 }, { x: 10, y: 10 }, { ...pencil, width: 4 })
    expect(l).toMatchObject({ x: 8, y: 8, w: 4, h: 4 })
  })

  it('later strokes grow the layer to include old and new pixels, and keep the id', () => {
    const a = strokeLayer(makeDrawingLayer(), { x: 10, y: 10 }, { x: 12, y: 10 }, pencil)
    const b = strokeLayer(a, { x: 4, y: 14 }, { x: 4, y: 14 }, pencil)
    expect(b).toMatchObject({ id: a.id, x: 4, y: 10, w: 9, h: 5 })
    expect(b.canvas).not.toBe(a.canvas) // layers are immutable: a new bitmap
  })

  it('a stroke inside the layer leaves its bounds alone', () => {
    const a = strokeLayer(makeDrawingLayer(), { x: 0, y: 0 }, { x: 9, y: 9 }, pencil)
    expect(strokeLayer(a, { x: 3, y: 3 }, { x: 4, y: 4 }, pencil)).toMatchObject({ x: 0, y: 0, w: 10, h: 10 })
  })

  it('a rotated, flipped drawing is flattened to an upright layer covering its old extent', () => {
    const rotated = makeLayer({ kind: 'drawing', x: 0, y: 0, w: 10, h: 10, rotation: 90, flipX: true })
    const l = strokeLayer(rotated, { x: 1, y: 1 }, { x: 1, y: 1 }, pencil)
    expect(l).toMatchObject({ rotation: 0, flipX: false, flipY: false })
    expect(l.w).toBe(l.canvas.width)
    expect(l.h).toBe(l.canvas.height)
    expect(l.w).toBeGreaterThanOrEqual(10)
  })

  it('does not touch the original layer', () => {
    const a = strokeLayer(makeDrawingLayer(), { x: 1, y: 1 }, { x: 2, y: 2 }, pencil)
    const snapshot = { ...a }
    strokeLayer(a, { x: 20, y: 20 }, { x: 25, y: 25 }, pencil)
    expect(a).toEqual(snapshot)
  })
})

describe('canDrawOn', () => {
  it('accepts only visible, unlocked drawing layers', () => {
    expect(canDrawOn(makeLayer({ kind: 'drawing' }))).toBe(true)
    expect(canDrawOn(makeLayer({ kind: 'image' }))).toBe(false)
    expect(canDrawOn(makeLayer({ kind: 'drawing', locked: true }))).toBe(false)
    expect(canDrawOn(makeLayer({ kind: 'drawing', visible: false }))).toBe(false)
    expect(canDrawOn(undefined)).toBe(false)
  })
})

describe('strokeLayer with an owned bitmap', () => {
  it('paints inside it in place: same bitmap, new layer object', () => {
    const a = strokeLayer(makeDrawingLayer(), { x: 0, y: 0 }, { x: 9, y: 9 }, pencil)
    const fill = vi.spyOn(a.canvas.getContext('2d')!, 'fillRect')
    fill.mockClear()
    const b = strokeLayer(a, { x: 3, y: 3 }, { x: 4, y: 3 }, pencil, a.canvas)
    expect(b.canvas).toBe(a.canvas)
    expect(b).not.toBe(a)
    expect(fill).toHaveBeenCalledTimes(2) // only the new segment, no full copy
  })

  it('still grows into a new bitmap when the stroke leaves the layer', () => {
    const a = strokeLayer(makeDrawingLayer(), { x: 0, y: 0 }, { x: 9, y: 9 }, pencil)
    const b = strokeLayer(a, { x: 20, y: 20 }, { x: 21, y: 20 }, pencil, a.canvas)
    expect(b.canvas).not.toBe(a.canvas)
    expect(b).toMatchObject({ x: 0, y: 0, w: 22, h: 21 })
  })

  it('never paints into a bitmap it was not told it owns', () => {
    const a = strokeLayer(makeDrawingLayer(), { x: 0, y: 0 }, { x: 9, y: 9 }, pencil)
    expect(strokeLayer(a, { x: 3, y: 3 }, { x: 4, y: 3 }, pencil).canvas).not.toBe(a.canvas)
    expect(strokeLayer(a, { x: 3, y: 3 }, { x: 4, y: 3 }, pencil, document.createElement('canvas')).canvas).not.toBe(a.canvas)
  })

  it('copies instead when the layer has effects (their results are cached per bitmap)', () => {
    const a = { ...strokeLayer(makeDrawingLayer(), { x: 0, y: 0 }, { x: 9, y: 9 }, pencil), effects: [makeEffect('blur')] }
    expect(strokeLayer(a, { x: 3, y: 3 }, { x: 4, y: 3 }, pencil, a.canvas).canvas).not.toBe(a.canvas)
  })

  it('copies a rotated layer instead (flattening it)', () => {
    const a = { ...strokeLayer(makeDrawingLayer(), { x: 0, y: 0 }, { x: 9, y: 9 }, pencil), rotation: 90 }
    const b = strokeLayer(a, { x: 3, y: 3 }, { x: 4, y: 3 }, pencil, a.canvas)
    expect(b.canvas).not.toBe(a.canvas)
    expect(b.rotation).toBe(0)
  })
})

describe('sameDrawing', () => {
  const a = strokeLayer(makeDrawingLayer(), { x: 0, y: 0 }, { x: 4, y: 4 }, pencil)
  const copy = (data: number[]) => {
    const l = { ...a, canvas: document.createElement('canvas') }
    l.canvas.width = a.canvas.width
    l.canvas.height = a.canvas.height
    const bytes = new Uint8ClampedArray(a.canvas.width * a.canvas.height * 4)
    bytes.set(data)
    vi.spyOn(l.canvas.getContext('2d')!, 'getImageData').mockReturnValue({ data: bytes } as ImageData)
    return l
  }

  it('is true for the same bitmap and for equal pixels', () => {
    expect(sameDrawing(a, { ...a })).toBe(true)
    expect(sameDrawing(copy([255, 0, 0, 255]), copy([255, 0, 0, 255]))).toBe(true)
  })

  it('is false when a pixel differs', () => {
    expect(sameDrawing(copy([255, 0, 0, 255]), copy([0, 255, 0, 255]))).toBe(false)
  })

  it('is false when the box differs', () => {
    expect(sameDrawing(a, { ...a, x: 1 })).toBe(false)
    expect(sameDrawing(a, strokeLayer(a, { x: 9, y: 9 }, { x: 9, y: 9 }, pencil))).toBe(false)
  })
})

describe('erasing', () => {
  const drawn = () => strokeLayer(makeDrawingLayer(), { x: 0, y: 0 }, { x: 9, y: 9 }, pencil)

  it('clears the brush square on a copy and keeps the layer box', () => {
    const a = drawn()
    const ctx = a.canvas.getContext('2d')!
    const clear = vi.spyOn(ctx, 'clearRect')
    const b = strokeLayer(a, { x: 5, y: 5 }, { x: 5, y: 5 }, { ...pencil, width: 3 }, undefined, true)
    expect(b).toMatchObject({ id: a.id, x: 0, y: 0, w: 10, h: 10 })
    expect(b.canvas).not.toBe(a.canvas)
    const out = b.canvas.getContext('2d')!.clearRect as unknown as { mock: { calls: number[][] } }
    expect(out.mock.calls.at(-1)).toEqual([4, 4, 3, 3])
    expect(clear).not.toHaveBeenCalled() // the original bitmap is untouched
  })

  it('never grows the layer, even when the eraser reaches past it', () => {
    const b = strokeLayer(drawn(), { x: 20, y: 20 }, { x: 25, y: 25 }, { ...pencil, width: 4 }, undefined, true)
    expect(b).toMatchObject({ x: 0, y: 0, w: 10, h: 10 })
  })

  it('does nothing to a layer without pixels', () => {
    const blank = makeDrawingLayer()
    expect(strokeLayer(blank, { x: 1, y: 1 }, { x: 1, y: 1 }, pencil, undefined, true)).toBe(blank)
  })

  it('erases in place on an owned bitmap', () => {
    const a = strokeLayer(drawn(), { x: 1, y: 1 }, { x: 1, y: 1 }, pencil, undefined, true)
    const clear = vi.spyOn(a.canvas.getContext('2d')!, 'clearRect')
    clear.mockClear()
    const b = strokeLayer(a, { x: 2, y: 2 }, { x: 3, y: 2 }, pencil, a.canvas, true)
    expect(b.canvas).toBe(a.canvas)
    expect(clear).toHaveBeenCalledTimes(2)
  })

  it('brushFootprint centres an odd or even size on the pixel', () => {
    expect(brushFootprint(10, 10, 1)).toEqual({ x: 10, y: 10, w: 1 })
    expect(brushFootprint(10, 10, 4)).toEqual({ x: 8, y: 8, w: 4 })
  })
})

describe('trimDrawing', () => {
  /** A 10×10 drawing at (5, 5) whose bitmap reads as opaque only inside the given pixel rectangle. */
  const withPixels = (rect: [number, number, number, number] | null) => {
    const l = makeLayer({ kind: 'drawing', x: 5, y: 5, w: 10, h: 10 })
    l.canvas.width = 10
    l.canvas.height = 10
    const data = new Uint8ClampedArray(400)
    if (rect) for (let y = rect[1]; y <= rect[3]; y++) for (let x = rect[0]; x <= rect[2]; x++) data[(y * 10 + x) * 4 + 3] = 255
    vi.spyOn(l.canvas.getContext('2d')!, 'getImageData').mockReturnValue({ data } as ImageData)
    return l
  }

  it('crops the box to the remaining pixels', () => {
    const t = trimDrawing(withPixels([2, 3, 6, 4]))!
    expect(t).toMatchObject({ x: 7, y: 8, w: 5, h: 2 })
    expect(t.canvas).toMatchObject({ width: 5, height: 2 })
  })

  it('returns the same layer when nothing can be cropped', () => {
    const l = withPixels([0, 0, 9, 9])
    expect(trimDrawing(l)).toBe(l)
  })

  it('returns null when nothing is left', () => {
    expect(trimDrawing(withPixels(null))).toBeNull()
    expect(trimDrawing(makeDrawingLayer())).toBeNull()
  })

  it('leaves a rotated drawing alone', () => {
    const l = makeLayer({ kind: 'drawing', w: 10, h: 10, rotation: 45 })
    expect(trimDrawing(l)).toBe(l)
  })
})

describe('floodFill', () => {
  // 4×3 grid, 1 = wall (opaque red), 0 = empty
  const grid = (rows: string[]) => {
    const d = new Uint8ClampedArray(rows[0].length * rows.length * 4)
    rows.forEach((r, y) => [...r].forEach((c, x) => c === '1' && d.set([255, 0, 0, 255], (y * r.length + x) * 4)))
    return d
  }
  const alphas = (d: Uint8ClampedArray) => Array.from({ length: d.length / 4 }, (_, i) => d[i * 4 + 3] > 0 ? 1 : 0)

  it('fills the connected region and stops at walls', () => {
    const d = grid(['0100', '0100', '0100'])
    expect(floodFill(d, 4, 3, 0, 0, [0, 255, 0, 255])).toBe(true)
    expect(alphas(d)).toEqual([1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0])
  })

  it('does not leak diagonally', () => {
    const d = grid(['01', '10'])
    floodFill(d, 2, 2, 0, 0, [0, 0, 255, 255])
    expect(alphas(d)).toEqual([1, 1, 1, 0]) // the bottom-right pixel is only diagonal
  })

  it('wraps around corridors (fills a U shape)', () => {
    const d = grid(['000', '110', '000'])
    floodFill(d, 3, 3, 0, 0, [0, 255, 0, 255])
    expect(alphas(d)).toEqual(Array(9).fill(1))
  })

  it('with a tolerance, slightly different pixels (and any two transparent ones) count as the same region', () => {
    const w = 4
    const d = new Uint8ClampedArray(w * 4) // transparent row
    d.set([5, 0, 0, 0], 4) // transparent, but noisy colour bytes
    d.set([0, 0, 0, 2], 8) // nearly transparent
    d.set([0, 0, 0, 255], 12) // opaque: a wall
    expect(floodFill(d, w, 1, 0, 0, [0, 255, 0, 255], 3)).toBe(true)
    expect(Array.from(d.filter((_, i) => i % 4 === 1))).toEqual([255, 255, 255, 0])
    // without tolerance the noisy pixels would be left behind
    const e = new Uint8ClampedArray(w * 4)
    e.set([5, 0, 0, 1], 4)
    floodFill(e, w, 1, 0, 0, [0, 255, 0, 255])
    expect(e[5]).toBe(0)
  })

  it('a colour that is only slightly different from the fill colour is already filled', () => {
    const d = new Uint8ClampedArray([151, 151, 150, 255])
    expect(floodFill(d, 1, 1, 0, 0, [151, 151, 151, 255], 3)).toBe(false)
  })

  it('reports no change for the same colour or an out-of-range start', () => {
    const d = grid(['1'])
    expect(floodFill(d, 1, 1, 0, 0, [255, 0, 0, 255])).toBe(false)
    expect(floodFill(d, 1, 1, 5, 0, [0, 0, 0, 255])).toBe(false)
  })
})

describe('fillLayer', () => {
  /** Gives every canvas a real RGBA buffer behind getImageData/putImageData (the canvas mock reads nothing). */
  const withPixels = () => {
    const original = HTMLCanvasElement.prototype.getContext
    const buffers = new WeakMap<HTMLCanvasElement, Uint8ClampedArray>()
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...a: [string]) {
      const ctx = original.apply(this, a) as CanvasRenderingContext2D
      const buf = () => {
        let b = buffers.get(this)
        if (!b || b.length !== this.width * this.height * 4) buffers.set(this, (b = new Uint8ClampedArray(this.width * this.height * 4)))
        return b
      }
      ctx.getImageData = () => ({ data: buf() }) as ImageData
      ctx.putImageData = ((img: ImageData) => void buf().set(img.data)) as never
      // Only same-size, unshifted copies are needed here (a layer flattened onto an identical box).
      ctx.fillRect = ((x: number, y: number, w: number, h: number) => {
        // the canvas mock normalises fillStyle to hex (#rrggbb, or #rrggbbaa); anything else is ignored
        const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})?$/i.exec(String(ctx.fillStyle))
        if (!m) return
        const px = [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16), m[4] ? parseInt(m[4], 16) : 255]
        for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) buf().set(px, (yy * this.width + xx) * 4)
      }) as never
      ctx.drawImage = ((src: HTMLCanvasElement) => {
        const from = buffers.get(src)
        if (from && src.width === this.width && src.height === this.height) buf().set(from)
      }) as never
      return ctx
    } as never
    return () => {
      HTMLCanvasElement.prototype.getContext = original
    }
  }

  it('fills a blank drawing across the whole canvas', () => {
    const restore = withPixels()
    try {
      const r = fillLayer(makeDrawingLayer(), 3, 3, '#00ff00', 16, 8)!
      expect(r.layer).toMatchObject({ x: 0, y: 0, w: 16, h: 8 })
    } finally {
      restore()
    }
  })

  it('does nothing when the clicked area already has that colour', () => {
    const restore = withPixels()
    try {
      const filled = fillLayer(makeDrawingLayer(), 0, 0, '#00ff00', 4, 4)!.layer!
      expect(fillLayer(filled, 1, 1, '#00ff00', 4, 4)).toBeNull()
    } finally {
      restore()
    }
  })

  it('filling with a transparent colour leaves nothing, so the layer is gone', () => {
    const restore = withPixels()
    try {
      const filled = fillLayer(makeDrawingLayer(), 0, 0, '#00ff00', 4, 4)!.layer!
      expect(fillLayer(filled, 1, 1, '#00000000', 4, 4)).toEqual({ layer: null })
    } finally {
      restore()
    }
  })

  it('a blank drawing is filled without reading any pixels back (readbacks can be perturbed by the browser)', () => {
    const restore = withPixels()
    try {
      const l = makeDrawingLayer()
      const spy = vi.fn()
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...a: [string]) {
        const ctx = original.apply(this, a) as CanvasRenderingContext2D
        const read = ctx.getImageData
        ctx.getImageData = ((...args: [number, number, number, number]) => (spy(), read.apply(ctx, args))) as never
        return ctx
      } as never
      expect(fillLayer(l, 3, 3, '#00ff00', 16, 8)!.layer).toMatchObject({ w: 16, h: 8 })
      expect(spy).not.toHaveBeenCalled()
    } finally {
      restore()
    }
  })

  it('a fully transparent colour on a blank drawing changes nothing', () => {
    expect(fillLayer(makeDrawingLayer(), 3, 3, '#00ff0000', 16, 8)).toBeNull()
  })

  it('ignores an unparsable colour', () => {
    expect(fillLayer(makeDrawingLayer(), 0, 0, 'nope', 8, 8)).toBeNull()
  })

  it('returns null when the click is outside the fillable area', () => {
    const restore = withPixels()
    try {
      expect(fillLayer(makeDrawingLayer(), 50, 50, '#00ff00', 8, 8)).toBeNull()
    } finally {
      restore()
    }
  })
})
