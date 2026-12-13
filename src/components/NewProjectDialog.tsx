import { useEffect, useRef, useState } from 'react'
import {
  DEFAULT_SIZE,
  SIZE_PRESETS,
  parseSize,
} from '../lib/project'

interface Props {
  onCreate: (width: number, height: number) => void
  onCancel: () => void
}

export function NewProjectDialog({ onCreate, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [width, setWidth] = useState(String(DEFAULT_SIZE))
  const [height, setHeight] = useState(String(DEFAULT_SIZE))

  useEffect(() => {
    ref.current?.showModal()
  }, [])

  const w = parseSize(width)
  const h = parseSize(height)
  const valid = w !== null && h !== null

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (valid) onCreate(w, h)
  }

  return (
    <dialog ref={ref} className="dialog" onClose={onCancel}>
      <form onSubmit={submit}>
        <h2>New Project</h2>

        <div className="field-row">
          <label>
            Width
            <input
              type="text"
              inputMode="numeric"
              value={width}
              onChange={(e) => setWidth(e.target.value)}
              aria-invalid={w === null}
              autoFocus
            />
          </label>
          <span className="times">×</span>
          <label>
            Height
            <input
              type="text"
              inputMode="numeric"
              value={height}
              onChange={(e) => setHeight(e.target.value)}
              aria-invalid={h === null}
            />
          </label>
          <span className="unit">px</span>
        </div>

        <div className="presets" role="group" aria-label="Size presets">
          {SIZE_PRESETS.map((s) => (
            <button
              type="button"
              key={s}
              className={width === String(s) && height === String(s) ? 'preset selected' : 'preset'}
              onClick={() => {
                setWidth(String(s))
                setHeight(String(s))
              }}
            >
              {s}×{s}
            </button>
          ))}
        </div>

        <div className="actions">
          <button type="button" onClick={() => ref.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={!valid}>
            Create
          </button>
        </div>
      </form>
    </dialog>
  )
}
