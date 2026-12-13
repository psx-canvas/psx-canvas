import { useEffect, useRef } from 'react'
import { DEFAULT_BORDER, DEFAULT_FILL, drawShape, lineEnds, traceShape, type ShapeData } from '../lib/shapes'

interface Props {
  shape: ShapeData
  /** The layer's size, so the icon keeps its proportions (and corner radius) when scaled down. */
  w: number
  h: number
  flipX?: boolean
  flipY?: boolean
  /** Edge of the square the shape must fit in, in CSS px. */
  size?: number
  /** `icon`: plain fill with a 1px border. `outline`: just the outline, in the current text colour. */
  variant?: 'icon' | 'outline'
}

const DPR = 2

/** A small canvas preview of a shape layer's true shape, contained in a square. */
export function ShapeIcon({ shape, w, h, flipX, flipY, size = 16, variant = 'icon' }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    // Leave room for the 1px border, then fit the layer's box inside the square.
    const room = size - 2
    const k = room / Math.max(w, h, 1)
    const iw = Math.max(1, w * k)
    const ih = Math.max(1, h * k)
    ctx.save()
    ctx.scale(DPR, DPR)
    ctx.translate(size / 2, size / 2)
    ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1)
    ctx.translate(-iw / 2, -ih / 2)
    const scaled: ShapeData = { ...shape, corners: shape.corners * k, radii: shape.radii && (shape.radii.map((r) => r * k) as ShapeData['radii']), thickness: 1 }
    ctx.lineWidth = 1
    ctx.lineJoin = 'round'
    if (shape.kind === 'line') {
      const [a, b] = lineEnds(iw, ih, 3)
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.lineCap = 'round'
      if (variant === 'icon') {
        ctx.strokeStyle = DEFAULT_BORDER
        ctx.lineWidth = 3
        ctx.stroke()
        ctx.strokeStyle = DEFAULT_FILL
        ctx.lineWidth = 1
        ctx.stroke()
      } else {
        ctx.strokeStyle = getComputedStyle(canvas).color || '#000'
        ctx.lineWidth = 1.5
        ctx.stroke()
      }
    } else if (variant === 'icon') {
      drawShape(ctx, { ...scaled, fill: DEFAULT_FILL, gradient: null }, iw, ih)
      ctx.beginPath()
      traceShape(ctx, scaled, iw, ih)
      ctx.strokeStyle = DEFAULT_BORDER
      ctx.stroke()
    } else {
      ctx.beginPath()
      traceShape(ctx, scaled, iw, ih)
      ctx.strokeStyle = getComputedStyle(canvas).color || '#000'
      ctx.lineWidth = 1.5
      ctx.stroke()
    }
    ctx.restore()
  }, [shape, w, h, flipX, flipY, size, variant])

  return <canvas ref={ref} className="shape-icon" width={size * DPR} height={size * DPR} style={{ width: size, height: size }} aria-hidden />
}
