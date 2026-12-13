import { IconGripHorizontal } from '@tabler/icons-react'
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { EraserSettings, PencilSettings } from '../lib/drawing'
import { TOOLS, toolDef, type ToolId } from '../lib/tools'
import { EraserSection } from './EraserSection'
import { FillSection } from './FillSection'
import { PencilSection } from './PencilSection'

/** Gap (px) between the toolbox and the edges (rulers) of the workspace it starts in. */
export const TOOLBOX_MARGIN = 8

/** Digits as small raised characters (a native <option> can't hold markup). */
const superscript = (s: string) => s.replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)])

interface Props {
  tool: ToolId
  onToolChange: (tool: ToolId) => void
  pencil: PencilSettings
  onPencilChange: (patch: Partial<PencilSettings>) => void
  eraser: EraserSettings
  onEraserChange: (patch: Partial<EraserSettings>) => void
}

/** Floating tool picker. Its parent is the area it can move around in; a tool may add sections below the picker. */
export function Toolbox({ tool, onToolChange, pencil, onPencilChange, eraser, onEraserChange }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x: TOOLBOX_MARGIN, y: TOOLBOX_MARGIN })
  const grab = useRef<{ px: number; py: number; x: number; y: number } | null>(null)
  const Icon = toolDef(tool).icon

  const onGrab = (e: ReactPointerEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    grab.current = { px: e.clientX, py: e.clientY, x: pos.x, y: pos.y }
  }
  const onMove = (e: ReactPointerEvent) => {
    const g = grab.current
    const el = ref.current
    if (!g || !el) return
    let x = g.x + e.clientX - g.px
    let y = g.y + e.clientY - g.py
    // Stay inside the workspace (sizes are unknown, i.e. 0, before layout).
    const parent = el.parentElement
    if (parent && parent.clientWidth > 0) x = Math.min(x, parent.clientWidth - el.offsetWidth)
    if (parent && parent.clientHeight > 0) y = Math.min(y, parent.clientHeight - el.offsetHeight)
    setPos({ x: Math.max(0, x), y: Math.max(0, y) })
  }
  const onRelease = () => {
    grab.current = null
  }

  return (
    <div ref={ref} className="toolbox" role="group" aria-label="Toolbox" style={{ left: pos.x, top: pos.y }}>
      <div
        className="toolbox-grip"
        role="separator"
        aria-label="Move toolbox"
        title="Drag to move"
        onPointerDown={onGrab}
        onPointerMove={onMove}
        onPointerUp={onRelease}
        onPointerCancel={onRelease}
      >
        <IconGripHorizontal size={14} />
      </div>
      <div className="toolbox-body">
        <div className="toolbox-tool">
          <Icon size={16} />
          <select className="props-select" aria-label="Tool" value={tool} onChange={(e) => {
              onToolChange(e.target.value as ToolId)
              // Global shortcuts ignore focused selects; hand the keyboard back to the app.
              e.target.blur()
            }}
          >
            {TOOLS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label} {superscript(t.hotkey)}
              </option>
            ))}
          </select>
        </div>
        {tool === 'pencil' && <PencilSection pencil={pencil} onChange={onPencilChange} />}
        {tool === 'bucket' && <FillSection pencil={pencil} onChange={onPencilChange} />}
        {tool === 'eraser' && <EraserSection eraser={eraser} onChange={onEraserChange} />}
      </div>
    </div>
  )
}
