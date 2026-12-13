import { describe, expect, it, vi } from 'vitest'
import { type Effect, adjustPixels, type AdjustEffect, outlinePixels, shadowPixels, type ShadowEffect, blurPixels, cloneEffects, effectPadding, hasSkew, skewOf, withSkew, isActive, makeEffect, moveEffect, renderEffects, type BlurEffect, type BorderEffect, type CropEffect } from '../effects'
import { drawLayer, effectSnapshot } from '../layers'
import { makeLayer } from '../../test/helpers'

const img = (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) })
const set = (i: ReturnType<typeof img>, x: number, y: number, a = 255) => {
  const p = (y * i.width + x) * 4
  i.data.set([255, 0, 0, a], p)
}
const alpha = (i: ReturnType<typeof img>, x: number, y: number) => i.data[(y * i.width + x) * 4 + 3]

describe('makeEffect', () => {
  it('defaults blur to gaussian at 50', () => {
    expect(makeEffect('blur')).toMatchObject({ type: 'blur', mode: 'gaussian', amount: 50 })
  })
  it('gives every effect a unique id', () => {
    expect(makeEffect('blur').id).not.toBe(makeEffect('blur').id)
    const [c] = cloneEffects([makeEffect('border')])!
    expect(c.id).toBeGreaterThan(0)
  })
})

describe('moveEffect', () => {
  const [a, b, c] = [makeEffect('blur') as BlurEffect, makeEffect('border'), makeEffect('blur')]
  it('reorders', () => expect(moveEffect([a, b, c], 0, 2)).toEqual([b, c, a]))
  it('ignores no-ops and bad indexes', () => {
    const list = [a, b]
    expect(moveEffect(list, 1, 1)).toBe(list)
    expect(moveEffect(list, 0, 5)).toBe(list)
  })
})

describe('isActive / effectPadding', () => {
  it('treats zero blur, zero width and disabled borders as inactive', () => {
    expect(isActive({ ...(makeEffect('blur') as BlurEffect), amount: 0 })).toBe(false)
    expect(isActive({ ...(makeEffect('border') as BorderEffect), width: 0 })).toBe(false)
    expect(isActive({ ...(makeEffect('border') as BorderEffect), enabled: false })).toBe(false)
  })
  it('pads for outside borders and spreading blurs only', () => {
    const border = makeEffect('border') as BorderEffect
    expect(border.position).toBe('center')
    expect(effectPadding({ ...border, position: 'inside' })).toBe(0)
    expect(effectPadding({ ...border, position: 'outside', width: 4 })).toBeGreaterThanOrEqual(4)
    expect(effectPadding({ ...(makeEffect('blur') as BlurEffect), amount: 100 })).toBeGreaterThan(0)
    expect(effectPadding({ ...(makeEffect('blur') as BlurEffect), mode: 'zoom' })).toBe(0)
  })
})

describe('blurPixels', () => {
  it('gaussian spreads a pixel into its neighbours and conserves alpha', () => {
    const i = img(41, 41)
    set(i, 20, 20)
    blurPixels(i, 'gaussian', 50)
    expect(alpha(i, 20, 20)).toBeLessThan(255)
    expect(alpha(i, 21, 20)).toBeGreaterThan(0)
    let sum = 0
    for (let p = 3; p < i.data.length; p += 4) sum += i.data[p]
    expect(sum).toBeGreaterThan(255 * 0.95)
    expect(sum).toBeLessThan(255 * 1.05)
  })
  it('motion blur only spreads horizontally', () => {
    const i = img(21, 9)
    set(i, 10, 4)
    blurPixels(i, 'motion', 50)
    expect(alpha(i, 12, 4)).toBeGreaterThan(0)
    expect(alpha(i, 10, 5)).toBe(0)
  })
  it('zoom blur smears outward from the centre but keeps the centre', () => {
    const i = img(9, 9)
    set(i, 4, 4)
    set(i, 6, 4)
    blurPixels(i, 'zoom', 100)
    expect(alpha(i, 4, 4)).toBe(255)
    expect(alpha(i, 8, 4)).toBeGreaterThan(0)
  })
  it('does nothing at 0', () => {
    const i = img(5, 5)
    set(i, 2, 2)
    blurPixels(i, 'gaussian', 0)
    expect(alpha(i, 3, 2)).toBe(0)
  })
  it('keeps colour of a blurred opaque pixel (no darkening from transparent neighbours)', () => {
    const i = img(9, 9)
    set(i, 4, 4)
    blurPixels(i, 'gaussian', 50)
    expect(i.data[(4 * 9 + 5) * 4]).toBeGreaterThan(200)
  })
})

describe('renderEffects / drawLayer', () => {
  it('returns null when nothing is active', () => {
    const l = makeLayer({ w: 10, h: 10 })
    expect(renderEffects(l.canvas, 10, 10, false, false, [])).toBeNull()
    expect(renderEffects(l.canvas, 10, 10, false, false, [{ ...(makeEffect('blur') as BlurEffect), amount: 0 }])).toBeNull()
  })
  it('pads the canvas for an outside border', () => {
    const l = makeLayer({ w: 10, h: 10 })
    const r = renderEffects(l.canvas, 10, 10, false, false, [{ ...(makeEffect('border') as BorderEffect), position: 'outside', width: 2 }])!
    expect(r.pad).toBeGreaterThan(0)
    expect(r.canvas.width).toBe(10 + r.pad * 2)
  })
  it('strokes the border with its settings', () => {
    const l = makeLayer({ w: 10, h: 10 })
    const r = renderEffects(l.canvas, 10, 10, false, false, [{ ...(makeEffect('border') as BorderEffect), position: 'inside', color: '#ff0000', width: 2, dash: 3, gap: 1, cap: 'round', join: 'bevel' }])!
    const ctx = r.canvas.getContext('2d')!
    const stroke = ctx.__getEvents().filter((e) => e.type === 'strokeRect')
    expect(stroke).toHaveLength(1)
    expect(stroke[0].props).toMatchObject({ x: 1, y: 1, width: 8, height: 8 })
    const prop = (name: string) => ctx.__getEvents().find((e) => e.type === name)?.props
    expect(prop('lineWidth')).toMatchObject({ value: 2 })
    expect(prop('lineCap')).toMatchObject({ value: 'round' })
    expect(prop('lineJoin')).toMatchObject({ value: 'bevel' })
    expect(prop('setLineDash')).toMatchObject({ segments: [3, 1] })
  })
  it('strokes a border applied after a crop around the cropped area only', () => {
    const l = makeLayer({ w: 10, h: 10 })
    const crop = { ...(makeEffect('crop') as CropEffect), x: 0.2, y: 0.4, w: 0.5, h: 0.5 }
    const border = { ...(makeEffect('border') as BorderEffect), position: 'inside' as const, width: 2 }
    const r = renderEffects(l.canvas, 10, 10, false, false, [crop, border])!
    const stroke = r.canvas.getContext('2d')!.__getEvents().filter((e) => e.type === 'strokeRect')
    expect(stroke[0].props).toMatchObject({ x: 2 + 1, y: 4 + 1, width: 5 - 2, height: 5 - 2 })
  })
  it('draws the effect result instead of the raw bitmap', () => {
    const l = makeLayer({ w: 10, h: 10, effects: [makeEffect('border')] })
    const ctx = document.createElement('canvas').getContext('2d')!
    drawLayer(ctx, l)
    const events = ctx.__getDrawCalls?.() ?? []
    expect(events.length).toBeGreaterThan(0)
    expect(events.some((e) => e.type === 'drawImage' && e.props.img !== l.canvas)).toBe(true)
  })
  it('draws the plain bitmap without effects', () => {
    const l = makeLayer({ w: 10, h: 10 })
    const ctx = document.createElement('canvas').getContext('2d')!
    drawLayer(ctx, l)
    expect(ctx.__getDrawCalls().some((e) => e.type === 'drawImage' && e.props.img === l.canvas)).toBe(true)
  })
})

describe('shadow', () => {
  const shadow = (patch: Partial<ShadowEffect> = {}) => ({ ...(makeEffect('shadow') as ShadowEffect), ...patch })
  const px = (i: ReturnType<typeof img>, x: number, y: number) => Array.from(i.data.slice((y * i.width + x) * 4, (y * i.width + x) * 4 + 4))

  it('defaults to a soft outer drop shadow', () => {
    expect(makeEffect('shadow')).toMatchObject({ type: 'shadow', color: '#00000080', x: 0, y: 2, blur: 4, spread: 0, inner: false })
  })

  it('pads outer shadows for offset, blur and spread; inner ones need none', () => {
    expect(effectPadding(shadow({ x: 3, y: -5, blur: 2, spread: 1 }))).toBe(8)
    expect(effectPadding(shadow({ inner: true, x: 3, blur: 4 }))).toBe(0)
  })

  it('outer: draws the offset, tinted silhouette behind the shape and leaves the shape untouched', () => {
    const i = img(9, 9)
    set(i, 4, 4)
    shadowPixels(i, shadow({ x: 2, y: 0, blur: 0, color: '#0000ff' }))
    expect(px(i, 4, 4)).toEqual([255, 0, 0, 255])
    expect(px(i, 6, 4)).toEqual([0, 0, 255, 255])
    expect(alpha(i, 5, 4)).toBe(0)
  })

  it('outer: colour alpha and spread scale and grow the shadow', () => {
    const i = img(9, 9)
    set(i, 4, 4)
    shadowPixels(i, shadow({ x: 0, y: 0, blur: 0, spread: 1, color: '#00000080' }))
    expect(alpha(i, 5, 4)).toBeCloseTo(128, -1)
    expect(alpha(i, 6, 4)).toBe(0)
  })

  it('outer: blur softens the edge', () => {
    const i = img(21, 21)
    set(i, 10, 10)
    shadowPixels(i, shadow({ x: 0, y: 0, blur: 3, color: '#000000' }))
    expect(alpha(i, 12, 10)).toBeGreaterThan(0)
    expect(alpha(i, 12, 10)).toBeLessThan(255)
  })

  it('inner: shades the inside of the shape near the lit edge and never leaves the shape', () => {
    const i = img(8, 8)
    for (let y = 2; y < 6; y++) for (let x = 2; x < 6; x++) set(i, x, y)
    shadowPixels(i, shadow({ inner: true, x: 0, y: 1, blur: 0, color: '#000000' }))
    expect(px(i, 3, 2)).toEqual([0, 0, 0, 255]) // top row is covered
    expect(px(i, 3, 3)).toEqual([255, 0, 0, 255]) // below it untouched
    expect(alpha(i, 3, 1)).toBe(0) // nothing outside the shape
  })

  it('inner: the layer box edge casts a shadow too', () => {
    const i = img(4, 4)
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) set(i, x, y)
    shadowPixels(i, shadow({ inner: true, x: 0, y: 1, blur: 0, color: '#000000' }))
    expect(px(i, 1, 0)).toEqual([0, 0, 0, 255])
    expect(px(i, 1, 1)).toEqual([255, 0, 0, 255])
  })

  it('is applied by renderEffects, padded', () => {
    const l = makeLayer({ w: 10, h: 10 })
    const r = renderEffects(l.canvas, 10, 10, false, false, [shadow({ x: 4 })])!
    expect(r.pad).toBe(8)
  })
})

describe('text border (outlinePixels)', () => {
  const border = (patch: Partial<BorderEffect> = {}) => ({ ...(makeEffect('border') as BorderEffect), color: '#00ff00', ...patch })
  const dot = () => {
    const i = img(9, 9)
    set(i, 4, 4)
    return i
  }
  const green = (i: ReturnType<typeof img>, x: number, y: number) => i.data[(y * i.width + x) * 4 + 1] === 255 && alpha(i, x, y) === 255

  it('outside: rings the shape without touching it or the layer box', () => {
    const i = dot()
    outlinePixels(i, border({ position: 'outside', width: 1, join: 'round' }))
    expect(i.data[(4 * 9 + 4) * 4]).toBe(255) // the shape keeps its colour
    expect(green(i, 5, 4) && green(i, 3, 4) && green(i, 4, 5) && green(i, 4, 3)).toBe(true)
    expect(alpha(i, 5, 5)).toBe(0) // round join: no corner pixel
    expect(alpha(i, 0, 0)).toBe(0)
  })

  it('miter joins fill the corners, bevel cuts them', () => {
    const m = dot()
    outlinePixels(m, border({ position: 'outside', width: 1, join: 'miter' }))
    expect(green(m, 5, 5)).toBe(true)
    const b = dot()
    outlinePixels(b, border({ position: 'outside', width: 1, join: 'bevel' }))
    expect(alpha(b, 5, 5)).toBe(0)
  })

  it('inside: only recolours the edge of the shape', () => {
    const i = img(9, 9)
    for (let y = 2; y < 7; y++) for (let x = 2; x < 7; x++) set(i, x, y)
    outlinePixels(i, border({ position: 'inside', width: 1 }))
    expect(green(i, 2, 4)).toBe(true)
    expect(i.data[(4 * 9 + 4) * 4 + 1]).toBe(0) // centre unchanged
    expect(alpha(i, 1, 4)).toBe(0) // nothing outside
  })

  it('renderEffects uses it for text and the box stroke otherwise', () => {
    const l = makeLayer({ w: 10, h: 10 })
    const e = border({ position: 'outside', width: 2 })
    const text = renderEffects(l.canvas, 10, 10, false, false, [e], true)!
    const box = renderEffects(l.canvas, 10, 10, false, false, [e])!
    expect(text.canvas.getContext('2d')!.__getEvents().some((ev) => ev.type === 'strokeRect')).toBe(false)
    expect(box.canvas.getContext('2d')!.__getEvents().some((ev) => ev.type === 'strokeRect')).toBe(true)
  })
})

describe('colour adjustments', () => {
  const one = (r: number, g: number, b: number, a = 200) => ({ data: new Uint8ClampedArray([r, g, b, a]) })
  const rgba = (i: { data: Uint8ClampedArray }) => Array.from(i.data)

  it('are neutral at 0 by default and cost no padding', () => {
    for (const t of ['hue', 'saturation', 'brightness', 'contrast'] as const) {
      const e = makeEffect(t)
      expect(e).toMatchObject({ type: t, amount: 0 })
      expect(isActive(e)).toBe(false)
      expect(effectPadding({ ...(e as AdjustEffect), amount: 50 })).toBe(0)
      const px = one(10, 120, 200)
      adjustPixels(px, t, 0)
      expect(rgba(px)).toEqual([10, 120, 200, 200])
    }
  })

  it('brightness shifts every channel and clamps, keeping alpha', () => {
    const up = one(100, 100, 100)
    adjustPixels(up, 'brightness', 100)
    expect(rgba(up)).toEqual([255, 255, 255, 200])
    const down = one(100, 50, 200)
    adjustPixels(down, 'brightness', -100)
    expect(rgba(down)).toEqual([0, 0, 0, 200])
    const some = one(100, 100, 100)
    adjustPixels(some, 'brightness', 20)
    expect(some.data[0]).toBeGreaterThan(100)
    expect(some.data[0]).toBeLessThan(255)
  })

  it('contrast pushes values away from mid-grey (or squashes them)', () => {
    const hi = one(100, 160, 128)
    adjustPixels(hi, 'contrast', 50)
    expect(hi.data[0]).toBeLessThan(100)
    expect(hi.data[1]).toBeGreaterThan(160)
    expect(hi.data[2]).toBe(128)
    const flat = one(0, 255, 100)
    adjustPixels(flat, 'contrast', -100)
    expect(Math.abs(flat.data[0] - 128)).toBeLessThan(5)
    expect(Math.abs(flat.data[1] - 128)).toBeLessThan(5)
  })

  it('saturation: -100 is grey, positive boosts the colour spread', () => {
    const grey = one(200, 50, 50)
    adjustPixels(grey, 'saturation', -100)
    expect(grey.data[0]).toBe(grey.data[1])
    expect(grey.data[1]).toBe(grey.data[2])
    const boost = one(200, 100, 100)
    adjustPixels(boost, 'saturation', 50)
    expect(boost.data[0] - boost.data[1]).toBeGreaterThan(100)
  })

  it('hue rotates colours: red → green → blue at ±120°-ish, full turn is half way round', () => {
    const red = one(255, 0, 0)
    adjustPixels(red, 'hue', 100 * (2 / 3)) // +120°
    expect(red.data[1]).toBeGreaterThan(red.data[0])
    expect(red.data[1]).toBeGreaterThan(red.data[2])
    const cyan = one(255, 0, 0)
    adjustPixels(cyan, 'hue', 100) // 180°
    expect(cyan.data[0]).toBeLessThan(cyan.data[1])
    expect(cyan.data[1]).toBeCloseTo(cyan.data[2], -1)
    const grey = one(90, 90, 90)
    adjustPixels(grey, 'hue', 40)
    expect(rgba(grey).slice(0, 3).every((v) => Math.abs(v - 90) <= 1)).toBe(true)
  })

  it('renderEffects skips zero adjustments and otherwise recolours the layer', () => {
    const l = makeLayer({ w: 10, h: 10 })
    expect(renderEffects(l.canvas, 10, 10, false, false, [makeEffect('hue')])).toBeNull()
    const r = renderEffects(l.canvas, 10, 10, false, false, [{ ...(makeEffect('brightness') as AdjustEffect), amount: 40 }])!
    expect(r.pad).toBe(0)
    expect(r.canvas.getContext('2d')!.__getEvents().some((ev) => ev.type === 'putImageData')).toBe(true)
  })
})

describe('effect caching', () => {
  const canvasesCreated = (fn: () => void) => {
    const spy = vi.spyOn(document, 'createElement')
    fn()
    const n = spy.mock.calls.filter(([t]) => t === 'canvas').length
    spy.mockRestore()
    return n
  }
  const draw = (l: ReturnType<typeof makeLayer>) => drawLayer(document.createElement('canvas').getContext('2d')!, l)
  const withFx = (...e: ReturnType<typeof makeEffect>[]) => makeLayer({ w: 20, h: 20, effects: e })

  it('moving, rotating or fading a layer does not recompute its effects', () => {
    const l = withFx(makeEffect('blur'), makeEffect('border'))
    expect(canvasesCreated(() => draw(l))).toBeGreaterThan(1)
    const moved = { ...l, x: 30, y: 12, rotation: 40, opacity: 0.5 }
    expect(canvasesCreated(() => draw(moved))).toBe(1) // only the throwaway test canvas
  })

  it('editing the last effect only recomputes that stage', () => {
    const [a, b, c] = [makeEffect('blur') as BlurEffect, makeEffect('border'), { ...(makeEffect('brightness') as AdjustEffect), amount: 10 }]
    const l = withFx(a, b, c)
    draw(l)
    const edited = { ...l, effects: [a, b, { ...c, amount: 20 }] }
    expect(canvasesCreated(() => draw(edited))).toBe(2) // test canvas + one stage
    const editedFirst = { ...l, effects: [{ ...a, mode: 'zoom' as const }, b, c] }
    expect(canvasesCreated(() => draw(editedFirst))).toBe(4) // test canvas + all three stages
  })

  it('recomputes when the size or flip changes, and layers sharing a bitmap keep separate results', () => {
    const l = withFx(makeEffect('border'))
    draw(l)
    expect(canvasesCreated(() => draw({ ...l, w: 25 }))).toBeGreaterThan(1)
    expect(canvasesCreated(() => draw({ ...l, flipX: true }))).toBeGreaterThan(1)
    const twin = { ...l, effects: [makeEffect('border')] } // a pasted copy: same bitmap, own effects
    draw(twin)
    expect(canvasesCreated(() => { draw(l); draw(twin) })).toBe(2) // both still cached
  })

  it('results are identical whether cached or not', () => {
    const l = withFx({ ...(makeEffect('brightness') as AdjustEffect), amount: 30 })
    const a = renderEffects(l.canvas, 20, 20, false, false, l.effects!)!
    const b = renderEffects(l.canvas, 20, 20, false, false, l.effects!)!
    expect(b.canvas).toBe(a.canvas)
    expect(b.pad).toBe(a.pad)
  })
})

describe('hidden effects', () => {
  it('are inactive: no padding, not applied', () => {
    const border = { ...(makeEffect('border') as BorderEffect), position: 'outside' as const, width: 4, hidden: true }
    expect(isActive(border)).toBe(false)
    expect(effectPadding(border)).toBe(0)
    const l = makeLayer({ w: 10, h: 10 })
    expect(renderEffects(l.canvas, 10, 10, false, false, [border, { ...(makeEffect('blur') as BlurEffect), hidden: true }])).toBeNull()
  })
  it('only the visible ones are rendered, and unhiding brings the effect back', () => {
    const l = makeLayer({ w: 10, h: 10 })
    const blur = makeEffect('blur') as BlurEffect
    const hiddenBorder = { ...(makeEffect('border') as BorderEffect), position: 'outside' as const, width: 2, hidden: true }
    expect(renderEffects(l.canvas, 10, 10, false, false, [hiddenBorder, blur])!.pad).toBe(effectPadding(blur))
    expect(renderEffects(l.canvas, 10, 10, false, false, [{ ...hiddenBorder, hidden: false }, blur])!.pad).toBeGreaterThan(effectPadding(blur))
  })
})

describe('resize snapshot', () => {
  const ctx = () => document.createElement('canvas').getContext('2d')!
  it('has no snapshot without visible effects', () => {
    expect(effectSnapshot(makeLayer({ w: 10, h: 10 }))).toBeNull()
    expect(effectSnapshot(makeLayer({ w: 10, h: 10, effects: [{ ...(makeEffect('blur') as BlurEffect), hidden: true }] }))).toBeNull()
  })
  it('stretches the snapshot to the new box instead of recomputing', () => {
    const l = makeLayer({ w: 20, h: 20, effects: [{ ...(makeEffect('border') as BorderEffect), position: 'outside', width: 2 }] })
    const snap = effectSnapshot(l)!
    const bigger = { ...l, w: 40, h: 10 }
    const c = ctx()
    const draw = vi.spyOn(c, 'drawImage')
    const spy = vi.spyOn(document, 'createElement')
    drawLayer(c, bigger, snap)
    expect(spy.mock.calls.filter(([t]) => t === 'canvas')).toHaveLength(0)
    spy.mockRestore()
    expect(draw).toHaveBeenCalledWith(snap.canvas, -20 - snap.pad * 2, -5 - snap.pad * 0.5, snap.canvas.width * 2, snap.canvas.height * 0.5)
  })
  it('ignores a snapshot after a flip change', () => {
    const l = makeLayer({ w: 20, h: 20, effects: [makeEffect('border')] })
    const snap = effectSnapshot(l)!
    const c = ctx()
    drawLayer(c, { ...l, flipX: true }, snap)
    expect(c.__getDrawCalls().find((e) => e.type === 'drawImage')!.props.img).not.toBe(snap.canvas)
  })
})

describe('filter effects', () => {
  const l = () => makeLayer({ w: 10, h: 10 })
  it('have sensible defaults', () => {
    expect(makeEffect('pixelate')).toMatchObject({ amount: 4 })
    expect(makeEffect('posterize')).toMatchObject({ amount: 4 })
    expect(makeEffect('dither')).toMatchObject({ mode: 'ordered', amount: 4 })
    expect(makeEffect('grayscale')).toMatchObject({ amount: 100 })
    expect(makeEffect('noise')).toMatchObject({ amount: 25, mono: true })
    expect(makeEffect('sharpen')).toMatchObject({ amount: 50 })
    expect(makeEffect('invert')).toMatchObject({ type: 'invert' })
  })
  it('are inactive when they would do nothing, and never need padding', () => {
    expect(isActive({ ...makeEffect('pixelate'), amount: 1 } as Effect)).toBe(false)
    expect(isActive({ ...makeEffect('grayscale'), amount: 0 } as Effect)).toBe(false)
    expect(isActive({ ...makeEffect('noise'), amount: 0 } as Effect)).toBe(false)
    expect(isActive({ ...makeEffect('sharpen'), amount: 0 } as Effect)).toBe(false)
    for (const t of ['pixelate', 'posterize', 'dither', 'invert', 'grayscale', 'noise', 'sharpen'] as const) {
      expect(effectPadding(makeEffect(t))).toBe(0)
      expect(isActive({ ...makeEffect(t), hidden: true })).toBe(false)
    }
    expect(isActive(makeEffect('invert'))).toBe(true)
    expect(isActive(makeEffect('dither'))).toBe(true)
  })
  it('render through the pipeline', () => {
    for (const t of ['pixelate', 'posterize', 'dither', 'invert', 'grayscale', 'noise', 'sharpen'] as const) {
      const r = renderEffects(l().canvas, 10, 10, false, false, [makeEffect(t)])!
      expect(r.pad).toBe(0)
      expect(r.canvas.getContext('2d')!.__getEvents().some((e) => e.type === 'putImageData')).toBe(true)
    }
  })
})

describe('skew helpers', () => {
  const skewed = (x: number, y: number) => ({ effects: [{ ...makeEffect('skew'), x, y } as Effect] })
  it('skewOf finds only a visible, non-flat skew', () => {
    expect(skewOf({})).toBeNull()
    expect(skewOf(skewed(0, 0))).toBeNull()
    expect(skewOf(skewed(10, 5))).toMatchObject({ x: 10, y: 5 })
    expect(skewOf({ effects: [{ ...makeEffect('skew'), x: 10, hidden: true } as Effect] })).toBeNull()
    expect(hasSkew(skewed(0, 0))).toBe(true)
  })
  it('withSkew adds, updates in place, and removes', () => {
    const blur = makeEffect('blur')
    const added = withSkew([blur], { x: 10, y: 0 })
    expect(added.map((e) => e.type)).toEqual(['blur', 'skew'])
    const changed = withSkew(added, { x: -5, y: 3 })
    expect(changed[1]).toMatchObject({ type: 'skew', x: -5, y: 3, id: added[1].id })
    expect(withSkew(changed, null).map((e) => e.type)).toEqual(['blur'])
  })
})

describe('skew effect', () => {
  it('starts flat and is inactive at 0° on both axes', () => {
    expect(makeEffect('skew')).toMatchObject({ type: 'skew', x: 0, y: 0 })
    expect(isActive({ ...makeEffect('skew'), x: 0, y: 0 } as Effect)).toBe(false)
    expect(isActive({ ...makeEffect('skew'), x: 0, y: -5 } as Effect)).toBe(true)
    expect(isActive({ ...makeEffect('skew'), hidden: true })).toBe(false)
  })
  it('pads for how far the shear reaches past the box', () => {
    const e = { ...makeEffect('skew'), x: 45, y: 0 } as Effect
    expect(effectPadding(e, 10, 20)).toBe(10) // tan 45° · h/2
    expect(effectPadding({ ...e, x: 0, y: 45 } as Effect, 30, 10)).toBe(15)
    expect(effectPadding({ ...e, x: 0, y: 0 } as Effect, 10, 20)).toBe(0)
  })
  it('renders through the pipeline on a canvas padded for the shear', () => {
    const l = makeLayer({ w: 10, h: 20 })
    const r = renderEffects(l.canvas, 10, 20, false, false, [{ ...makeEffect('skew'), x: 45 } as Effect])!
    expect(r.pad).toBe(10)
    expect(r.canvas.width).toBe(30)
    expect(r.canvas.height).toBe(40)
  })
})

describe('text border on large layers and wide borders', () => {
  const image = (width: number, height: number, alpha: (i: number) => number) => {
    const data = new Uint8ClampedArray(width * height * 4)
    for (let i = 0; i < width * height; i++) data[i * 4 + 3] = alpha(i)
    return { data, width, height }
  }
  const red = (e: Partial<BorderEffect>): BorderEffect => ({ ...(makeEffect('border') as BorderEffect), color: '#ff0000', ...e })

  it('covers exactly the pixels within the join shape, for every join and width', () => {
    const W = 17
    const H = 11
    const alpha = Array.from({ length: W * H }, (_, i) => ((i * 7919) % 13 < 3 ? 255 : 0))
    for (const join of ['miter', 'round', 'bevel'] as const) {
      for (const width of [1, 2, 3, 6, 25]) {
        const img = image(W, H, (i) => alpha[i])
        outlinePixels(img, red({ position: 'outside', width, join }))
        const inShape = (dx: number, dy: number) =>
          Math.abs(dx) <= width && Math.abs(dy) <= width && (join === 'miter' || (join === 'round' ? dx * dx + dy * dy <= width * width : Math.abs(dx) + Math.abs(dy) <= width * 1.5))
        const expected = alpha.map((_, i) =>
          alpha.some((a, j) => a > 0 && inShape((j % W) - (i % W), Math.floor(j / W) - Math.floor(i / W))) ? 255 : 0)
        expect(Array.from({ length: W * H }, (_, i) => img.data[i * 4 + 3]), `${join} ${width}`).toEqual(expected)
      }
    }
  })

  it('outlines a large shape with a wide inside border quickly enough not to freeze the app', () => {
    const img = image(1180, 620, () => 255)
    const start = performance.now()
    outlinePixels(img, red({ position: 'inside', width: 23, join: 'miter' }))
    expect(performance.now() - start).toBeLessThan(1500)
    // Red up to 23px from the edge, untouched further in.
    expect(img.data[(300 * 1180 + 22) * 4]).toBe(255)
    expect(img.data[(300 * 1180 + 23) * 4]).toBe(0)
  })
})
