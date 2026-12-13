import { useEffect, useRef } from 'react'
import { minorStepFor, niceStep } from '../lib/rulerSteps'

export const RULER_SIZE = 20


interface RulerProps {
  vertical?: boolean
  length: number
  /** Screen position (within this ruler's axis) of texture coordinate 0. */
  origin: number
  zoom: number
  /** Texture size along this axis, used to highlight the canvas extent. */
  extent: number
  /** Changes when the theme changes so the canvas repaints with the new colours. */
  theme: string
}

function Ruler({ vertical, length, origin, zoom, extent, theme }: RulerProps) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas || length <= 0) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round((vertical ? RULER_SIZE : length) * dpr)
    canvas.height = Math.round((vertical ? length : RULER_SIZE) * dpr)
    const ctx = canvas.getContext('2d')!
    ctx.scale(dpr, dpr)

    const css = getComputedStyle(document.documentElement)
    const col = (name: string) => css.getPropertyValue(name).trim()
    const BG = col('--panel')
    const EXTENT_BG = col('--ruler-extent')
    const TICK = col('--ruler-tick')
    const TEXT = col('--ruler-text')
    const BORDER = col('--border')

    const W = vertical ? RULER_SIZE : length
    const H = vertical ? length : RULER_SIZE

    ctx.fillStyle = BG
    ctx.fillRect(0, 0, W, H)

    // Highlight the span covered by the texture.
    const lo = Math.max(0, origin)
    const hi = Math.min(length, origin + extent * zoom)
    if (hi > lo) {
      ctx.fillStyle = EXTENT_BG
      if (vertical) ctx.fillRect(0, lo, W, hi - lo)
      else ctx.fillRect(lo, 0, hi - lo, H)
    }

    const major = niceStep(zoom, 60)
    const minor = minorStepFor(major)
    const tMin = Math.floor(-origin / zoom / minor) * minor - minor
    const tMax = (length - origin) / zoom + minor

    ctx.font = '10px system-ui, sans-serif'
    ctx.textBaseline = 'top'
    ctx.lineWidth = 1
    ctx.strokeStyle = TICK

    for (let t = tMin; t <= tMax; t += minor) {
      const isMajor = t % major === 0
      if (!isMajor && minor * zoom < 5) continue
      const p = Math.round(origin + t * zoom) + 0.5
      const from = RULER_SIZE
      const to = isMajor ? 4 : RULER_SIZE - 5
      ctx.beginPath()
      if (vertical) {
        ctx.moveTo(from, p)
        ctx.lineTo(to, p)
      } else {
        ctx.moveTo(p, from)
        ctx.lineTo(p, to)
      }
      ctx.stroke()
      if (isMajor) {
        ctx.fillStyle = TEXT
        if (vertical) {
          ctx.save()
          ctx.translate(3, p - 3)
          ctx.rotate(-Math.PI / 2)
          ctx.fillText(String(t), 0, 0)
          ctx.restore()
        } else {
          ctx.fillText(String(t), p + 3, 3)
        }
      }
    }

    // Inner border against the workspace.
    ctx.strokeStyle = BORDER
    ctx.beginPath()
    if (vertical) {
      ctx.moveTo(RULER_SIZE - 0.5, 0)
      ctx.lineTo(RULER_SIZE - 0.5, H)
    } else {
      ctx.moveTo(0, RULER_SIZE - 0.5)
      ctx.lineTo(W, RULER_SIZE - 0.5)
    }
    ctx.stroke()
  }, [vertical, length, origin, zoom, extent, theme])

  return (
    <canvas
      ref={ref}
      className={vertical ? 'ruler vertical' : 'ruler horizontal'}
      style={vertical ? { width: RULER_SIZE, height: length } : { width: length, height: RULER_SIZE }}
    />
  )
}

interface RulersProps {
  width: number
  height: number
  viewX: number
  viewY: number
  zoom: number
  textureWidth: number
  textureHeight: number
  theme: string
}

export function Rulers(p: RulersProps) {
  return (
    <>
      <div className="ruler-corner" />
      <Ruler length={p.width} origin={p.viewX} zoom={p.zoom} extent={p.textureWidth} theme={p.theme} />
      <Ruler vertical length={p.height} origin={p.viewY} zoom={p.zoom} extent={p.textureHeight} theme={p.theme} />
    </>
  )
}
