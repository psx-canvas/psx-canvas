import { IconReplace } from '@tabler/icons-react'
import { useRef, useState, type DragEvent } from 'react'

interface Props {
  /** File types offered by the picker. */
  accept: string
  onReplace: (file: File) => void
}

const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files')

/** The "Replace image" button: click to pick a file, or drop one straight onto it. */
export function ImageSection({ accept, onReplace }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  // File drags over the button stay here, so the window-wide "drop to import" handling never sees them.
  const claim = (e: DragEvent) => {
    if (!hasFiles(e)) return false
    e.preventDefault()
    e.stopPropagation()
    return true
  }

  return (
    <>
      <button
        type="button"
        className={over ? 'replace-image over' : 'replace-image'}
        title="Click to browse, or drop a file here"
        onClick={() => input.current?.click()}
        onDragEnter={(e) => { if (claim(e)) setOver(true) }}
        onDragOver={(e) => { if (claim(e)) e.dataTransfer.dropEffect = 'copy' }}
        onDragLeave={(e) => { if (claim(e)) setOver(false) }}
        onDrop={(e) => {
          if (!claim(e)) return
          setOver(false)
          const file = e.dataTransfer.files[0]
          if (file) onReplace(file)
        }}
      >
        <IconReplace size={18} />
        <span className="replace-image-label">{over ? 'Drop to replace' : 'Replace image'}</span>
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        data-testid="replace-image-input"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = '' // allow re-selecting the same file
          if (file) onReplace(file)
        }}
      />
    </>
  )
}
