import { cloneEffects, EFFECT_TYPES, type Effect } from './effects'
import { newLayerId, type Group, type Layer, type LayerKind } from './layers'
import { createProject, MAX_SIZE, type Project } from './project'
import { parseGradient } from './gradient'
import { makeShapeData, renderShape, SHAPE_KINDS, type ShapeData } from './shapes'
import { DEFAULT_TEXT, renderText, type TextData } from './textLayer'

/** Extension and format identity of a saved project. */
export const PROJECT_EXT = '.psxc'
export const PROJECT_MIME = 'application/x-psxc'
const FORMAT = 'psx-canvas'
/** Bump when the layout changes, and add a step to `migrate`. */
export const FILE_VERSION = 1

export class ProjectFileError extends Error {}

type Json = Record<string, unknown>

/** Bitmaps are immutable once created (see CLAUDE.md), so each one is encoded only once. */
const pngCache = new WeakMap<HTMLCanvasElement, string>()

/** Image, UV and drawing layers keep their pixels; text and shape layers are re-rendered from their data. */
const hasPixels = (kind: LayerKind) => kind === 'image' || kind === 'uv' || kind === 'drawing'

function encodeCanvas(canvas: HTMLCanvasElement): string {
  let url = pngCache.get(canvas)
  if (url === undefined) {
    url = canvas.toDataURL('image/png')
    pngCache.set(canvas, url)
  }
  return url
}

/** Turns a project into plain JSON-safe data (the contents of a `.psxc` file). */
export function serializeProject(p: Project): Json {
  return {
    format: FORMAT,
    version: FILE_VERSION,
    project: {
      name: p.name,
      width: p.width,
      height: p.height,
      background: p.background,
      groups: p.groups,
      layers: p.layers.map(({ canvas, ...rest }) => (hasPixels(rest.kind) ? { ...rest, pixels: encodeCanvas(canvas) } : rest)),
    },
  }
}

export const projectToJson = (p: Project) => JSON.stringify(serializeProject(p))

export const projectToBlob = (p: Project) => new Blob([projectToJson(p)], { type: PROJECT_MIME })

// ---- Loading --------------------------------------------------------------------------------------------------

const isRecord = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback)
const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback)

/** Upgrades older file layouts to the current one, one version at a time. */
function migrate(data: Json): Json {
  // No older versions exist yet; a future `if (data.version === 1) { …; data.version = 2 }` goes here.
  return data
}

async function decodePng(dataUrl: string): Promise<HTMLCanvasElement> {
  const m = /^data:image\/png;base64,(.*)$/.exec(dataUrl)
  if (!m) throw new ProjectFileError('A layer has invalid image data')
  let bytes: Uint8Array<ArrayBuffer>
  try {
    bytes = Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0))
  } catch {
    throw new ProjectFileError('A layer has invalid image data')
  }
  let bmp: ImageBitmap
  try {
    bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
  } catch {
    throw new ProjectFileError('A layer image could not be decoded')
  }
  const canvas = document.createElement('canvas')
  canvas.width = bmp.width
  canvas.height = bmp.height
  canvas.getContext('2d')!.drawImage(bmp, 0, 0)
  bmp.close?.()
  return canvas
}

function readText(v: unknown): TextData {
  if (!isRecord(v)) throw new ProjectFileError('A text layer has no text data')
  return { ...DEFAULT_TEXT, ...(v as Partial<TextData>), content: str(v.content, '') }
}

function readShape(v: unknown): ShapeData {
  if (!isRecord(v) || !SHAPE_KINDS.includes(v.kind as ShapeData['kind'])) throw new ProjectFileError('A shape layer has no shape data')
  const kind = v.kind as ShapeData['kind']
  return { ...makeShapeData(kind), ...(v as Partial<ShapeData>), kind, gradient: kind === 'line' ? null : parseGradient(v.gradient) }
}

function readEffects(v: unknown): Effect[] | undefined {
  if (!Array.isArray(v)) return undefined
  const known = v.filter((e): e is Effect => isRecord(e) && EFFECT_TYPES.includes(e.type as Effect['type']))
  return known.length ? cloneEffects(known) : undefined
}

const KINDS: LayerKind[] = ['image', 'uv', 'text', 'shape', 'drawing']

async function readLayer(v: unknown, ids: Map<number, number>): Promise<Layer> {
  if (!isRecord(v) || !KINDS.includes(v.kind as LayerKind)) throw new ProjectFileError('A layer is malformed')
  const kind = v.kind as LayerKind
  const w = Math.max(1, num(v.w, 1))
  const h = Math.max(1, num(v.h, 1))
  const base = {
    id: newLayerId(),
    name: str(v.name, 'Layer'),
    kind,
    x: num(v.x, 0),
    y: num(v.y, 0),
    w,
    h,
    rotation: num(v.rotation, 0),
    flipX: bool(v.flipX, false),
    flipY: bool(v.flipY, false),
    visible: bool(v.visible, true),
    locked: bool(v.locked, false),
    opacity: Math.min(1, Math.max(0, num(v.opacity, 1))),
    effects: readEffects(v.effects),
    groupId: typeof v.groupId === 'number' ? ids.get(v.groupId) : undefined,
  }
  if (kind === 'text') {
    const text = readText(v.text)
    return { ...base, text, canvas: renderText(text, text.sizing === 'auto-width' ? undefined : { w, h }) }
  }
  if (kind === 'shape') {
    const shape = readShape(v.shape)
    return { ...base, shape, canvas: renderShape(shape, w, h) }
  }
  if (typeof v.pixels !== 'string') throw new ProjectFileError('An image layer has no pixels')
  return { ...base, canvas: await decodePng(v.pixels) }
}

/**
 * Rebuilds a project from file contents. Ids are re-issued so a loaded project never clashes with anything
 * already in the session. Throws `ProjectFileError` for anything that isn't a valid project file.
 */
export async function deserializeProject(text: string): Promise<Project> {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new ProjectFileError('This is not a PSX Canvas project file')
  }
  if (!isRecord(data) || data.format !== FORMAT || typeof data.version !== 'number') {
    throw new ProjectFileError('This is not a PSX Canvas project file')
  }
  if (data.version > FILE_VERSION) throw new ProjectFileError('This project was saved by a newer version of PSX Canvas')
  data = migrate(data)
  const p = (data as Json).project
  if (!isRecord(p) || !Array.isArray(p.layers)) throw new ProjectFileError('The project file is incomplete')

  const size = (v: unknown) => {
    const n = num(v, NaN)
    if (!Number.isInteger(n) || n < 1 || n > MAX_SIZE) throw new ProjectFileError('The project has an invalid size')
    return n
  }
  const width = size(p.width)
  const height = size(p.height)

  const ids = new Map<number, number>()
  const groups: Group[] = (Array.isArray(p.groups) ? p.groups : []).flatMap((g) => {
    if (!isRecord(g) || typeof g.id !== 'number') return []
    const id = newLayerId()
    ids.set(g.id, id)
    return [{ id, name: str(g.name, 'Group'), visible: bool(g.visible, true), locked: bool(g.locked, false) }]
  })
  const layers = await Promise.all(p.layers.map((l) => readLayer(l, ids)))

  const bg = isRecord(p.background) ? p.background : {}
  const empty = createProject(width, height, str(p.name, 'Unnamed project'))
  return {
    ...empty,
    layers,
    groups,
    background: { enabled: bool(bg.enabled, false), color: str(bg.color, empty.background.color) },
  }
}

// ---- Files on the user's computer -------------------------------------------------------------------------------

interface FsWritable {
  write(data: Blob): Promise<void>
  close(): Promise<void>
}
/** The File System Access API handle (Chromium); absent elsewhere. */
export interface FileHandle {
  name: string
  createWritable(): Promise<FsWritable>
  getFile(): Promise<File>
}
interface FsWindow {
  showSaveFilePicker?: (o: unknown) => Promise<FileHandle>
  showOpenFilePicker?: (o: unknown) => Promise<FileHandle[]>
}
const fs = () => window as unknown as FsWindow

const PICKER_TYPES = [{ description: 'PSX Canvas project', accept: { [PROJECT_MIME]: [PROJECT_EXT] } }]

export const canPickFiles = () => typeof fs().showOpenFilePicker === 'function'

/** `name` made safe to use as a file name, with the extension. */
export const projectFileName = (name: string) => `${name.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'Untitled'}${PROJECT_EXT}`

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError'

/**
 * Writes the project to the user's computer. With an existing `handle` it overwrites that file in place
 * (unless `asNew`); otherwise it asks where to save, or downloads where the browser can't ask.
 * Resolves to the handle that was written (null when downloaded) or `undefined` if the user cancelled.
 */
export async function saveProjectFile(p: Project, handle: FileHandle | null, asNew = false): Promise<FileHandle | null | undefined> {
  const blob = projectToBlob(p)
  const picker = fs().showSaveFilePicker
  if (picker) {
    try {
      const target = handle && !asNew ? handle : await picker({ suggestedName: projectFileName(p.name), types: PICKER_TYPES })
      const w = await target.createWritable()
      await w.write(blob)
      await w.close()
      return target
    } catch (e) {
      if (isAbort(e)) return undefined
      throw e
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = projectFileName(p.name)
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
  return null
}

/** Asks for a project file with the native picker. Resolves to null if cancelled. */
export async function pickProjectFile(): Promise<{ file: File; handle: FileHandle } | null> {
  try {
    const [handle] = await fs().showOpenFilePicker!({ types: PICKER_TYPES })
    return { file: await handle.getFile(), handle }
  } catch (e) {
    if (isAbort(e)) return null
    throw e
  }
}

export const isProjectFile = (f: File) => f.name.toLowerCase().endsWith(PROJECT_EXT)
