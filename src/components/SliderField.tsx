import { useRef } from 'react'
import { NumberField } from './NumberField'

interface Props {
  label: string
  /** Shown inside the number input (e.g. `%`, `px`). */
  unit?: string
  value: number
  mixed?: boolean
  /** Range of the slider. */
  min: number
  max: number
  /** Limits of the typed value; default to the slider's. `Infinity` lets the input go past the slider's end. */
  inputMin?: number
  inputMax?: number
  onChange: (v: number) => void
  /** Live update while the slider is dragged; bracketed by the gesture callbacks (one undo step). */
  onPreview: (v: number) => void
  onGestureStart: () => void
  onGestureEnd: (changed: boolean) => void
  /** Only the slider; the value is shown elsewhere. */
  hideInput?: boolean
}

/** A labelled slider with a number input beside it (like Opacity). */
export function SliderField({ label, unit = '', value, mixed, min, max, inputMin = min, inputMax = max, onChange, onPreview, onGestureStart, onGestureEnd, hideInput }: Props) {
  const gesture = useRef<{ changed: boolean } | null>(null)
  const end = () => {
    if (gesture.current) onGestureEnd(gesture.current.changed)
    gesture.current = null
  }
  return (
    <div className="slider-field">
      <div className="props-label">{label}</div>
      <div className={hideInput ? 'props-row slider-only' : 'props-row opacity'}>
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          value={Math.min(max, Math.max(min, value))}
          className={mixed ? 'mixed' : undefined}
          aria-label={label}
          onPointerDown={() => {
            gesture.current = { changed: false }
            onGestureStart()
          }}
          onPointerUp={end}
          onPointerCancel={end}
          onChange={(e) => {
            const v = Number(e.target.value)
            if (gesture.current) {
              gesture.current.changed = true
              onPreview(v)
            } else onChange(v) // keyboard: one undo step per change
          }}
        />
        {!hideInput && <NumberField
          label={unit}
          value={value}
          min={inputMin}
          max={inputMax === Infinity ? undefined : inputMax}
          mixed={mixed}
          onCommit={onChange}
          onLive={onPreview}
          onGestureStart={onGestureStart}
          onGestureEnd={onGestureEnd}
        />}
      </div>
    </div>
  )
}
