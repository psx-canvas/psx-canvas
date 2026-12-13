import { IconChevronDown } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { EXPORT_SCALES, formatScale, parseScale } from '../lib/exportProject'

interface Props {
  value: number
  onChange: (scale: number) => void
  /** Applied to typed values (e.g. range limits); presets are passed through it too. */
  clamp?: (scale: number) => number
}

/** Editable size multiplier ("2x") with a dropdown of presets. */
export function ScaleField({ value, onChange, clamp = (n) => n }: Props) {
  const [text, setText] = useState(formatScale(value))
  const [shown, setShown] = useState(value)
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  // Follow outside changes (e.g. clamping after the project is resized) without clobbering typing.
  if (shown !== value) {
    setShown(value)
    setText(formatScale(value))
  }

  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', away)
    return () => window.removeEventListener('pointerdown', away)
  }, [open])

  const apply = (n: number) => {
    const v = clamp(n)
    setText(formatScale(v))
    onChange(v)
  }
  const commit = () => {
    const n = parseScale(text)
    if (n === null) setText(formatScale(value))
    else apply(n)
  }

  return (
    <div className="scale-field" ref={root}>
      <input
        className="props-select"
        aria-label="Size"
        value={text}
        spellCheck={false}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') setOpen(false)
        }}
        onFocus={(e) => e.currentTarget.select()}
      />
      <button type="button" className="scale-toggle" aria-label="Size presets" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <IconChevronDown size={14} />
      </button>
      {open && (
        <ul className="scale-menu" role="listbox" aria-label="Size presets">
          {EXPORT_SCALES.map((s) => (
            <li key={s}>
              <button
                type="button"
                role="option"
                aria-selected={s === value}
                onClick={() => {
                  apply(s)
                  setOpen(false)
                }}
              >
                {formatScale(s)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
