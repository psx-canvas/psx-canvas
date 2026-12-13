import { cloneEffects } from './effects'
import { drawLayer, layersExtent, newLayerId, type Group, type Layer } from './layers'

/**
 * What Copy/Cut put on the clipboard: an exact snapshot of the layers (every property, in stacking
 * order) for pasting back into the app, plus how they were published to the system clipboard so a
 * later paste can tell whether the system clipboard has since been replaced by something else.
 */
export interface LayerClipboard {
  /** Top-to-bottom, like `Project.layers`. */
  layers: Layer[]
  /** The groups the layers belonged to (only groups copied whole), so pasting recreates them. */
  groups: Group[]
  /** Plain text published to the system clipboard (only when every copied layer is text). */
  text: string | null
  /** Pixel size of the PNG published to the system clipboard (browsers re-encode it, so bytes can't be compared). */
  imageSize?: { w: number; h: number }
}

/** Snapshot of the given layers in stacking order. Layers are immutable, so bitmaps are shared. */
export function makeClipboard(layers: Layer[], groups: Group[] = []): LayerClipboard {
  const image = renderLayers(layers)
  const ids = new Set(groups.map((g) => g.id))
  return {
    groups: groups.map((g) => ({ ...g })),
    layers: layers.map((l) => ({ ...l, groupId: l.groupId !== undefined && ids.has(l.groupId) ? l.groupId : undefined, text: l.text && { ...l.text }, shape: l.shape && { ...l.shape }, effects: cloneEffects(l.effects) })),
    text: clipboardText(layers),
    imageSize: image ? { w: image.width, h: image.height } : undefined,
  }
}

/** The text to paste into other apps: set only when every layer is a text layer (read top-to-bottom, left-to-right). */
export function clipboardText(layers: Layer[]): string | null {
  if (!layers.length || !layers.every((l) => l.kind === 'text' && l.text)) return null
  return [...layers]
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((l) => l.text!.content)
    .join('\n')
}

/**
 * Renders the layers exactly as they appear on the canvas, cropped to their joint bounds, so gaps between
 * them stay transparent. Hidden layers are left out; null when nothing is visible.
 */
export function renderLayers(layers: Layer[]): HTMLCanvasElement | null {
  const visible = layers.filter((l) => l.visible)
  if (!visible.length) return null
  const e = layersExtent(visible)
  const ox = Math.floor(e.cx - e.w / 2)
  const oy = Math.floor(e.cy - e.h / 2)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(e.cx + e.w / 2) - ox)
  canvas.height = Math.max(1, Math.ceil(e.cy + e.h / 2) - oy)
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  ctx.translate(-ox, -oy)
  for (let i = visible.length - 1; i >= 0; i--) drawLayer(ctx, visible[i])
  return canvas
}

const toBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode image'))), 'image/png'),
  )

/**
 * Publishes the clipboard to the system: text when every layer is text, otherwise a PNG of the layers.
 * Best effort — browsers may refuse (no permission, unsupported); in-app copy/paste doesn't depend on it.
 */
export async function writeSystemClipboard(clip: LayerClipboard): Promise<void> {
  try {
    if (clip.text !== null) {
      await navigator.clipboard.writeText(clip.text)
      return
    }
    const canvas = renderLayers(clip.layers)
    if (!canvas || typeof ClipboardItem === 'undefined') return
    // Handing over the promise keeps Safari happy: it requires the write to start inside the user gesture.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': toBlob(canvas) })])
  } catch {
    // ignore
  }
}

/**
 * Whether pasted system-clipboard content is something other than what this app last copied. Text is compared
 * directly; images by pixel size (the browser may re-encode the PNG, so bytes differ even for our own copy).
 */
export function isExternalPaste(clip: LayerClipboard, pasted: { text: string; image?: { w: number; h: number } }): boolean {
  const norm = (s: string) => s.replace(/\r\n/g, '\n')
  if (clip.text !== null) return norm(pasted.text) !== norm(clip.text)
  if (pasted.image) return !clip.imageSize || pasted.image.w !== clip.imageSize.w || pasted.image.h !== clip.imageSize.h
  return pasted.text !== ''
}

/**
 * Copies of the clipboard's layers and groups with fresh ids and every other property intact; copied groups are
 * recreated and their pasted layers join them. With `at`, everything is moved so the centre of its bounds lands
 * on that texture point; otherwise it keeps its position.
 */
export function pasteClip(clip: LayerClipboard, at?: { x: number; y: number }): { layers: Layer[]; groups: Group[] } {
  let dx = 0
  let dy = 0
  if (at) {
    const e = layersExtent(clip.layers)
    dx = Math.round(at.x - e.cx)
    dy = Math.round(at.y - e.cy)
  }
  const groupIds = new Map(clip.groups.map((g) => [g.id, newLayerId()]))
  // Pasted layers land on top of the stack, keeping only the groups that were copied along.
  const layers = clip.layers.map((l) => ({
    ...l,
    id: newLayerId(),
    groupId: l.groupId === undefined ? undefined : groupIds.get(l.groupId),
    x: l.x + dx,
    y: l.y + dy,
    text: l.text && { ...l.text },
    shape: l.shape && { ...l.shape },
    effects: cloneEffects(l.effects),
  }))
  return { layers, groups: clip.groups.map((g) => ({ ...g, id: groupIds.get(g.id)! })) }
}

/** Just the pasted layers of `pasteClip`. */
export const pasteLayers = (clip: LayerClipboard, at?: { x: number; y: number }): Layer[] => pasteClip(clip, at).layers

/** Moves the layers one step towards the front (`forward`) or back, keeping their relative order. */
export function moveLayers(layers: Layer[], ids: number[], dir: 'forward' | 'backward'): Layer[] {
  const out = [...layers]
  const picked = (l: Layer) => ids.includes(l.id)
  if (dir === 'forward') {
    for (let i = 1; i < out.length; i++) {
      if (picked(out[i]) && !picked(out[i - 1])) [out[i - 1], out[i]] = [out[i], out[i - 1]]
    }
  } else {
    for (let i = out.length - 2; i >= 0; i--) {
      if (picked(out[i]) && !picked(out[i + 1])) [out[i + 1], out[i]] = [out[i], out[i + 1]]
    }
  }
  return out.some((l, i) => l !== layers[i]) ? out : layers
}
