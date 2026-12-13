import { useEffect, useRef } from 'react'
import { IMPORT_OPTIONS, type ImportOptionId } from '../lib/importOptions'

interface Props {
  files: File[]
  onChoose: (id: ImportOptionId) => void
  onCancel: () => void
}

export function ImportDialog({ files, onChoose, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    ref.current?.showModal()
  }, [])

  // Number keys 1, 2, … pick the matching option.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const opt = IMPORT_OPTIONS[Number(e.key) - 1]
      if (opt && files.every(opt.eligible)) {
        e.preventDefault()
        onChoose(opt.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [files, onChoose])

  return (
    <dialog ref={ref} className="dialog import-dialog" onClose={onCancel}>
      <h2>Select import action</h2>
      <p className="import-files" title={files.map((f) => f.name).join('\n')}>
        {files.length === 1 ? files[0].name : `${files.length} files`}
      </p>

      <div className="import-options">
        {IMPORT_OPTIONS.map(({ id, label, description, Icon, eligible }, i) => (
          <button
            key={id}
            className="import-option"
            disabled={!files.every(eligible)}
            onClick={() => onChoose(id)}
          >
            <kbd className="import-key">{i + 1}</kbd>
            <Icon size={32} stroke={1.5} />
            <span className="import-option-label">{label}</span>
            {description && <span className="import-option-desc">{description}</span>}
          </button>
        ))}
      </div>

      <div className="actions">
        <button type="button" onClick={() => ref.current?.close()}>
          Cancel
        </button>
      </div>
    </dialog>
  )
}
