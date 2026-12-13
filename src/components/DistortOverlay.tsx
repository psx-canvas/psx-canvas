import { useRef } from 'react'
import { dragQuad, handleCorners, type Quad } from '../lib/distort'
import type { Layer } from '../lib/layers'

const HANDLES: [number, number][] = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0], [1, 0],
  [-1, 1], [0, 1], [1, 1],
]

interface Props {
  layer: Layer
  quad: Quad
  view: { zoom: number; x: number; y: number }
  /** Client point → texture point. */
  toTexture: (clientX: number, clientY: number) => { tx: number; ty: number } | null
  onChange: (quad: Quad) => void
}

/**
 * Distort mode on top of a layer drawn without it: a handle on every corner (moves on its own) and edge (moves both
 * its corners) of the area that will be straightened. The picture outside that area is dimmed.
 */
export function DistortOverlay({ layer, quad, view, toTexture, onChange }: Props) {
  const drag = useRef<{ hx: number; hy: number; start: Quad; p0: { x: number; y: number } } | null>(null)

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
    drag.current = { hx, hy, start: quad, p0 }
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    e.stopPropagation()
    const p = boxPoint(e.clientX, e.clientY)
    if (!p) return
    const next = dragQuad(d.start, d.hx, d.hy, p.x - d.p0.x, p.y - d.p0.y)
    if (next) onChange(next)
  }
  const up = () => {
    drag.current = null
  }

  const points = quad.map((p) => `${p.x * 100},${p.y * 100}`)
  return (
    <div
      className="crop-overlay"
      data-testid="distort-overlay"
      style={{
        left: view.x + layer.x * view.zoom,
        top: view.y + layer.y * view.zoom,
        width: layer.w * view.zoom,
        height: layer.h * view.zoom,
        transform: `rotate(${layer.rotation}deg)`,
      }}
    >
      <svg className="distort-shape" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        <path className="distort-shade" d={`M0,0H100V100H0Z M${points.join(' L')}Z`} />
        <polygon data-testid="distort-outline" points={points.join(' ')} />
      </svg>
      {HANDLES.map(([hx, hy]) => {
        const ends = handleCorners(hx, hy).map((i) => quad[i])
        const x = ends.reduce((sum, p) => sum + p.x, 0) / ends.length
        const y = ends.reduce((sum, p) => sum + p.y, 0) / ends.length
        return (
          <div
            key={`${hx},${hy}`}
            className="handle crop-handle distort-handle"
            data-testid={`distort-handle-${hx},${hy}`}
            style={{ left: `${x * 100}%`, top: `${y * 100}%`, cursor: 'move' }}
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
