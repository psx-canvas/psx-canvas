import { cropBox, fromCropBox, isLine, layersExtent, lineEndpoints, lineExtent, type Layer } from './layers'
import { isSelectable } from './selection'
import { lineBox } from './shapes'

interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** A group that is selected as a whole, and so is highlighted by one box instead of one per layer. */
export interface SelectedGroup {
  id: number
  /** Its selected layers that are shown. */
  shown: Layer[]
  /** The ones a resize changes (empty when the group is locked or hidden). */
  resizable: Layer[]
  /**
   * The box around the resizable layers (all shown ones when there are none), as an unrotated stand-in layer so it
   * can be resized and snapped like any other.
   */
  box: Layer
}

/** Absorbs float noise, so a box that is a whole number of pixels stays one. */
const EPS = 1e-6

function boxLayer(id: number, layers: Layer[]): Layer {
  const e = layersExtent(layers)
  const x = Math.floor(e.cx - e.w / 2 + EPS)
  const y = Math.floor(e.cy - e.h / 2 + EPS)
  const w = Math.max(1, Math.ceil(e.cx + e.w / 2 - EPS) - x)
  const h = Math.max(1, Math.ceil(e.cy + e.h / 2 - EPS) - y)
  return { id, name: '', kind: 'image', canvas: layers[0].canvas, x, y, w, h, rotation: 0, flipX: false, flipY: false, visible: true, locked: false, opacity: 1 }
}

/**
 * The groups that are selected as a whole: at least two layers, including every one the canvas can pick. A single
 * layer picked out of a group doesn't count.
 */
export function selectedGroups(layers: Layer[], selectedIds: number[]): SelectedGroup[] {
  const selected = new Set(selectedIds)
  const byGroup = new Map<number, Layer[]>()
  for (const l of layers) if (l.groupId !== undefined) byGroup.set(l.groupId, [...(byGroup.get(l.groupId) ?? []), l])
  const out: SelectedGroup[] = []
  for (const [id, members] of byGroup) {
    const picked = members.filter((l) => selected.has(l.id))
    if (picked.length < 2 || !members.filter(isSelectable).every((l) => selected.has(l.id))) continue
    const shown = picked.filter((l) => l.visible)
    if (!shown.length) continue
    const resizable = shown.filter(isSelectable)
    out.push({ id, shown, resizable, box: boxLayer(id, resizable.length ? resizable : shown) })
  }
  return out
}

/**
 * The change to one layer when the box around it is resized from `from` to `to`: its place scales with the box, and
 * its own size along its own axes (a turned layer keeps its angle). Lines move by their two ends.
 */
export function scaleLayerInBox(l: Layer, from: Box, to: Box): Partial<Layer> {
  const sx = to.w / from.w
  const sy = to.h / from.h
  const px = (x: number) => to.x + (x - from.x) * sx
  const py = (y: number) => to.y + (y - from.y) * sy
  if (isLine(l)) {
    const [a, b] = lineEndpoints(l)
    return lineBox(px(a.x), py(a.y), px(b.x), py(b.y), lineExtent(l.shape))
  }
  const v = cropBox(l)
  const r = (v.rotation * Math.PI) / 180
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  const w = Math.max(1, Math.round(v.w * Math.hypot(sx * cos, sy * sin)))
  const h = Math.max(1, Math.round(v.h * Math.hypot(sx * sin, sy * cos)))
  const box = { x: Math.round(px(v.x + v.w / 2) - w / 2), y: Math.round(py(v.y + v.h / 2) - h / 2), w, h }
  if (v === l) return box
  const real = fromCropBox(l, box)
  return { x: real.x, y: real.y, w: real.w, h: real.h }
}
