import { IconArrowsMove } from '@tabler/icons-react'
import { useRef } from 'react'
import { moveCrop, resizeCrop } from '../lib/crop'
import type { CropRect } from '../lib/effects'
import type { Layer } from '../lib/layers'

const HANDLES: [number, number][] = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0], [1, 0],
  [-1, 1], [0, 1], [1, 1],
]

/** CSS resize cursor for a handle direction, accounting for the layer's rotation. */
function cursorFor(hx: number, hy: number, rotation: number) {
  const deg = (Math.atan2(hy, hx) * 180) / Math.PI + rotation
  const idx = ((Math.round(deg / 45) % 4) + 4) % 4
  return ['ew', 'nwse', 'ns', 'nesw'][idx]
}

interface Props {
  layer: Layer
  rect: CropRect
  view: { zoom: number; x: number; y: number }
  /** Client point → texture point. */
  toTexture: (clientX: number, clientY: number) => { tx: number; ty: number } | null
  onChange: (rect: CropRect) => void
}

/**
 * Crop mode on top of a layer drawn in full: the kept rectangle has a dashed grey border, the rest of the picture is
 * dimmed. Edges and corners resize it (Shift keeps its proportions); the middle handle moves it inside the picture.
 */
export function CropOverlay({ layer, rect, view, toTexture, onChange }: Props) {
  const drag = useRef<{ hx: number; hy: number; start: CropRect; p0: { x: number; y: number } } | null>(null)

  /** Pointer as fractions of the layer box (the box is turned by the layer's rotation; its content flips inside it). */
  const boxPoint = (clientX: number, clientY: number) => {
    const t = toTexture(clientX, clientY)
    if (!t) return null
    const a = (-layer.rotation * Math.PI) / 180
    const dx = t.tx - (layer.x + layer.w / 2)
    const dy = t.ty - (layer.y + layer.h / 2)
    return {
      x: (dx * Math.cos(a) - dy * Math.sin(a) + layer.w / 2) / layer.w,
      y: (dx * Math.sin(a) + dy * Math.cos(a) + layer.h / 2) / layer.h,
    }
  }

  const down = (e: React.PointerEvent, hx: number, hy: number) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    const p0 = boxPoint(e.clientX, e.clientY)
    if (!p0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { hx, hy, start: rect, p0 }
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    e.stopPropagation()
    const p = boxPoint(e.clientX, e.clientY)
    if (!p) return
    if (d.hx === 0 && d.hy === 0) onChange(moveCrop(d.start, p.x - d.p0.x, p.y - d.p0.y))
    else onChange(resizeCrop(d.start, d.hx, d.hy, p.x, p.y, e.shiftKey, layer.w, layer.h))
  }
  const up = () => {
    drag.current = null
  }
  const events = (hx: number, hy: number) => ({
    onPointerDown: (e: React.PointerEvent) => down(e, hx, hy),
    onPointerMove: move,
    onPointerUp: up,
    onPointerCancel: up,
  })

  const pct = (v: number) => `${v * 100}%`
  return (
    <div
      className="crop-overlay"
      data-testid="crop-overlay"
      style={{
        left: view.x + layer.x * view.zoom,
        top: view.y + layer.y * view.zoom,
        width: layer.w * view.zoom,
        height: layer.h * view.zoom,
        transform: `rotate(${layer.rotation}deg)`,
      }}
    >
      <div className="crop-dim">
        <div className="crop-shade" style={{ left: pct(rect.x), top: pct(rect.y), width: pct(rect.w), height: pct(rect.h) }} />
      </div>
      <div className="crop-rect" data-testid="crop-rect" style={{ left: pct(rect.x), top: pct(rect.y), width: pct(rect.w), height: pct(rect.h) }}>
        {HANDLES.map(([hx, hy]) => (
          <div
            key={`${hx},${hy}`}
            className="handle crop-handle"
            data-testid={`crop-handle-${hx},${hy}`}
            style={{ left: `${(hx + 1) * 50}%`, top: `${(hy + 1) * 50}%`, cursor: `${cursorFor(hx, hy, layer.rotation)}-resize` }}
            {...events(hx, hy)}
          />
        ))}
        <div className="crop-move" data-testid="crop-move" title="Move crop area" {...events(0, 0)}>
          <IconArrowsMove size={14} />
        </div>
      </div>
    </div>
  )
}
