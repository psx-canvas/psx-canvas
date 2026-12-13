import { useRef } from 'react'
import type { Layer } from '../lib/layers'
import { skewFromHandle, type Rect, type SkewAngles } from '../lib/skew'

const HANDLES: [number, number][] = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0], [1, 0],
  [-1, 1], [0, 1], [1, 1],
]

const rad = (deg: number) => (deg * Math.PI) / 180

interface Props {
  layer: Layer
  skew: SkewAngles
  /** What the skew works on (the layer box, or what earlier crops left of it), around the box centre in layer px. */
  input: Rect
  /** The area the layer ends up with once skewed (and cropped), same coordinates. */
  bounds: Rect
  view: { zoom: number; x: number; y: number }
  /** Client point → texture point. */
  toTexture: (clientX: number, clientY: number) => { tx: number; ty: number } | null
  onChange: (skew: SkewAngles) => void
}

/**
 * Skew mode on top of a layer (drawn already sheared): the sheared picture's outline is drawn in grey with a handle on
 * every corner and edge, and the box it will occupy once applied is dashed. Dragging an edge handle slides that edge
 * along itself (a horizontal or vertical skew); a corner handle sets both angles at once.
 */
export function SkewOverlay({ layer, skew, input, bounds, view, toTexture, onChange }: Props) {
  const drag = useRef<{ hx: number; hy: number; start: SkewAngles } | null>(null)

  /** Pointer in the layer box's own axes (the layer's rotation undone), in px from its centre. */
  const localPoint = (clientX: number, clientY: number) => {
    const t = toTexture(clientX, clientY)
    if (!t) return null
    const a = rad(-layer.rotation)
    const dx = t.tx - (layer.x + layer.w / 2)
    const dy = t.ty - (layer.y + layer.h / 2)
    return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) }
  }

  const down = (e: React.PointerEvent, hx: number, hy: number) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { hx, hy, start: skew }
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    e.stopPropagation()
    const p = localPoint(e.clientX, e.clientY)
    if (!p) return
    onChange(skewFromHandle(d.start, d.hx, d.hy, p.x, p.y, input))
  }
  const up = () => {
    drag.current = null
  }

  // Corners of the sheared picture and the handle spots, as offsets from the box centre in screen px.
  const tx = Math.tan(rad(skew.x))
  const ty = Math.tan(rad(skew.y))
  const spot = (hx: number, hy: number) => {
    const x = hx < 0 ? input.x0 : hx > 0 ? input.x1 : (input.x0 + input.x1) / 2
    const y = hy < 0 ? input.y0 : hy > 0 ? input.y1 : (input.y0 + input.y1) / 2
    return { x: (x + tx * y) * view.zoom, y: (y + ty * x) * view.zoom }
  }
  const corners = [spot(-1, -1), spot(1, -1), spot(1, 1), spot(-1, 1)]

  return (
    <div
      className="crop-overlay skew-overlay"
      data-testid="skew-overlay"
      style={{
        left: view.x + layer.x * view.zoom,
        top: view.y + layer.y * view.zoom,
        width: layer.w * view.zoom,
        height: layer.h * view.zoom,
        transform: `rotate(${layer.rotation}deg)`,
      }}
    >
      <div
        className="skew-bounds"
        data-testid="skew-bounds"
        style={{ left: `calc(50% + ${bounds.x0 * view.zoom}px)`, top: `calc(50% + ${bounds.y0 * view.zoom}px)`, width: (bounds.x1 - bounds.x0) * view.zoom, height: (bounds.y1 - bounds.y0) * view.zoom }}
      />
      <svg className="skew-shape" style={{ left: '50%', top: '50%' }} width="1" height="1" overflow="visible" aria-hidden>
        <polygon points={corners.map((c) => `${c.x},${c.y}`).join(' ')} />
      </svg>
      {HANDLES.map(([hx, hy]) => {
        const p = spot(hx, hy)
        return (
          <div
            key={`${hx},${hy}`}
            className="handle crop-handle skew-handle"
            data-testid={`skew-handle-${hx},${hy}`}
            style={{ left: `calc(50% + ${p.x}px)`, top: `calc(50% + ${p.y}px)`, cursor: 'move' }}
            onPointerDown={(e) => down(e, hx, hy)}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
          />
        )
      })}
    </div>
  )
}
