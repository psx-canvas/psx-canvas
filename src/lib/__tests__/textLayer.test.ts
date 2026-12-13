import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeTextLayer, patchLayer, renderText, withText, withTextProps } from '../textLayer'

describe('renderText', () => {
  it('sizes the canvas to the text: one line height per line, minimum width for empty text', () => {
    const one = renderText({ content: 'hi', fontSize: 20, color: '#000' })
    expect(one.height).toBe(Math.ceil(20 * 1.2))
    const three = renderText({ content: 'a\nb\nc', fontSize: 20, color: '#000' })
    expect(three.height).toBe(Math.ceil(20 * 1.2) * 3)
    const empty = renderText({ content: '', fontSize: 20, color: '#000' })
    expect(empty.width).toBeGreaterThanOrEqual(Math.ceil(20 * 0.6))
  })
})

describe('makeTextLayer', () => {
  it('creates an empty, visible, unlocked text layer at the given position', () => {
    const l = makeTextLayer(7, 9)
    expect(l).toMatchObject({ kind: 'text', name: 'Text', x: 7, y: 9, visible: true, locked: false, opacity: 1, rotation: 0 })
    expect(l.text).toMatchObject({ content: '', fontSize: 16, color: '#000000', fontFamily: 'Helvetica', fontStyle: 'regular', sizing: 'auto-width', align: 'left' })
    expect(l.w).toBe(l.canvas.width)
    expect(l.h).toBe(l.canvas.height)
  })
})

describe('withText', () => {
  it('returns a new layer with new content and a fresh canvas (never mutating the old one)', () => {
    const l = makeTextLayer(0, 0)
    const next = withText(l, 'hello\nworld')
    expect(next).not.toBe(l)
    expect(next.canvas).not.toBe(l.canvas)
    expect(next.text!.content).toBe('hello\nworld')
    expect(l.text!.content).toBe('')
    expect(next.h).toBe(next.canvas.height)
  })

  it('returns non-text layers unchanged', () => {
    const l = { ...makeTextLayer(0, 0), text: undefined }
    expect(withText(l, 'x')).toBe(l)
  })
})

describe('text settings', () => {
  // Deterministic metrics: every character is 5px wide.
  beforeEach(() => {
    vi.spyOn(CanvasRenderingContext2D.prototype, 'measureText').mockImplementation(
      (s: string) => ({ width: [...s].length * 5 }) as TextMetrics,
    )
  })
  afterEach(() => vi.restoreAllMocks())
  const text = (over: object) => ({ content: 'hello world foo bar', fontSize: 10, color: '#000', ...over })

  it('line height defaults to auto (1.2×) and can be set explicitly', () => {
    expect(renderText(text({ content: 'a\nb' })).height).toBe(Math.ceil(10 * 1.2) * 2)
    expect(renderText(text({ content: 'a\nb', lineHeight: 30 })).height).toBe(60)
  })

  it('paragraph spacing is added between lines separated by newlines only', () => {
    expect(renderText(text({ content: 'a\nb\nc', paragraphSpacing: 5 })).height).toBe(12 * 3 + 10)
  })

  it('auto-height wraps at the box width and fits the height', () => {
    const narrow = renderText(text({ sizing: 'auto-height' }), { w: 40, h: 0 })
    const wide = renderText(text({ sizing: 'auto-height' }), { w: 4000, h: 0 })
    expect(narrow.width).toBe(40)
    expect(narrow.height).toBeGreaterThan(wide.height)
    expect(wide.height).toBe(12)
  })

  it('fixed uses the whole box', () => {
    const c = renderText(text({ sizing: 'fixed' }), { w: 50, h: 70 })
    expect([c.width, c.height]).toEqual([50, 70])
  })

  it('letter spacing and font changes are applied when drawing', () => {
    const l = makeTextLayer(0, 0)
    const next = withTextProps(withText(l, 'abc'), { fontFamily: 'Georgia', fontStyle: 'bold-italic', letterSpacing: 2 })
    expect(next.text).toMatchObject({ fontFamily: 'Georgia', fontStyle: 'bold-italic', letterSpacing: 2, content: 'abc' })
    expect(next.canvas).not.toBe(l.canvas)
    expect(l.text!.fontFamily).toBe('Helvetica') // original untouched
    expect(next.canvas.width).toBeGreaterThan(withText(l, 'abc').canvas.width)
  })

  it('withTextProps ignores non-text layers', () => {
    const l = { ...makeTextLayer(0, 0), text: undefined }
    expect(withTextProps(l, { fontSize: 30 })).toBe(l)
  })

  it('changing sizing keeps the current width for wrapping modes', () => {
    const l = { ...withText(makeTextLayer(0, 0), 'one two three four five six'), }
    const w = 30
    const next = withTextProps({ ...l, w }, { sizing: 'auto-height' })
    expect(next.w).toBe(w)
    expect(next.h).toBe(next.canvas.height)
    const fixed = withTextProps({ ...next, h: 99 }, { sizing: 'fixed' })
    expect([fixed.w, fixed.h]).toEqual([w, 99])
  })

  it('patchLayer resizes the box, never the text: wrapping modes re-flow', () => {
    const base = withTextProps({ ...withText(makeTextLayer(0, 0), 'one two three four'), w: 40 }, { sizing: 'auto-height' })
    const narrower = patchLayer(base, { w: 20 })
    expect(narrower.canvas.width).toBe(20)
    expect(narrower.w).toBe(20)
    expect(narrower.text!.fontSize).toBe(base.text!.fontSize)
    expect(narrower.h).toBeGreaterThan(base.h)
    expect(patchLayer(base, { x: 5 }).canvas).toBe(base.canvas)
  })

  it('resizing an auto-width layer turns it into a box (width → auto-height, height → fixed)', () => {
    const auto = withText(makeTextLayer(0, 0), 'hello world')
    const w = patchLayer(auto, { w: 30 })
    expect(w.text!.sizing).toBe('auto-height')
    expect(w.canvas.width).toBe(30)
    expect(w.text!.fontSize).toBe(auto.text!.fontSize)
    const h = patchLayer(auto, { w: 30, h: 8 })
    expect(h.text!.sizing).toBe('fixed')
    expect([h.w, h.h]).toEqual([30, 8])
    expect([h.canvas.width, h.canvas.height]).toEqual([30, 8]) // text is clipped, not shrunk
  })

  it('typing in a fixed box keeps the box; in auto-width the box follows the text', () => {
    const fixed = patchLayer(withText(makeTextLayer(0, 0), 'a'), { w: 30, h: 8 })
    const typed = withText(fixed, 'a much longer text that overflows')
    expect([typed.w, typed.h]).toEqual([30, 8])
    const auto = withText(makeTextLayer(0, 0), 'a')
    const longer = withText(auto, 'a much longer line')
    expect(longer.w).toBe(longer.canvas.width)
    expect(longer.w).toBeGreaterThan(auto.w)
  })

  it('patches that already carry laid-out text are applied as-is', () => {
    const l = withText(makeTextLayer(0, 0), 'hi')
    const laidOut = withTextProps(l, { fontSize: 40 })
    const next = patchLayer(l, { text: laidOut.text, canvas: laidOut.canvas, w: laidOut.w, h: laidOut.h })
    expect(next.canvas).toBe(laidOut.canvas)
    expect(next.text!.sizing).toBe('auto-width')
  })
})
