import { IconClipboard, IconColorPicker, IconCopy, IconTrash } from '@tabler/icons-react'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { ContextMenu } from './ContextMenu'
import { addStop, gradientCss, gradientFromText, gradientToText, makeGradient, moveStop, removeStop, setStopColor, type Gradient } from '../lib/gradient'
import { hsvToRgb, parseHex, rgbToHsv, toHex, type HSV, type RGBA } from '../lib/color'

interface EyeDropperCtor {
  new (): { open: () => Promise<{ sRGBHex: string }> }
}
const eyeDropper = () => (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper

/** Fallback for when the system clipboard can't be read or written (permissions, insecure context). */
let copiedColor: string | null = null

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))
const WIDTH = 276

interface Props {
  /** `#rrggbb` or `#rrggbbaa`. */
  value: string
  disabled?: boolean
  /** While the colour is fully transparent, picking one (area, hue, hex, RGB, eyedropper) also makes it opaque. */
  opaqueOnPick?: boolean
  /** The selected layers have different colours: the swatch shows "…" instead of a colour. */
  mixed?: boolean
  label?: string
  /** Live update during a drag; the drag is bracketed by the gesture callbacks (one undo step). */
  onLive: (v: string) => void
  /** A discrete change (typed value, key press, eyedropper). */
  onCommit: (v: string) => void
  onGestureStart: () => void
  onGestureEnd: (changed: boolean) => void
  /** Called when the popover opens or closes. */
  onOpenChange?: (open: boolean) => void
  /**
   * Gradient support: when `onGradient` is given the picker offers solid / linear gradient. `gradient` is the
   * current gradient (null/undefined = solid). With a gradient, `value`/`onLive`/`onCommit` are not used: the
   * picker edits the selected stop and reports the whole gradient (`live` = mid-gesture; null = back to solid).
   */
  gradient?: Gradient | null
  onGradient?: (gradient: Gradient | null, live: boolean) => void
}

/** Pointer-drag helper: reports the position within the element as 0–1 fractions. */
function useDrag(onMove: (x: number, y: number) => void, onStart: () => void, onEnd: () => void) {
  const state = useRef<object | null>(null)
  const at = (e: ReactPointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    onMove(r.width ? clamp01((e.clientX - r.left) / r.width) : 0, r.height ? clamp01((e.clientY - r.top) / r.height) : 0)
  }
  const end = () => {
    if (!state.current) return
    state.current = null
    onEnd()
  }
  return {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
      state.current = {}
      onStart()
      at(e)
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      if (state.current) at(e)
    },
    onPointerUp: end,
    onPointerCancel: end,
  }
}

/** Swatch button that opens a colour popover (saturation/brightness area, hue and alpha sliders, hex and RGBA fields). */
export function ColorField({ value: solidValue, disabled, mixed: solidMixed, label = 'Text color', onLive, onCommit, onGestureStart, onGestureEnd, gradient, onGradient, onOpenChange, opaqueOnPick }: Props) {
  const [open, setOpen] = useState(false)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: 0, top: 0 })

  // With a gradient, the picker edits the selected stop's colour.
  useEffect(() => {
    onOpenChange?.(open)
    return () => onOpenChange?.(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  const [stopIndex, setStopIndex] = useState(0)
  const sel = gradient ? Math.min(stopIndex, gradient.stops.length - 1) : 0
  const value = gradient ? gradient.stops[sel].color : solidValue
  const mixed = gradient ? false : solidMixed

  const rgba = parseHex(value) ?? { r: 0, g: 0, b: 0, a: 1 }
  // HSV is kept separately so hue/saturation survive passing through black, white and grey.
  const [hsv, setHsv] = useState<HSV>(() => rgbToHsv(rgba))
  const lastEmitted = useRef(value)
  useEffect(() => {
    if (value !== lastEmitted.current) {
      lastEmitted.current = value
      setHsv(rgbToHsv(parseHex(value) ?? rgba))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  const dragChanged = useRef(false)
  const emit = (next: RGBA, live: boolean) => {
    const hex = toHex(next)
    lastEmitted.current = hex
    if (hex === value && !mixed) return
    if (live) dragChanged.current = true
    if (gradient && onGradient) onGradient(setStopColor(gradient, sel, hex), live)
    else (live ? onLive : onCommit)(hex)
  }
  const endDrag = () => {
    onGestureEnd(dragChanged.current)
    dragChanged.current = false
  }
  /** The alpha a newly picked colour gets. */
  const pickAlpha = opaqueOnPick && rgba.a === 0 ? 1 : rgba.a
  const setFrom = (h: HSV, a: number, live: boolean) => {
    setHsv(h)
    emit(hsvToRgb(h, a), live)
  }
  const setRgba = (next: RGBA) => {
    setHsv(rgbToHsv(next))
    emit(next, false)
  }

  useLayoutEffect(() => {
    if (!open || !btn.current) return
    const r = btn.current.getBoundingClientRect()
    const h = pop.current?.offsetHeight ?? 0
    setPos({
      left: Math.max(8, Math.min(r.right - WIDTH, window.innerWidth - WIDTH - 8)),
      top: Math.max(8, Math.min(r.bottom + 6, window.innerHeight - h - 8)),
    })
  }, [open])

  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => {
      const t = e.target as Node
      if (!pop.current?.contains(t) && !btn.current?.contains(t)) setOpen(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        btn.current?.focus()
      }
    }
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('keydown', key)
    }
  }, [open])

  const area = useDrag((x, y) => setFrom({ ...hsv, s: x, v: 1 - y }, pickAlpha, true), onGestureStart, endDrag)
  const hue = useDrag((x) => setFrom({ ...hsv, h: Math.min(359.99, x * 360) }, pickAlpha, true), onGestureStart, endDrag)
  const alpha = useDrag((x) => setFrom(hsv, Math.round(x * 100) / 100, true), onGestureStart, endDrag)

  const copyColor = async () => {
    copiedColor = gradient ? gradientToText(gradient) : value
    try {
      await navigator.clipboard.writeText(copiedColor)
    } catch {
      /* the in-app copy still works */
    }
  }
  const pasteColor = async () => {
    let text = copiedColor ?? '' // only used when the system clipboard can't be read
    try {
      text = await navigator.clipboard.readText()
    } catch {
      /* fall back to the in-app copy */
    }
    const g = gradientFromText(text)
    if (g) {
      // A copied gradient: applied as a gradient where supported, otherwise as its first colour.
      if (onGradient) {
        setStopIndex(0)
        onGradient(g, false)
        return
      }
      text = g.stops[0].color
    }
    const c = parseHex(text)
    if (c) {
      const hex = toHex(c)
      lastEmitted.current = hex
      setHsv(rgbToHsv(c))
      // A copied colour goes to the selected stop of a gradient.
      if (gradient && onGradient) onGradient(setStopColor(gradient, sel, hex), false)
      else onCommit(hex)
    }
  }

  const solid = toHex({ ...rgba, a: 1 })
  const pure = toHex(hsvToRgb({ h: hsv.h, s: 1, v: 1 }))
  const Dropper = eyeDropper()

  return (
    <>
      <button
        ref={btn}
        type="button"
        className="color-swatch"
        aria-label={label}
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        onContextMenu={(e) => {
          if (disabled) return
          e.preventDefault()
          setOpen(false)
          setMenu({ x: e.clientX, y: e.clientY })
        }}
      >
        {mixed ? (
          <span className="mixed" aria-label="Multiple colors">…</span>
        ) : (
          <span style={{ background: `${gradient ? gradientCss(gradient) : `linear-gradient(${value}, ${value})`}, var(--check)` }} />
        )}
      </button>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            { label: gradient ? 'Copy gradient' : 'Copy color', icon: <IconCopy size={14} />, disabled: mixed, onSelect: copyColor },
            { label: gradient ? 'Paste gradient' : 'Paste color', icon: <IconClipboard size={14} />, onSelect: pasteColor },
          ]}
        />
      )}
      {open && (
        <div ref={pop} className="color-pop" role="dialog" aria-label="Color picker" style={{ left: pos.left, top: pos.top, width: WIDTH }}>
          {onGradient && (
            <>
              <div className="cp-modes" role="group" aria-label="Fill type">
                <button type="button" className={gradient ? '' : 'active'} aria-pressed={!gradient} aria-label="Solid color" title="Solid color"
                  onClick={() => gradient && onGradient(null, false)}>
                  <span className="cp-mode-solid" />
                </button>
                <button type="button" className={gradient ? 'active' : ''} aria-pressed={!!gradient} aria-label="Linear gradient" title="Linear gradient"
                  onClick={() => {
                    if (gradient) return
                    setStopIndex(0)
                    onGradient(makeGradient(solidValue), false)
                  }}>
                  <span className="cp-mode-linear" />
                </button>
              </div>
              {gradient && (
                <GradientSlider
                  gradient={gradient}
                  selected={sel}
                  onSelect={setStopIndex}
                  onChange={(g, live) => onGradient(g, live)}
                  onGestureStart={onGestureStart}
                  onGestureEnd={onGestureEnd}
                />
              )}
            </>
          )}
          <div
            className="cp-area"
            role="slider"
            aria-label="Saturation and brightness"
            aria-valuetext={`Saturation ${Math.round(hsv.s * 100)}%, brightness ${Math.round(hsv.v * 100)}%`}
            aria-valuenow={Math.round(hsv.s * 100)}
            style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${pure})` }}
            {...area}
          >
            <span className="cp-thumb" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` }} />
          </div>
          <div className="cp-controls">
            <button
              type="button"
              className="cp-dropper"
              aria-label="Pick color from screen"
              disabled={!Dropper}
              onClick={async () => {
                try {
                  const { sRGBHex } = await new Dropper!().open()
                  const c = parseHex(sRGBHex)
                  if (c) setRgba({ ...c, a: pickAlpha })
                } catch {
                  /* cancelled */
                }
              }}
            >
              <IconColorPicker size={20} />
            </button>
            <div className="cp-sliders">
              <div
                className="cp-slider cp-hue"
                role="slider"
                tabIndex={0}
                aria-label="Hue"
                aria-valuemin={0}
                aria-valuemax={360}
                aria-valuenow={Math.round(hsv.h)}
                onKeyDown={(e) => {
                  const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0
                  if (!d) return
                  e.preventDefault()
                  setFrom({ ...hsv, h: (hsv.h + d * (e.shiftKey ? 10 : 1) + 360) % 360 }, pickAlpha, false)
                }}
                {...hue}
              >
                <span className="cp-thumb" style={{ left: `${(hsv.h / 360) * 100}%`, background: pure }} />
              </div>
              <div
                className="cp-slider cp-alpha"
                role="slider"
                tabIndex={0}
                aria-label="Opacity"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(rgba.a * 100)}
                onKeyDown={(e) => {
                  const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0
                  if (!d) return
                  e.preventDefault()
                  setFrom(hsv, clamp01(Math.round(rgba.a * 100 + d * (e.shiftKey ? 10 : 1)) / 100), false)
                }}
                {...alpha}
              >
                <span className="cp-alpha-fill" style={{ background: `linear-gradient(to right, transparent, ${solid})` }} />
                <span className="cp-thumb" style={{ left: `${rgba.a * 100}%`, background: solid }} />
              </div>
            </div>
            <span className="cp-preview" aria-hidden>
              <span style={{ background: `linear-gradient(${value}, ${value}), var(--check)` }} />
            </span>
          </div>
          <div className="cp-fields">
            <HexField value={solid.slice(1)} onCommit={(c) => setRgba({ ...c, a: c.a === 1 ? pickAlpha : c.a })} />
            {(['r', 'g', 'b'] as const).map((ch) => (
              <CpNumber key={ch} label={ch.toUpperCase()} value={rgba[ch]} max={255} onCommit={(n) => setRgba({ ...rgba, [ch]: n, a: pickAlpha })} />
            ))}
            <CpNumber label="Alpha" value={Math.round(rgba.a * 100)} max={100} onCommit={(n) => setRgba({ ...rgba, a: n / 100 })} />
          </div>
        </div>
      )}
    </>
  )
}

/** The gradient's stops on a bar: click a stop to select it, drag a middle one to move it, click the bar to add one. */
function GradientSlider({ gradient, selected, onSelect, onChange, onGestureStart, onGestureEnd }: {
  gradient: Gradient
  selected: number
  onSelect: (i: number) => void
  onChange: (g: Gradient, live: boolean) => void
  onGestureStart: () => void
  onGestureEnd: (changed: boolean) => void
}) {
  const track = useRef<HTMLDivElement>(null)
  const dragging = useRef<{ index: number; changed: boolean } | null>(null)
  const last = gradient.stops.length - 1
  const posAt = (clientX: number) => {
    const r = track.current!.getBoundingClientRect()
    return r.width ? clamp01((clientX - r.left) / r.width) : 0
  }
  const latest = useRef(gradient)
  useEffect(() => {
    latest.current = gradient
  })
  return (
    <div className="cp-gradient">
      <div
        ref={track}
        className="cp-gradient-track"
        data-testid="gradient-track"
        onPointerDown={(e) => {
          if (e.target !== e.currentTarget) return
          e.preventDefault()
          const { gradient: g, index } = addStop(gradient, posAt(e.clientX))
          onSelect(index)
          onChange(g, false)
        }}
      >
        <span className="cp-gradient-bar" style={{ background: `${gradientCss(gradient)}, var(--check)` }} />
        {gradient.stops.map((s, i) => (
          <button
            key={i}
            type="button"
            className={`cp-stop${i === selected ? ' selected' : ''}`}
            aria-label={`Color stop ${i + 1}`}
            aria-pressed={i === selected}
            style={{ left: `${s.pos * 100}%`, background: s.color }}
            onPointerDown={(e) => {
              e.preventDefault()
              e.stopPropagation()
              onSelect(i)
              e.currentTarget.setPointerCapture(e.pointerId)
              dragging.current = { index: i, changed: false }
              onGestureStart()
            }}
            onPointerMove={(e) => {
              const d = dragging.current
              if (!d) return
              const next = moveStop(latest.current, d.index, posAt(e.clientX))
              if (next === latest.current) return
              d.changed = true
              latest.current = next
              onChange(next, true)
            }}
            onPointerUp={() => {
              const d = dragging.current
              dragging.current = null
              if (d) onGestureEnd(d.changed)
            }}
            onPointerCancel={() => {
              const d = dragging.current
              dragging.current = null
              if (d) onGestureEnd(d.changed)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Backspace' || e.key === 'Delete') {
                if (i === 0 || i === last) return
                e.preventDefault()
                onSelect(i - 1)
                onChange(removeStop(gradient, i), false)
              } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault()
                onChange(moveStop(gradient, i, s.pos + (e.key === 'ArrowRight' ? 0.01 : -0.01) * (e.shiftKey ? 10 : 1)), false)
              }
            }}
          />
        ))}
      </div>
      <button type="button" className="cp-dropper" aria-label="Delete stop" title="Delete stop" disabled={selected <= 0 || selected >= last}
        onClick={() => {
          onSelect(selected - 1)
          onChange(removeStop(gradient, selected), false)
        }}>
        <IconTrash size={16} />
      </button>
    </div>
  )
}

function HexField({ value, onCommit }: { value: string; onCommit: (c: RGBA) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = (text: string) => {
    setDraft(null)
    const c = parseHex(text)
    if (c) onCommit(c)
  }
  return (
    <label className="cp-field cp-hex">
      <span className="cp-input">
        <span className="cp-hash">#</span>
        <input
          aria-label="Hex"
          value={draft ?? value}
          spellCheck={false}
          maxLength={9}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => draft !== null && commit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            else if (e.key === 'Escape') {
              e.stopPropagation()
              setDraft(null)
              e.currentTarget.blur()
            }
          }}
        />
      </span>
      <span className="cp-caption">Hex</span>
    </label>
  )
}

function CpNumber({ label, value, max, onCommit }: { label: string; value: number; max: number; onCommit: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = (text: string) => {
    setDraft(null)
    const n = Number(text)
    if (text.trim() === '' || !Number.isFinite(n)) return
    onCommit(Math.min(max, Math.max(0, Math.round(n))))
  }
  return (
    <label className="cp-field">
      <span className="cp-input">
        <input
          aria-label={label}
          inputMode="numeric"
          value={draft ?? String(value)}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => draft !== null && commit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            else if (e.key === 'Escape') {
              e.stopPropagation()
              setDraft(null)
              e.currentTarget.blur()
            }
          }}
        />
      </span>
      <span className="cp-caption">{label}</span>
    </label>
  )
}
