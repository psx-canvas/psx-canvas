import { useEffect, useRef, useState } from 'react'
import { IconLock, IconLockOpen } from '@tabler/icons-react'
import { MAX_SIZE, MIN_SIZE, type Project } from '../lib/project'
import { ColorField } from './ColorPicker'
import { EXPORT_FORMATS, clampScale, exportProject, renderPreview, type ExportFormatId } from '../lib/exportProject'
import { PropertySection } from './PropertySection'
import { ScaleField } from './ScaleField'
import { NumberField } from './NumberField'

interface Props {
  project: Project
  /** Keep proportions for the canvas size. */
  linked: boolean
  onLinkedChange: (v: boolean) => void
  /** Undoable change. */
  onChange: (patch: Partial<Project>) => void
  /** Live (non-undoable) change during a gesture; `onGestureEnd(true)` then records one undo step. */
  onPreview: (patch: Partial<Project>) => void
  onGestureStart: () => void
  onGestureEnd: (changed: boolean) => void
  /** Increments to scroll to and flash the export section (File → Export). */
  exportFlash?: number
  onError?: (message: string) => void
}

const PREVIEW_W = 216
const PREVIEW_H = 120

const clampSize = (n: number) => Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(n)))

export function ProjectPanel({ project, linked, onLinkedChange, onChange, onPreview, onGestureStart, onGestureEnd, exportFlash = 0, onError }: Props) {
  const [scale, setScale] = useState(1)
  const [format, setFormat] = useState<ExportFormatId>('png')
  const [busy, setBusy] = useState(false)
  const previewRef = useRef<HTMLCanvasElement>(null)
  const sectionRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!exportFlash) return
    sectionRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [exportFlash])
  const [preview, setPreview] = useState({ width: 1, height: 1, crisp: true })
  useEffect(() => {
    const c = previewRef.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    const r = renderPreview(project, format, PREVIEW_W, PREVIEW_H)
    c.width = r.canvas.width
    c.height = r.canvas.height
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(r.canvas, 0, 0)
    setPreview({ width: r.width, height: r.height, crisp: r.crisp })
  }, [project, format])
  const doExport = async () => {
    setBusy(true)
    try {
      await exportProject(project, clampScale(scale, project.width, project.height), format)
    } catch (e) {
      onError?.(`Export failed: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }
  const { width, height, background } = project
  const patchW = (w: number): Partial<Project> => (linked ? { width: w, height: clampSize((w * height) / width) } : { width: w })
  const patchH = (h: number): Partial<Project> => (linked ? { height: h, width: clampSize((h * width) / height) } : { height: h })
  const field = (patch: (v: number) => Partial<Project>) => ({
    onCommit: (v: number) => onChange(patch(v)),
    onLive: (v: number) => onPreview(patch(v)),
    onGestureStart,
    onGestureEnd,
  })
  const setBackground = (patch: Partial<Project['background']>) => ({ background: { ...background, ...patch } })

  return (
    <aside className="props" aria-label="Project properties">
      <div className="props-title" title={project.name}>
        {project.name}
      </div>
      <div className="props-body">
        <div className="props-row project-size">
          <NumberField label="W" value={width} min={MIN_SIZE} max={MAX_SIZE} {...field(patchW)} />
          <button
            className={linked ? 'icon-btn active' : 'icon-btn'}
            aria-label="Keep proportions"
            aria-pressed={linked}
            title="Keep proportions"
            onClick={() => onLinkedChange(!linked)}
          >
            {linked ? <IconLock size={15} /> : <IconLockOpen size={15} />}
          </button>
          <NumberField label="H" value={height} min={MIN_SIZE} max={MAX_SIZE} {...field(patchH)} />
        </div>
        <div className="props-row bg">
          <label className="props-check">
            <input
              type="checkbox"
              checked={background.enabled}
              onChange={(e) => onChange(setBackground({ enabled: e.target.checked }))}
            />
            Background color
          </label>
          {background.enabled && (
            <ColorField
              label="Background color"
              value={background.color}
              onLive={(color) => onPreview(setBackground({ color }))}
              onCommit={(color) => onChange(setBackground({ color }))}
              onGestureStart={onGestureStart}
              onGestureEnd={onGestureEnd}
            />
          )}
        </div>
        <div key={exportFlash} ref={sectionRef}>
        <PropertySection id="export" title="Export" className={exportFlash ? 'flash' : undefined} revealKey={exportFlash}>
          <div className="export-preview" style={{ width: preview.width, height: preview.height }}>
            <canvas ref={previewRef} aria-label="Export preview" className={preview.crisp ? 'crisp' : undefined} />
          </div>
          <div className="export-controls">
            <label className="export-field">
              <ScaleField value={scale} onChange={setScale} clamp={(n) => clampScale(n, width, height)} />
              <span>Size</span>
            </label>
            <label className="export-field">
              <select className="props-select" aria-label="Format" value={format} onChange={(e) => setFormat(e.target.value as ExportFormatId)}>
                {EXPORT_FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </select>
              <span>Format</span>
            </label>
          </div>
          <button className="export-btn" disabled={busy} onClick={doExport}>Export</button>
        </PropertySection>
        </div>
      </div>
    </aside>
  )
}
