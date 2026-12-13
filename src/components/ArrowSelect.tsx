import { IconCheck, IconSelector } from '@tabler/icons-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ARROW_HEADS, ARROW_LABELS, type ArrowHead } from '../lib/shapes'
import { MaskIcon } from './MaskIcon'

interface Props {
  label: string
  value: ArrowHead
  /** The selected lines disagree: the trigger reads "Multi". */
  mixed?: boolean
  /** Mirror the icons: the head sits at the left end of the line. */
  flip?: boolean
  onChange: (v: ArrowHead) => void
}

/** Dropdown of line-end styles, each shown as a small picture of a line ending in it. */
export function ArrowSelect({ label, value, mixed, flip, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ left: 0, top: 0 })

  useLayoutEffect(() => {
    if (!open || !btn.current) return
    const r = btn.current.getBoundingClientRect()
    const h = pop.current?.offsetHeight ?? 0
    setBox({ left: r.left, top: Math.max(8, Math.min(r.bottom + 4, window.innerHeight - h - 8)) })
  }, [open])

  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => {
      const t = e.target as Node
      if (!pop.current?.contains(t) && !btn.current?.contains(t)) setOpen(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
        btn.current?.focus()
      }
    }
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('keydown', key, true)
    }
  }, [open])

  const pick = (h: ArrowHead) => {
    setOpen(false)
    btn.current?.focus()
    if (mixed || h !== value) onChange(h)
  }

  return (
    <>
      <button ref={btn} type="button" className="arrow-trigger" aria-label={label} aria-haspopup="listbox" aria-expanded={open} title={mixed ? 'Multi' : ARROW_LABELS[value]} onClick={() => setOpen((o) => !o)}>
        {mixed ? <span className="multi">Multi</span> : <MaskIcon src={`arrowheads/${value}.svg`} flip={flip} />}
        <IconSelector size={14} />
      </button>
      {open && (
        <div ref={pop} className="arrow-pop" style={box}>
          <ul role="listbox" aria-label={label}>
            {ARROW_HEADS.map((h) => (
              <li key={h} role="option" aria-selected={!mixed && h === value} aria-label={ARROW_LABELS[h]} title={ARROW_LABELS[h]} onClick={() => pick(h)}>
                <span className="check">{!mixed && h === value && <IconCheck size={14} />}</span>
                <MaskIcon src={`arrowheads/${h}.svg`} flip={flip} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
