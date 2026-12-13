import {
  IconAlignCenter,
  IconAlignJustified,
  IconAlignLeft,
  IconAlignRight,
  IconArrowAutofitHeight,
  IconArrowAutofitWidth,
  IconLayoutAlignBottom,
  IconLayoutAlignMiddle,
  IconLayoutAlignTop,
  IconSquareDashed,
} from '@tabler/icons-react'
import type { ComponentType } from 'react'
import { FONT_STYLES } from '../lib/fonts'
import { MIXED, commonValue, type Mixed } from '../lib/selection'
import { lineHeightPx, type TextAlign, type TextData, type TextSizing, type TextVAlign } from '../lib/textLayer'
import { ColorField } from './ColorPicker'
import { FontPicker } from './FontPicker'
import { NumberField } from './NumberField'

interface Props {
  /** One entry per selected text layer; fields they disagree on show as "Multi". */
  texts: TextData[]
  disabled: boolean
  onChange: (patch: Partial<TextData>) => void
  /** Live update while a chevron is held; bracketed by the gesture callbacks (one undo step). */
  onPreview: (patch: Partial<TextData>) => void
  onGestureStart: () => void
  onGestureEnd: (changed: boolean) => void
}

type Icon = ComponentType<{ size?: number; stroke?: number }>

const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform)
const hint = (key: string) => (IS_MAC ? `⌘${key}` : `Ctrl+${key}`)
const shiftHint = (key: string) => (IS_MAC ? `⇧⌘${key}` : `Ctrl+Shift+${key}`)

function Segmented<T extends string>({ value, options, onSelect, disabled }: {
  value: T | Mixed
  options: { id: T; label: string; icon: Icon; disabled?: boolean; shortcut?: string }[]
  onSelect: (v: T) => void
  disabled?: boolean
}) {
  return (
    <div className="segmented" role="group">
      {options.map(({ id, label, icon: Icon, disabled: d, shortcut }) => (
        <button
          key={id}
          type="button"
          className={value === id ? 'active' : ''}
          aria-label={label}
          aria-pressed={value === id}
          title={shortcut ? `${label} (${shortcut})` : label}
          disabled={disabled || d}
          onClick={() => onSelect(id)}
        >
          <Icon size={14} />
        </button>
      ))}
    </div>
  )
}

const SIZING: { id: TextSizing; label: string; icon: Icon }[] = [
  { id: 'auto-width', label: 'Auto width', icon: IconArrowAutofitWidth },
  { id: 'auto-height', label: 'Auto height', icon: IconArrowAutofitHeight },
  { id: 'fixed', label: 'Fixed size', icon: IconSquareDashed },
]
const ALIGN: { id: TextAlign; label: string; icon: Icon; shortcut: string }[] = [
  { id: 'left', label: 'Align left', icon: IconAlignLeft, shortcut: shiftHint('L') },
  { id: 'center', label: 'Align center', icon: IconAlignCenter, shortcut: shiftHint('E') },
  { id: 'right', label: 'Align right', icon: IconAlignRight, shortcut: shiftHint('R') },
  { id: 'justify', label: 'Justify', icon: IconAlignJustified, shortcut: shiftHint('J') },
]
const VALIGN: { id: TextVAlign; label: string; icon: Icon }[] = [
  { id: 'top', label: 'Align top', icon: IconLayoutAlignTop },
  { id: 'middle', label: 'Align middle', icon: IconLayoutAlignMiddle },
  { id: 'bottom', label: 'Align bottom', icon: IconLayoutAlignBottom },
]

/** Type controls shown for text layers. */
export function TextSection({ texts, disabled, onChange, onPreview, onGestureStart, onGestureEnd }: Props) {
  const val = <K extends keyof TextData>(k: K) => commonValue(texts, (t) => t[k])
  const isMixed = (v: unknown): v is Mixed => v === MIXED
  /** A numeric field's shared value, or the first layer's when they differ (the field then shows "Multi"). */
  const num0 = (k: 'fontSize' | 'letterSpacing' | 'paragraphSpacing') => {
    const v = val(k)
    return isMixed(v) ? texts[0][k] : v
  }
  const fontFamily = val('fontFamily')
  const fontStyle = val('fontStyle')
  const color = val('color')
  const lineHeight = val('lineHeight')
  const linePx = commonValue(texts, lineHeightPx)
  const lineMixed = lineHeight !== null && (isMixed(lineHeight) || isMixed(linePx))
  const num = (patch: (v: number) => Partial<TextData>) => ({
    onCommit: (v: number) => onChange(patch(v)),
    onLive: (v: number) => onPreview(patch(v)),
    onGestureStart,
    onGestureEnd,
    disabled,
    caption: true,
  })

  return (
    <>
      <FontPicker value={isMixed(fontFamily) ? texts[0].fontFamily : fontFamily} mixed={isMixed(fontFamily)} disabled={disabled} onChange={(fontFamily) => onChange({ fontFamily })} />
      <div className="props-row style-color">
        <select
          className="props-select"
          aria-label="Font style"
          title={`Bold ${hint('B')}, italic ${hint('I')}`}
          value={isMixed(fontStyle) ? '' : fontStyle}
          disabled={disabled}
          onChange={(e) => onChange({ fontStyle: e.target.value as TextData['fontStyle'] })}
        >
          {isMixed(fontStyle) && (
            <option value="" disabled hidden>
              Multi
            </option>
          )}
          {FONT_STYLES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        <ColorField
          value={isMixed(color) ? texts[0].color : color}
          mixed={isMixed(color)}
          disabled={disabled}
          onLive={(color) => onPreview({ color })}
          onCommit={(color) => onChange({ color })}
          onGestureStart={onGestureStart}
          onGestureEnd={onGestureEnd}
        />
      </div>
      <div className="props-row four">
        <NumberField label="Size" value={num0('fontSize')} mixed={isMixed(val('fontSize'))} min={1} {...num((fontSize) => ({ fontSize }))} />
        <NumberField label="Character" value={num0('letterSpacing')} mixed={isMixed(val('letterSpacing'))} decimals={1} {...num((letterSpacing) => ({ letterSpacing }))} />
        <NumberField
          label="Line"
          value={isMixed(linePx) ? lineHeightPx(texts[0]) : linePx}
          mixed={lineMixed}
          min={1}
          auto={lineHeight === null}
          onAuto={() => onChange({ lineHeight: null })}
          {...num((lineHeight) => ({ lineHeight }))}
        />
        <NumberField label="Paragraph" value={num0('paragraphSpacing')} mixed={isMixed(val('paragraphSpacing'))} min={0} {...num((paragraphSpacing) => ({ paragraphSpacing }))} />
      </div>
      <div className="props-label heading">Alignment</div>
      <Segmented value={val('sizing')} options={SIZING} disabled={disabled} onSelect={(sizing) => onChange({ sizing })} />
      <Segmented value={val('align')} options={ALIGN} disabled={disabled} onSelect={(align) => onChange({ align })} />
      <Segmented
        value={val('verticalAlign')}
        options={VALIGN.map((o) => ({ ...o, disabled: !texts.some((t) => t.sizing === 'fixed') }))}
        disabled={disabled}
        onSelect={(verticalAlign) => onChange({ verticalAlign })}
      />
    </>
  )
}

