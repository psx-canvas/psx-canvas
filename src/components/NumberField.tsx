import { IconChevronDown, IconChevronUp } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'

export interface FieldProps {
  label: string
  value: number
  onCommit: (v: number) => void
  /** Live update while a chevron is held; the whole hold is bracketed by the gesture callbacks (one undo step). */
  onLive: (v: number) => void
  onGestureStart: () => void
  onGestureEnd: (changed: boolean) => void
  disabled?: boolean
  min?: number
  max?: number
  decimals?: number
  /** Show the label under the input instead of inside it. */
  caption?: boolean
  /** The value is automatic: shown as "auto" until the user types a number. Clearing the field (or typing "auto") calls `onAuto`. */
  auto?: boolean
  onAuto?: () => void
  /** Several layers disagree on the value: shown empty with a "Multi" placeholder; typing sets it for all of them. */
  mixed?: boolean
  /** Tooltip for the whole field. */
  title?: string
}

const fmt = (v: number, decimals: number) => String(Number(v.toFixed(decimals)))

/** Number input that commits on Enter/blur, reverts on Escape and steps with the arrow keys. */
export function NumberField({ label, value, onCommit, onLive, onGestureStart, onGestureEnd, disabled, min, max, decimals = 0, caption, auto, onAuto, mixed, title }: FieldProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const cancelled = useRef(false)

  const normalise = (n: number) => {
    if (min !== undefined) n = Math.max(min, n)
    if (max !== undefined) n = Math.min(max, n)
    return Number(n.toFixed(decimals))
  }

  const commit = (text: string) => {
    setDraft(null)
    if (onAuto && (text.trim() === '' || text.trim().toLowerCase() === 'auto')) {
      if (!auto) onAuto()
      return
    }
    const n = Number(text)
    if (text.trim() === '' || !Number.isFinite(n)) return
    const next = normalise(n)
    if (next !== value || auto || mixed) onCommit(next)
  }

  // Holding a chevron: step once immediately, then repeat after a short delay.
  const current = useRef(value)
  useEffect(() => {
    current.current = value
  }, [value])
  const hold = useRef<{ delay?: number; repeat?: number; changed: boolean } | null>(null)

  const stopHold = () => {
    const h = hold.current
    if (!h) return
    clearTimeout(h.delay)
    clearInterval(h.repeat)
    hold.current = null
    onGestureEnd(h.changed)
  }
  useEffect(() => () => clearTimeout(hold.current?.delay) , [])
  useEffect(() => () => clearInterval(hold.current?.repeat), [])

  const startHold = (dir: 1 | -1) => {
    stopHold()
    if (mixed) return
    current.current = Number(draft ?? value) || 0
    setDraft(null)
    const h: NonNullable<typeof hold.current> = { changed: false }
    hold.current = h
    onGestureStart()
    const step = () => {
      const n = normalise(current.current + dir)
      if (n === current.current) return
      current.current = n
      h.changed = true
      onLive(n)
    }
    step()
    h.delay = window.setTimeout(() => {
      h.repeat = window.setInterval(step, 50)
    }, 400)
  }

  return (
    <label title={title} className={`num-field${caption ? ' below' : ''}${auto && !mixed && draft === null ? ' auto' : ''}`}>
      <span className="num-box">
        <input
          value={draft ?? (mixed ? '' : auto ? 'auto' : fmt(value, decimals))}
          placeholder={mixed ? 'Multi' : undefined}
          disabled={disabled}
          inputMode="decimal"
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => {
            if (cancelled.current) cancelled.current = false
            else if (draft !== null) commit(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            else if (e.key === 'Escape') {
              cancelled.current = true
              setDraft(null)
              e.currentTarget.blur()
            } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !(mixed && draft === null)) {
              e.preventDefault()
              const step = (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1)
              commit(String((Number(draft ?? value) || 0) + step))
            }
          }}
        />
        {!caption && <span className="num-label">{label}</span>}
        {!disabled && !mixed && (
          <span className="num-spin">
            {([1, -1] as const).map((dir) => (
              <button
                key={dir}
                type="button"
                tabIndex={-1}
                aria-label={dir > 0 ? `Increase ${label}` : `Decrease ${label}`}
                onPointerDown={(e) => {
                  e.preventDefault()
                  e.currentTarget.setPointerCapture(e.pointerId)
                  startHold(dir)
                }}
                onPointerUp={stopHold}
                onPointerCancel={stopHold}
              >
                {dir > 0 ? <IconChevronUp size={8} stroke={3} /> : <IconChevronDown size={8} stroke={3} />}
              </button>
            ))}
          </span>
        )}
      </span>
      {caption && <span className="num-caption">{label}</span>}
    </label>
  )
}
