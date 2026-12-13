import { drawLayer } from './layers'
import type { Project } from './project'

export const EXPORT_SCALES = [0.5, 1, 2, 4, 8, 16] as const
export const MIN_SCALE = 0.1
export const MAX_SCALE = 16
/** Largest output dimension in pixels (canvas limits differ per browser; this is safe in all). */
export const MAX_OUTPUT = 16384

export const formatScale = (n: number) => `${Number(n.toFixed(2))}x`

/** Parses "2", "2x", "0.5X" …; null when it isn't a positive number. */
export function parseScale(text: string): number | null {
  const m = /^\s*(\d*\.?\d+)\s*x?\s*$/i.exec(text)
  if (!m) return null
  const n = Number(m[1])
  return n > 0 ? n : null
}

/** Keeps a scale within the allowed range and so that neither output side exceeds `MAX_OUTPUT`. */
export function clampScale(scale: number, width: number, height: number): number {
  const cap = Math.min(MAX_SCALE, MAX_OUTPUT / Math.max(width, height, 1))
  return Math.round(Math.min(cap, Math.max(MIN_SCALE, scale)) * 100) / 100
}
export const EXPORT_FORMATS = [
  { id: 'png', label: 'PNG', mime: 'image/png', ext: 'png' },
  { id: 'jpg', label: 'JPG', mime: 'image/jpeg', ext: 'jpg' },
  { id: 'webp', label: 'WebP', mime: 'image/webp', ext: 'webp' },
  { id: 'svg', label: 'SVG', mime: 'image/svg+xml', ext: 'svg' },
  { id: 'pdf', label: 'PDF', mime: 'application/pdf', ext: 'pdf' },
] as const
export type ExportFormatId = (typeof EXPORT_FORMATS)[number]['id']

export const exportFormat = (id: ExportFormatId) => EXPORT_FORMATS.find((f) => f.id === id) ?? EXPORT_FORMATS[0]

/** Characters that are invalid in filenames on common platforms are replaced. */
export function exportFileName(name: string, format: ExportFormatId): string {
  const base = name.trim().replace(/[\\/:*?"<>|]+/g, '_') || 'texture'
  return `${base}.${exportFormat(format).ext}`
}

const sameSize = (p: Project, scale: number) => Math.round(p.width * scale) === p.width && Math.round(p.height * scale) === p.height

/** Renders the visible layers at 1x, then enlarges with nearest-neighbour so pixels stay crisp. */
export function renderProject(project: Project, scale: number, format: ExportFormatId): HTMLCanvasElement {
  const base = document.createElement('canvas')
  base.width = project.width
  base.height = project.height
  const ctx = base.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  // JPG has no alpha: fall back to white when the project background is off.
  if (project.background.enabled || format === 'jpg') {
    ctx.fillStyle = project.background.enabled ? project.background.color : '#ffffff'
    ctx.fillRect(0, 0, project.width, project.height)
  }
  for (let i = project.layers.length - 1; i >= 0; i--) {
    if (project.layers[i].visible) drawLayer(ctx, project.layers[i])
  }
  if (sameSize(project, scale)) return base
  const out = document.createElement('canvas')
  out.width = Math.max(1, Math.round(project.width * scale))
  out.height = Math.max(1, Math.round(project.height * scale))
  const octx = out.getContext('2d')!
  octx.imageSmoothingEnabled = false
  octx.drawImage(base, 0, 0, out.width, out.height)
  return out
}

const toBlob = (canvas: HTMLCanvasElement, mime: string) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode image'))), mime, 0.95),
  )

/** An SVG wrapping the raster; the image is flagged for nearest-neighbour display so pixels stay crisp. */
export function buildSvg(width: number, height: number, pngDataUrl: string): string {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">\n` +
    `  <image width="${width}" height="${height}" style="image-rendering:pixelated" image-rendering="pixelated" href="${pngDataUrl}"/>\n` +
    `</svg>\n`
  )
}

async function deflate(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined' || typeof Blob.prototype.stream !== 'function') return null
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** A one-page PDF (page size = image size in points) with the image as lossless RGB plus an alpha mask when needed. */
export async function buildPdf(width: number, height: number, rgba: Uint8ClampedArray | Uint8Array): Promise<Uint8Array> {
  const n = width * height
  const rgb = new Uint8Array(n * 3)
  const alpha = new Uint8Array(n)
  let translucent = false
  for (let i = 0; i < n; i++) {
    rgb[i * 3] = rgba[i * 4]
    rgb[i * 3 + 1] = rgba[i * 4 + 1]
    rgb[i * 3 + 2] = rgba[i * 4 + 2]
    alpha[i] = rgba[i * 4 + 3]
    if (alpha[i] !== 255) translucent = true
  }
  const enc = new TextEncoder()
  const chunks: Uint8Array[] = []
  let length = 0
  const offsets: number[] = []
  const push = (c: Uint8Array | string) => {
    const b = typeof c === 'string' ? enc.encode(c) : c
    chunks.push(b)
    length += b.length
  }
  const stream = async (id: number, dict: string, data: Uint8Array) => {
    const z = await deflate(data)
    const body = z ?? data
    offsets[id] = length
    push(`${id} 0 obj\n<< ${dict}${z ? ' /Filter /FlateDecode' : ''} /Length ${body.length} >>\nstream\n`)
    push(body)
    push('\nendstream\nendobj\n')
  }
  const object = (id: number, body: string) => {
    offsets[id] = length
    push(`${id} 0 obj\n${body}\nendobj\n`)
  }
  push('%PDF-1.4\n')
  object(1, '<< /Type /Catalog /Pages 2 0 R >>')
  object(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>')
  object(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Contents 4 0 R /Resources << /XObject << /Im0 5 0 R >> >> >>`)
  await stream(4, '', enc.encode(`q ${width} 0 0 ${height} 0 0 cm /Im0 Do Q`))
  await stream(
    5,
    `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Interpolate false${translucent ? ' /SMask 6 0 R' : ''}`,
    rgb,
  )
  let count = 6
  if (translucent) {
    await stream(6, `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceGray /BitsPerComponent 8`, alpha)
    count = 7
  }
  const xref = length
  push(`xref\n0 ${count}\n0000000000 65535 f \n`)
  for (let i = 1; i < count; i++) push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`)
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  const out = new Uint8Array(length)
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.length
  }
  return out
}

/** Encodes the project in the chosen format. */
export async function encodeProject(project: Project, scale: number, format: ExportFormatId): Promise<Blob> {
  const f = exportFormat(format)
  const canvas = renderProject(project, scale, format)
  if (format === 'svg') {
    const png = await toBlob(canvas, 'image/png')
    const url = await new Promise<string>((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(r.result as string)
      r.onerror = () => reject(r.error)
      r.readAsDataURL(png)
    })
    return new Blob([buildSvg(canvas.width, canvas.height, url)], { type: f.mime })
  }
  if (format === 'pdf') {
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    return new Blob([(await buildPdf(canvas.width, canvas.height, data)) as BlobPart], { type: f.mime })
  }
  return toBlob(canvas, f.mime)
}

/**
 * A preview that matches the export: images that need shrinking are averaged down in halving steps (so 1px
 * lines survive); small ones are shown at a whole-number zoom with crisp pixels.
 */
export function renderPreview(project: Project, format: ExportFormatId, boxW: number, boxH: number) {
  const src = renderProject(project, 1, format)
  const fit = Math.min(boxW / project.width, boxH / project.height)
  const zoom = fit >= 1 ? Math.floor(fit) : fit
  const width = Math.max(1, Math.round(project.width * zoom))
  const height = Math.max(1, Math.round(project.height * zoom))
  if (fit >= 1) return { canvas: src, width, height, crisp: true }
  let cur = src
  while (cur.width / 2 >= width && cur.height / 2 >= height) {
    const half = document.createElement('canvas')
    half.width = Math.ceil(cur.width / 2)
    half.height = Math.ceil(cur.height / 2)
    const c = half.getContext('2d')!
    c.imageSmoothingEnabled = true
    c.imageSmoothingQuality = 'high'
    c.drawImage(cur, 0, 0, half.width, half.height)
    cur = half
  }
  const out = document.createElement('canvas')
  out.width = width
  out.height = height
  const c = out.getContext('2d')!
  c.imageSmoothingEnabled = true
  c.imageSmoothingQuality = 'high'
  c.drawImage(cur, 0, 0, width, height)
  return { canvas: out, width, height, crisp: false }
}

interface SaveWindow {
  showSaveFilePicker?: (o: {
    suggestedName: string
    types: { description: string; accept: Record<string, string[]> }[]
  }) => Promise<{ createWritable: () => Promise<{ write: (b: Blob) => Promise<void>; close: () => Promise<void> }> }>
}

/** Asks where to save (native dialog when supported, else a download) and writes the file. Resolves false if cancelled. */
export async function exportProject(project: Project, scale: number, format: ExportFormatId): Promise<boolean> {
  const f = exportFormat(format)
  const blob = await encodeProject(project, scale, format)
  const suggestedName = exportFileName(project.name, format)
  const picker = (window as SaveWindow).showSaveFilePicker
  if (picker) {
    try {
      const handle = await picker.call(window, {
        suggestedName,
        types: [{ description: f.label, accept: { [f.mime]: [`.${f.ext}`] } }],
      })
      const w = await handle.createWritable()
      await w.write(blob)
      await w.close()
      return true
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false
      throw e
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = suggestedName
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
  return true
}
