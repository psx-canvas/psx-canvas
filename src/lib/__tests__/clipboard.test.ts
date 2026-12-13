import { describe, expect, it, vi } from 'vitest'
import {
  clipboardText,
  isExternalPaste,
  makeClipboard,
  moveLayers,
  pasteClip,
  pasteLayers,
  renderLayers,
  writeSystemClipboard,
} from '../clipboard'
import { DEFAULT_TEXT } from '../textLayer'
import { makeLayer } from '../../test/helpers'

const textLayer = (content: string, x = 0, y = 0) =>
  makeLayer({ kind: 'text', x, y, text: { ...DEFAULT_TEXT, content } })

describe('makeClipboard / pasteLayers', () => {
  it('recreates copied groups with fresh ids and moves the pasted layers into them', () => {
    const g = { id: 900, name: 'Folder', visible: true, locked: false }
    const a = makeLayer({ groupId: 900 })
    const b = makeLayer({ groupId: 900 })
    const c = makeLayer({ groupId: 777 }) // its group wasn't copied
    const { layers, groups } = pasteClip(makeClipboard([a, b, c], [g]))
    expect(groups).toHaveLength(1)
    expect(groups[0]).toEqual({ ...g, id: groups[0].id })
    expect(groups[0].id).not.toBe(900)
    expect(layers[0].groupId).toBe(groups[0].id)
    expect(layers[1].groupId).toBe(groups[0].id)
    expect(layers[2].groupId).toBeUndefined()
  })

  it('pastes exact copies with fresh ids, keeping every property and order', () => {
    const a = makeLayer({ name: 'A', x: 5, y: 6, w: 20, h: 8, rotation: 30, flipX: true, opacity: 0.4, locked: true, visible: false })
    const b = textLayer('hi', 40, 2)
    const clip = makeClipboard([a, b])
    const pasted = pasteLayers(clip)
    expect(pasted.map((l) => l.id)).not.toContain(a.id)
    expect(new Set(pasted.map((l) => l.id)).size).toBe(2)
    expect(pasted[0]).toEqual({ ...a, id: pasted[0].id })
    expect(pasted[1]).toEqual({ ...b, id: pasted[1].id })
    expect(pasted[0].canvas).toBe(a.canvas)
    expect(pasted[1].text).not.toBe(b.text)
  })

  it('is a snapshot: later changes to the originals do not affect it', () => {
    const a = makeLayer({ x: 1 })
    const clip = makeClipboard([a])
    a.x = 99
    expect(pasteLayers(clip)[0].x).toBe(1)
  })

  it('centres the group on the target point, keeping relative positions', () => {
    const a = makeLayer({ x: 0, y: 0, w: 10, h: 10 })
    const b = makeLayer({ x: 30, y: 0, w: 10, h: 10 })
    const [pa, pb] = pasteLayers(makeClipboard([a, b]), { x: 100, y: 50 })
    expect(pa.x + 20).toBe(100) // group spans 0..40, centre 20
    expect(pa.y + 5).toBe(50)
    expect(pb.x - pa.x).toBe(30)
  })
})

describe('clipboardText', () => {
  it('is the text of text-only selections, in reading order', () => {
    expect(clipboardText([textLayer('b', 0, 20), textLayer('a', 0, 0)])).toBe('a\nb')
  })
  it('is null when any layer is not text, or nothing is selected', () => {
    expect(clipboardText([textLayer('a'), makeLayer()])).toBeNull()
    expect(clipboardText([])).toBeNull()
  })
})

describe('renderLayers', () => {
  it('crops to the joint bounds of visible layers, whitespace between them included', () => {
    const c = renderLayers([
      makeLayer({ x: 40, y: 10, w: 10, h: 10 }),
      makeLayer({ x: 10, y: 20, w: 10, h: 10 }),
      makeLayer({ x: 500, y: 500, visible: false }),
    ])!
    expect([c.width, c.height]).toEqual([40, 20])
  })
  it('is null when nothing is visible', () => {
    expect(renderLayers([makeLayer({ visible: false })])).toBeNull()
  })
})

describe('writeSystemClipboard', () => {
  it('writes plain text for text-only copies', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    await writeSystemClipboard(makeClipboard([textLayer('hello')]))
    expect(writeText).toHaveBeenCalledWith('hello')
  })

  it('writes a PNG for everything else and records its size', async () => {
    const write = vi.fn().mockResolvedValue(undefined)
    const items: Record<string, Promise<Blob>>[] = []
    vi.stubGlobal('navigator', { ...navigator, clipboard: { write } })
    vi.stubGlobal('ClipboardItem', class { constructor(d: Record<string, Promise<Blob>>) { items.push(d) } })
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => cb(new Blob(['12345'], { type: 'image/png' })))
    const clip = makeClipboard([makeLayer(), makeLayer({ x: 30 })])
    await writeSystemClipboard(clip)
    expect(write).toHaveBeenCalledOnce()
    expect(Object.keys(items[0])).toEqual(['image/png'])
    expect(clip.imageSize).toEqual({ w: 40, h: 10 })
  })

  it('never throws when the clipboard is unavailable', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: () => Promise.reject(new Error('denied')) } })
    await expect(writeSystemClipboard(makeClipboard([textLayer('x')]))).resolves.toBeUndefined()
  })
})

describe('isExternalPaste', () => {
  it('compares text for text copies', () => {
    const clip = makeClipboard([textLayer('a')])
    expect(isExternalPaste(clip, { text: 'a' })).toBe(false)
    expect(isExternalPaste(clip, { text: 'other' })).toBe(true)
    expect(isExternalPaste(clip, { text: '', image: { w: 3, h: 3 } })).toBe(true)
  })
  it('compares pixel size, not bytes, for image copies (browsers re-encode PNGs)', () => {
    const clip = makeClipboard([makeLayer(), textLayer('t', 30, 0)]) // text + image: still an image paste
    expect(clip.imageSize).toEqual({ w: clip.imageSize!.w, h: 10 })
    expect(isExternalPaste(clip, { text: '', image: clip.imageSize })).toBe(false)
    expect(isExternalPaste(clip, { text: '', image: { w: 1, h: 1 } })).toBe(true)
    expect(isExternalPaste(clip, { text: 'words' })).toBe(true)
    expect(isExternalPaste(clip, { text: '' })).toBe(false)
  })
})

describe('moveLayers', () => {
  const [a, b, c, d] = [1, 2, 3, 4].map((id) => makeLayer({ id }))
  const ids = (ls: { id: number }[]) => ls.map((l) => l.id)
  it('moves one step toward the front / back', () => {
    expect(ids(moveLayers([a, b, c], [c.id], 'forward'))).toEqual([1, 3, 2])
    expect(ids(moveLayers([a, b, c], [a.id], 'backward'))).toEqual([2, 1, 3])
  })
  it('keeps a selection together and in order', () => {
    expect(ids(moveLayers([a, b, c, d], [b.id, c.id], 'forward'))).toEqual([2, 3, 1, 4])
    expect(ids(moveLayers([a, b, c, d], [b.id, c.id], 'backward'))).toEqual([1, 4, 2, 3])
  })
  it('returns the same array when nothing can move', () => {
    const ls = [a, b]
    expect(moveLayers(ls, [a.id], 'forward')).toBe(ls)
    expect(moveLayers(ls, [b.id], 'backward')).toBe(ls)
    expect(moveLayers(ls, [a.id, b.id], 'forward')).toBe(ls)
  })
})
