import { newLayerId, type Layer } from './layers'

export const IMAGE_ACCEPT = 'image/*'
export const UV_ACCEPT = '.png,.svg,image/png,image/svg+xml'

type Ext = 'png' | 'svg'

const RASTER_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif']

function extOf(file: File): Ext | null {
  const ext = file.name.split('.').pop()?.toLowerCase()
  if (ext === 'png' || ext === 'svg') return ext
  if (file.type === 'image/png') return 'png'
  if (file.type === 'image/svg+xml') return 'svg'
  return null
}

/** Largest size with the given aspect ratio that fits inside the texture (may upscale). */
function fit(w: number, h: number, tw: number, th: number, upscale = true) {
  const s = Math.min(tw / w, th / h, upscale ? Infinity : 1)
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) }
}

function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not decode the image'))
    img.src = url
  })
}

async function fromPng(file: File, tw: number, th: number, upscale: boolean) {
  const bmp = await createImageBitmap(file)
  const { width, height } = fit(bmp.width, bmp.height, tw, th, upscale)
  const canvas = makeCanvas(width, height)
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bmp, 0, 0, width, height)
  bmp.close()
  return canvas
}

/** Natural aspect ratio of an SVG from its viewBox, falling back to width/height. */
function svgSize(root: Element): { w: number; h: number } | null {
  const vb = root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(parseFloat)
  if (vb && vb.length === 4 && vb[2] > 0 && vb[3] > 0) return { w: vb[2], h: vb[3] }
  const w = parseFloat(root.getAttribute('width') ?? '')
  const h = parseFloat(root.getAttribute('height') ?? '')
  return w > 0 && h > 0 ? { w, h } : null
}

async function fromSvg(file: File, tw: number, th: number, upscale: boolean) {
  const doc = new DOMParser().parseFromString(await file.text(), 'image/svg+xml')
  const root = doc.documentElement
  if (root.localName !== 'svg' || doc.querySelector('parsererror')) throw new Error('Invalid SVG file')
  const size = svgSize(root)
  if (!size) throw new Error('SVG has no size (needs a viewBox or width/height)')
  const { width, height } = fit(size.w, size.h, tw, th, upscale)

  // Render the vector directly at the target size so lines stay crisp.
  if (!root.hasAttribute('viewBox')) root.setAttribute('viewBox', `0 0 ${size.w} ${size.h}`)
  root.setAttribute('width', String(width))
  root.setAttribute('height', String(height))
  const blob = new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' })
  const url = URL.createObjectURL(blob)
  try {
    const img = await loadImage(url)
    const canvas = makeCanvas(width, height)
    canvas.getContext('2d')!.drawImage(img, 0, 0, width, height)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** True if the file can be loaded as a UV layout. */
export const isUVFile = (file: File) => extOf(file) !== null

/** True if the file can be imported as an ordinary image layer. */
export const isImageFile = (file: File) => {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  return RASTER_EXTS.includes(ext) || ext === 'svg' || file.type.startsWith('image/')
}

function makeLayer(canvas: HTMLCanvasElement, file: File, kind: Layer['kind'], locked: boolean, texW: number, texH: number): Layer {
  return {
    id: newLayerId(),
    name: file.name.replace(/\.[^.]+$/, ''),
    kind,
    visible: true,
    locked,
    opacity: 1,
    canvas,
    // centred in the texture
    x: Math.round((texW - canvas.width) / 2),
    y: Math.round((texH - canvas.height) / 2),
    w: canvas.width,
    h: canvas.height,
    rotation: 0,
    flipX: false,
    flipY: false,
  }
}

/** Builds a UV layer from a PNG or SVG file, scaled as large as possible within the texture. UV layers start locked. */
export async function loadUVLayer(file: File, texW: number, texH: number): Promise<Layer> {
  const ext = extOf(file)
  if (!ext) throw new Error('Unsupported file type. Use PNG or SVG.')
  const canvas = ext === 'png' ? await fromPng(file, texW, texH, true) : await fromSvg(file, texW, texH, true)
  return makeLayer(canvas, file, 'uv', true, texW, texH)
}

/** Builds an image layer at its native size (only shrunk if larger than the texture). */
export async function loadImageLayer(file: File, texW: number, texH: number): Promise<Layer> {
  if (!isImageFile(file)) throw new Error('Unsupported file type. Use an image file.')
  const isSvg = file.name.toLowerCase().endsWith('.svg') || file.type === 'image/svg+xml'
  let canvas: HTMLCanvasElement
  try {
    canvas = isSvg ? await fromSvg(file, texW, texH, false) : await fromPng(file, texW, texH, false)
  } catch (e) {
    throw e instanceof Error && isSvg ? e : new Error('Could not decode the image')
  }
  return makeLayer(canvas, file, 'image', false, texW, texH)
}
