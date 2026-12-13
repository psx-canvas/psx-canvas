import { IconChevronDown, IconSearch } from '@tabler/icons-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { TEXT_FONTS, fontStack } from '../lib/fonts'

interface Props {
  value: string
  /** The selected layers use different fonts: the trigger reads "Multi" and nothing is highlighted. */
  mixed?: boolean
  disabled?: boolean
  onChange: (name: string) => void
}

/** Font dropdown with a search box; every font name is shown in its own typeface. */
export function FontPicker({ value, mixed, disabled, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const btn = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const [box, setBox] = useState({ left: 0, top: 0, width: 0 })

  const fonts = useMemo(() => {
    const q = query.trim().toLowerCase()
    const all = mixed || TEXT_FONTS.some((f) => f.name === value) ? TEXT_FONTS : [{ name: value, stack: fontStack(value) }, ...TEXT_FONTS]
    return q ? all.filter((f) => f.name.toLowerCase().includes(q)) : all
  }, [query, value, mixed])

  const close = (refocus = false) => {
    setOpen(false)
    if (refocus) btn.current?.focus()
  }
  const pick = (name: string) => {
    if (name !== value || mixed) onChange(name)
    close(true)
  }

  const openPicker = () => {
    setQuery('')
    setActive(mixed ? 0 : Math.max(0, TEXT_FONTS.findIndex((f) => f.name === value)))
    setOpen(true)
  }

  useLayoutEffect(() => {
    if (!open || !btn.current) return
    const r = btn.current.getBoundingClientRect()
    const h = pop.current?.offsetHeight ?? 0
    setBox({ left: r.left, width: r.width, top: Math.max(8, Math.min(r.bottom + 4, window.innerHeight - h - 8)) })
  }, [open])

  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => {
      const t = e.target as Node
      if (!pop.current?.contains(t) && !btn.current?.contains(t)) setOpen(false)
    }
    document.addEventListener('pointerdown', down)
    return () => document.removeEventListener('pointerdown', down)
  }, [open])

  // Keep the highlighted row visible.
  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView?.({ block: 'nearest' })
  }, [open, active, fonts])

  return (
    <>
      <button
        ref={btn}
        type="button"
        className="font-trigger"
        aria-label="Font"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => (open ? close() : openPicker())}
      >
        {mixed ? <span className="multi">Multi</span> : <span style={{ fontFamily: fontStack(value) }}>{value}</span>}
        <IconChevronDown size={14} />
      </button>
      {open && (
        <div ref={pop} className="font-pop" style={{ left: box.left, top: box.top, width: box.width }}>
          <div className="font-search">
            <IconSearch size={14} />
            <input
              autoFocus
              aria-label="Search fonts"
              placeholder="Search Typefaces"
              spellCheck={false}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setActive(0)
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  setActive((a) => Math.min(fonts.length - 1, a + 1))
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  setActive((a) => Math.max(0, a - 1))
                } else if (e.key === 'Enter') {
                  e.preventDefault()
                  if (fonts[active]) pick(fonts[active].name)
                } else if (e.key === 'Escape') {
                  e.stopPropagation()
                  close(true)
                }
              }}
            />
          </div>
          <ul ref={list} className="font-list" role="listbox" aria-label="Fonts">
            {fonts.map((f, i) => (
              <li
                key={f.name}
                role="option"
                aria-selected={!mixed && f.name === value}
                className={`${i === active ? 'active ' : ''}${!mixed && f.name === value ? 'selected' : ''}`}
                style={{ fontFamily: f.stack }}
                onPointerMove={() => i !== active && setActive(i)}
                onClick={() => pick(f.name)}
              >
                {f.name}
              </li>
            ))}
            {fonts.length === 0 && <li className="empty">No matching fonts</li>}
          </ul>
        </div>
      )}
    </>
  )
}
