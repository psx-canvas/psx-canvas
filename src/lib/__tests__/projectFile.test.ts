import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_PENCIL, makeDrawingLayer, strokeLayer } from '../drawing'
import { makeEffect } from '../effects'
import type { Group } from '../layers'
import { createProject } from '../project'
import {
  deserializeProject,
  FILE_VERSION,
  isProjectFile,
  projectFileName,
  ProjectFileError,
  projectToJson,
  saveProjectFile,
  serializeProject,
} from '../projectFile'
import { addStop, makeGradient } from '../gradient'
import { makeShapeLayer } from '../shapes'
import { makeTextLayer, withTextProps } from '../textLayer'
import { fakeBitmap, makeLayer } from '../../test/helpers'

beforeEach(() => {
  vi.stubGlobal('createImageBitmap', async () => fakeBitmap(7, 5))
})

const group = (id: number, patch: Partial<Group> = {}): Group => ({ id, name: 'Group', visible: true, locked: false, ...patch })

function sample() {
  const image = makeLayer({ name: 'brick', x: 3, y: 4, w: 20, h: 10, rotation: 15, flipX: true, opacity: 0.5, effects: [makeEffect('blur')] })
  const uv = makeLayer({ name: 'uv', kind: 'uv', locked: true })
  const text = withTextProps(makeTextLayer(5, 6), { content: 'Hello', color: '#ff0000' })
  const shape = makeShapeLayer('star', 1, 2, 30, 40)
  const g = group(900, { name: 'Pair', visible: false })
  return {
    ...createProject(128, 64, 'Sample'),
    background: { enabled: true, color: '#123456' },
    groups: [g],
    layers: [{ ...image, groupId: g.id }, { ...text, groupId: g.id }, shape, uv],
  }
}

describe('serializeProject', () => {
  it('stores pixels only for image and uv layers', () => {
    const data = serializeProject(sample()) as { version: number; project: { layers: Record<string, unknown>[] } }
    expect(data.version).toBe(FILE_VERSION)
    expect(data.project.layers.map((l) => 'pixels' in l)).toEqual([true, false, false, true])
    expect(data.project.layers.every((l) => !('canvas' in l))).toBe(true)
  })

  it('stores and restores drawing layers as pixels', async () => {
    const drawing = strokeLayer(makeDrawingLayer(), { x: 2, y: 3 }, { x: 6, y: 3 }, { color: '#ff0000', width: 1 })
    const p = { ...createProject(32, 32, 'Doodle'), layers: [drawing] }
    const data = serializeProject(p) as { project: { layers: Record<string, unknown>[] } }
    expect('pixels' in data.project.layers[0]).toBe(true)
    const [loaded] = (await deserializeProject(projectToJson(p))).layers
    expect(loaded).toMatchObject({ kind: 'drawing', name: 'Drawing', x: 2, y: 3, w: 5, h: 1 })
  })

  it('produces JSON text', () => {
    expect(JSON.parse(projectToJson(sample())).format).toBe('psx-canvas')
  })
})

describe('deserializeProject', () => {
  it('round-trips every layer kind and the project settings', async () => {
    const original = sample()
    const loaded = await deserializeProject(projectToJson(original))
    expect(loaded).toMatchObject({ name: 'Sample', width: 128, height: 64, background: { enabled: true, color: '#123456' } })
    expect(loaded.layers.map((l) => [l.kind, l.name])).toEqual(original.layers.map((l) => [l.kind, l.name]))
    const [image, text, shape, uv] = loaded.layers
    expect(image).toMatchObject({ x: 3, y: 4, w: 20, h: 10, rotation: 15, flipX: true, opacity: 0.5 })
    expect(image.effects).toHaveLength(1)
    expect(image.canvas.width).toBe(7) // pixels come back from the decoded image
    expect(text.text).toMatchObject({ content: 'Hello', color: '#ff0000' })
    expect(text.canvas).toBeInstanceOf(HTMLCanvasElement) // re-rendered, not stored
    expect(shape.shape?.kind).toBe('star')
    expect(shape.canvas.width).toBe(30)
    expect(uv.locked).toBe(true)
  })

  it('re-issues ids but keeps group membership', async () => {
    const original = sample()
    const loaded = await deserializeProject(projectToJson(original))
    const ids = [...loaded.layers.map((l) => l.id), ...loaded.groups.map((g) => g.id)]
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.some((id) => original.layers.some((l) => l.id === id))).toBe(false)
    expect(loaded.groups).toMatchObject([{ name: 'Pair', visible: false }])
    expect(loaded.layers.map((l) => l.groupId)).toEqual([loaded.groups[0].id, loaded.groups[0].id, undefined, undefined])
  })

  it('gives effects fresh ids', async () => {
    const original = sample()
    const loaded = await deserializeProject(projectToJson(original))
    expect(loaded.layers[0].effects![0].id).not.toBe(original.layers[0].effects![0].id)
  })

  it('gives each loaded project its own id', async () => {
    const json = projectToJson(sample())
    expect((await deserializeProject(json)).id).not.toBe((await deserializeProject(json)).id)
  })

  it.each([
    ['not JSON', 'nope'],
    ['another format', JSON.stringify({ format: 'other', version: 1 })],
    ['a list', '[]'],
    ['no layers', JSON.stringify({ format: 'psx-canvas', version: 1, project: { width: 8, height: 8 } })],
    ['a bad size', JSON.stringify({ format: 'psx-canvas', version: 1, project: { width: 0, height: 8, layers: [] } })],
    ['an oversized canvas', JSON.stringify({ format: 'psx-canvas', version: 1, project: { width: 99999, height: 8, layers: [] } })],
    ['an unknown layer kind', JSON.stringify({ format: 'psx-canvas', version: 1, project: { width: 8, height: 8, layers: [{ kind: 'video' }] } })],
    ['an image layer without pixels', JSON.stringify({ format: 'psx-canvas', version: 1, project: { width: 8, height: 8, layers: [{ kind: 'image' }] } })],
    ['a text layer without text', JSON.stringify({ format: 'psx-canvas', version: 1, project: { width: 8, height: 8, layers: [{ kind: 'text' }] } })],
  ])('rejects %s', async (_name, text) => {
    await expect(deserializeProject(text)).rejects.toBeInstanceOf(ProjectFileError)
  })

  it('rejects files from a newer version', async () => {
    const data = { ...serializeProject(sample()), version: FILE_VERSION + 1 }
    await expect(deserializeProject(JSON.stringify(data))).rejects.toThrow(/newer version/)
  })

  it('rejects pixels that are not a PNG data URL', async () => {
    const data = serializeProject(createProject()) as { project: { layers: unknown[] } }
    data.project.layers = [{ kind: 'image', pixels: 'http://evil.example/x.png' }]
    await expect(deserializeProject(JSON.stringify(data))).rejects.toThrow(/invalid image data/)
  })

  it('fills in missing optional fields with defaults', async () => {
    const data = {
      format: 'psx-canvas',
      version: 1,
      project: { width: 8, height: 8, layers: [{ kind: 'shape', shape: { kind: 'oval' }, w: 4, h: 4 }] },
    }
    const loaded = await deserializeProject(JSON.stringify(data))
    expect(loaded).toMatchObject({ name: 'Unnamed project', groups: [], background: { enabled: false } })
    expect(loaded.layers[0]).toMatchObject({ visible: true, locked: false, opacity: 1, rotation: 0 })
  })
})

describe('file helpers', () => {
  it('names files after the project, with a safe name and the extension', () => {
    expect(projectFileName('Brick wall')).toBe('Brick wall.psxc')
    expect(projectFileName('a/b:c')).toBe('a_b_c.psxc')
    expect(projectFileName('  ')).toBe('Untitled.psxc')
  })

  it('recognises project files by extension', () => {
    expect(isProjectFile(new File([''], 'x.PSXC'))).toBe(true)
    expect(isProjectFile(new File([''], 'x.png'))).toBe(false)
  })
})

describe('saveProjectFile', () => {
  it('downloads when the browser has no file picker', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe('Sample.psxc')
    })
    expect(await saveProjectFile(sample(), null)).toBeNull()
    expect(click).toHaveBeenCalled()
  })

  describe('with the File System Access API', () => {
    const makeHandle = () => {
      const write = vi.fn(async () => {})
      return { name: 'a.psxc', write, createWritable: vi.fn(async () => ({ write, close: vi.fn(async () => {}) })), getFile: vi.fn() }
    }

    it('asks where to save the first time, then overwrites the same file', async () => {
      const handle = makeHandle()
      const picker = vi.fn(async () => handle)
      vi.stubGlobal('showSaveFilePicker', picker)
      expect(await saveProjectFile(sample(), null)).toBe(handle)
      expect(picker).toHaveBeenCalledWith(expect.objectContaining({ suggestedName: 'Sample.psxc' }))
      expect(await saveProjectFile(sample(), handle)).toBe(handle)
      expect(picker).toHaveBeenCalledTimes(1)
      expect(handle.write).toHaveBeenCalledTimes(2)
    })

    it('Save As asks again even with a handle', async () => {
      const picker = vi.fn(async () => makeHandle())
      vi.stubGlobal('showSaveFilePicker', picker)
      await saveProjectFile(sample(), makeHandle(), true)
      expect(picker).toHaveBeenCalled()
    })

    it('resolves undefined when the user cancels the picker', async () => {
      vi.stubGlobal('showSaveFilePicker', async () => {
        throw new DOMException('cancelled', 'AbortError')
      })
      expect(await saveProjectFile(sample(), null)).toBeUndefined()
    })

    it('passes other errors on', async () => {
      vi.stubGlobal('showSaveFilePicker', async () => {
        throw new Error('disk full')
      })
      await expect(saveProjectFile(sample(), null)).rejects.toThrow('disk full')
    })
  })
})

describe('gradient shapes', () => {
  it('round-trips a shape gradient', async () => {
    const shape = makeShapeLayer('rectangle', 0, 0, 10, 10)
    const gradient = addStop(makeGradient('#ff0000'), 0.3).gradient
    const p = { ...createProject(16, 16, 'G'), layers: [{ ...shape, shape: { ...shape.shape!, gradient } }] }
    const [loaded] = (await deserializeProject(projectToJson(p))).layers
    expect(loaded.shape?.gradient).toEqual(gradient)
  })

  it('drops a malformed gradient instead of failing', async () => {
    const shape = makeShapeLayer('rectangle', 0, 0, 10, 10)
    const bad = { ...shape, shape: { ...shape.shape!, gradient: { stops: 'nope' } as never } }
    const [loaded] = (await deserializeProject(projectToJson({ ...createProject(16, 16, 'G'), layers: [bad] }))).layers
    expect(loaded.shape?.gradient).toBeNull()
  })
})

describe('pixels painted in place', () => {
  it.each([
    ['painting', false],
    ['erasing', true],
  ])('are saved after %s, even when the bitmap was already encoded', (_, erase) => {
    let version = 0
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(() => `data:${version}`)
    const pixels = (layer: ReturnType<typeof makeDrawingLayer>) =>
      (serializeProject({ ...createProject(), layers: [layer] }) as { project: { layers: { pixels: string }[] } }).project.layers[0].pixels

    const first = strokeLayer(makeDrawingLayer(), { x: 0, y: 0 }, { x: 20, y: 20 }, DEFAULT_PENCIL)
    // An autosave in the middle of a stroke encodes the bitmap...
    expect(pixels(first)).toBe('data:0')

    version = 1
    const next = strokeLayer(first, { x: 20, y: 20 }, { x: 5, y: 10 }, DEFAULT_PENCIL, first.canvas, erase)
    expect(next.canvas).toBe(first.canvas)
    // ...and the next save must not reuse it.
    expect(pixels(next)).toBe('data:1')
  })
})
