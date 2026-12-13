import {
  IconAngle,
  IconArrowRight,
  IconBorderAll,
  IconBorderInner,
  IconBorderOuter,
  IconCircle,
  IconClipboard,
  IconCopy,
  IconCopyPlus,
  IconEye,
  IconEyeOff,
  IconGripVertical,
  IconMinusVertical,
  IconPlus,
  IconRadiusBottomRight,
  IconScissors,
  IconSquare,
  IconTrash,
  IconTriangle,
} from '@tabler/icons-react'
import { ContextMenu } from './ContextMenu'
import { EffectMenu } from './EffectMenu'
import type { MenuItem } from './Toolbar'
import { useEffect, useRef, useState, type ComponentType } from 'react'
import {
  BLUR_MODES,
  DITHER_MODES,
  isAdjust,
  EFFECT_LABELS,
  makeEffect,
  moveEffect,
  type AdjustEffect,
  type AdjustType,
  type BlurEffect,
  type BlurMode,
  type DitherMode,
  type BorderCap,
  type BorderEffect,
  type BorderJoin,
  type BorderPosition,
  type Effect,
  type EffectType,
  type ShadowEffect,
  MAX_SKEW,
} from '../lib/effects'
import { DEFAULT_KEY_COLOR, hasTint } from '../lib/chromaKey'
import { FALLBACK_REPLACE_FROM } from '../lib/replaceColor'
import { isSingleEffect, pasteEffects } from '../lib/effectClipboard'
import type { Layer } from '../lib/layers'
import { ColorField } from './ColorPicker'
import { NumberField } from './NumberField'
import { PropertySection } from './PropertySection'

/** Edits one layer's effect list; `layer` is the one being edited, for edits that depend on it. */
export type EffectsEdit = (effects: Effect[], layer?: Layer) => Effect[]

interface Props {
  /** The effects shared by every selected layer, or null when the layers have different effects. */
  effects: Effect[] | null
  /** Applies the edit to each selected layer's own effect list. */
  onChange: (edit: EffectsEdit) => void
  /** Live (non-undoable) update; bracketed by the gesture callbacks (one undo step). */
  onPreview: (edit: EffectsEdit) => void
  onGestureStart: () => void
  onGestureEnd: (changed: boolean) => void
  /** Every selected layer is text: borders outline the letters, so ends/dash/gap don't apply. */
  textOnly?: boolean
  /** Crop can be added: a single image layer without a crop yet. */
  canCrop?: boolean
  /** Crop mode is on. */
  cropping?: boolean
  /** Adds the crop effect and starts crop mode. */
  onAddCrop?: () => void
  /** Skew can be added: a single layer other than a line, without a skew yet. */
  canSkew?: boolean
  /** Skew mode is on. */
  skewing?: boolean
  /** Adds the skew effect and starts skew mode. */
  onAddSkew?: () => void
  /** The skew effect's button: enters skew mode, or leaves it keeping the skew. */
  onSkew?: () => void
  /** Distort can be added: a single layer other than a line, without a distort yet. */
  canDistort?: boolean
  /** Distort mode is on. */
  distorting?: boolean
  /** Adds the distort effect and starts distort mode. */
  onAddDistort?: () => void
  /** The distort effect's button: enters distort mode, or leaves it keeping the corners. */
  onDistort?: () => void
  /** The crop effect's button: enters crop mode, or leaves it keeping the crop. */
  onCrop?: () => void
  /** A border effect is being added, removed or edited. */
  onBorderEdit?: () => void
  /** The colour a new "Replace color" or "Chroma key" effect starts with: the layer's most common one, or null if it has none. */
  dominantColor?: () => string | null
  /** The effects last copied or cut, ready to paste. */
  clipboard?: Effect[] | null
  onCopy?: (effects: Effect[]) => void
  /** Whether any selected layer can carry this kind of effect. */
  accepts?: (type: EffectType) => boolean
}

type Icon = ComponentType<{ size?: number; stroke?: number }>

function Segmented<T extends string>({ value, label, options, onSelect, disabled }: {
  value: T
  label: string
  options: { id: T; label: string; icon: Icon }[]
  onSelect: (v: T) => void
  disabled?: boolean
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(({ id, label, icon: Icon }) => (
        <button key={id} type="button" className={value === id ? 'active' : ''} aria-label={label} aria-pressed={value === id} title={label} disabled={disabled} onClick={() => onSelect(id)}>
          <Icon size={14} />
        </button>
      ))}
    </div>
  )
}

const ADJUST_NAMES: Record<AdjustType, string> = { hue: 'Hue', saturation: 'Saturation', brightness: 'Brightness', contrast: 'Contrast' }
const POSITIONS: { id: BorderPosition; label: string; icon: Icon }[] = [
  { id: 'inside', label: 'Inside', icon: IconBorderInner },
  { id: 'center', label: 'Center', icon: IconBorderAll },
  { id: 'outside', label: 'Outside', icon: IconBorderOuter },
]
const SHADOW_TYPES: { id: 'outer' | 'inner'; label: string; icon: Icon }[] = [
  { id: 'outer', label: 'Outer shadow', icon: IconBorderOuter },
  { id: 'inner', label: 'Inner shadow', icon: IconBorderInner },
]
const CAPS: { id: BorderCap; label: string; icon: Icon }[] = [
  { id: 'butt', label: 'Butt end', icon: IconMinusVertical },
  { id: 'round', label: 'Round end', icon: IconCircle },
  { id: 'square', label: 'Square end', icon: IconSquare },
]
const JOINS: { id: BorderJoin; label: string; icon: Icon }[] = [
  { id: 'miter', label: 'Miter join', icon: IconAngle },
  { id: 'round', label: 'Round join', icon: IconRadiusBottomRight },
  { id: 'bevel', label: 'Bevel join', icon: IconTriangle },
]

export function EffectsSection({ effects, onChange, onPreview, onGestureStart, onGestureEnd, onBorderEdit, textOnly, canCrop = false, cropping = false, onAddCrop, onCrop, canSkew = false, skewing = false, onAddSkew, onSkew, canDistort = false, distorting = false, onAddDistort, onDistort, dominantColor, clipboard = null, onCopy, accepts = () => true }: Props) {
  const hasCrop = !!effects?.some((e) => e.type === 'crop')
  const hasSkew = !!effects?.some((e) => e.type === 'skew')
  const cropAllowed = canCrop && !hasCrop
  const skewAllowed = canSkew && !hasSkew
  const hasDistort = !!effects?.some((e) => e.type === 'distort')
  const distortAllowed = canDistort && !hasDistort
  const distortHint = hasDistort ? 'The layer is already distorted' : 'Distort only works on a single layer that is not a line'
  const skewHint = hasSkew ? 'The layer is already skewed' : 'Skew only works on a single layer that is not a line'
  const cropHint = hasCrop ? 'The layer is already cropped' : 'Crop only works on a single image layer'
  const [menu, setMenu] = useState(false)
  const addRef = useRef<HTMLDivElement>(null)
  // The right-click menu: for the effect at `index`, or for the whole list (header) when it is null.
  const [context, setContext] = useState<{ x: number; y: number; index: number | null } | null>(null)
  const [reveal, setReveal] = useState(0)
  const [drag, setDrag] = useState<{ from: number; over: number | null } | null>(null)
  const gesture = useRef<{ changed: boolean } | null>(null)

  useEffect(() => {
    if (!menu) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !addRef.current?.contains(e.target as Node)) setMenu(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [menu])

  // Live previews are coalesced to one per animation frame (the latest wins); anything else flushes them first.
  const pending = useRef<{ edit: EffectsEdit; frame: number } | null>(null)
  const flush = () => {
    const p = pending.current
    if (!p) return
    cancelAnimationFrame(p.frame)
    pending.current = null
    onPreview(p.edit)
  }
  const schedulePreview = (edit: EffectsEdit) => {
    if (pending.current) pending.current.edit = edit
    else {
      const p = { edit, frame: 0 }
      pending.current = p
      p.frame = requestAnimationFrame(() => {
        if (pending.current === p) flush()
      })
    }
  }
  useEffect(() => () => cancelAnimationFrame(pending.current?.frame ?? 0), [])
  const endGesture = () => {
    flush()
    if (gesture.current) onGestureEnd(gesture.current.changed)
    gesture.current = null
  }
  const endNumberGesture = (changed: boolean) => {
    flush()
    onGestureEnd(changed)
  }
  const set = (i: number, patch: Partial<Effect>): EffectsEdit => (list) =>
    list.map((e, j) => (j === i ? ({ ...e, ...patch } as Effect) : e))
  const touchBorder = (i: number) => {
    if (effects?.[i]?.type === 'border') onBorderEdit?.()
  }
  const change = (i: number, patch: Partial<Effect>) => {
    touchBorder(i)
    flush()
    onChange(set(i, patch))
  }
  const preview = (i: number, patch: Partial<Effect>) => {
    touchBorder(i)
    schedulePreview(set(i, patch))
  }
  const numField = (i: number, key: 'width' | 'dash' | 'gap' | 'x' | 'y' | 'blur' | 'spread', label: string, value: number, min: number | null = 0, disabled = false) => (
    <NumberField
      label={label}
      caption
      disabled={disabled}
      value={value}
      min={min ?? undefined}
      onCommit={(v) => change(i, { [key]: v })}
      onLive={(v) => preview(i, { [key]: v })}
      onGestureStart={onGestureStart}
      onGestureEnd={endNumberGesture}
    />
  )

  /** A slider with a number box beside it; dragging is one undo step. */
  const sliderRow = (i: number, value: number, min: number, max: number, label: string, unit: string, key = 'amount') => (
    <div className="fx-row blur">
      <div className={min < 0 ? 'fx-slider centered' : 'fx-slider'}>
      <input
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        aria-label={label}
        onPointerDown={() => {
          gesture.current = { changed: false }
          onGestureStart()
        }}
        onPointerUp={endGesture}
        onPointerCancel={endGesture}
        onChange={(ev) => {
          let amount = Number(ev.target.value)
          // Bipolar sliders snap to their middle (0) when dragged close to it.
          if (min < 0 && Math.abs(amount) <= 2) amount = 0
          if (gesture.current) {
            gesture.current.changed = true
            preview(i, { [key]: amount })
          } else change(i, { [key]: amount })
        }}
      />
      </div>
      <NumberField
        label={unit}
        value={value}
        min={min}
        max={max}
        onCommit={(amount) => change(i, { [key]: amount })}
        onLive={(amount) => preview(i, { [key]: amount })}
        onGestureStart={onGestureStart}
        onGestureEnd={endNumberGesture}
      />
    </div>
  )

  const filter = (e: Exclude<Effect, BlurEffect | BorderEffect | ShadowEffect | AdjustEffect>, i: number) => {
    switch (e.type) {
      case 'crop':
        return (
          <button
            type="button"
            className={cropping ? 'btn-white active' : 'btn-white'}
            aria-pressed={cropping}
            title="Edit the crop area (Esc cancels)"
            onClick={onCrop}
          >
            Crop
          </button>
        )
      case 'pixelate':
        return sliderRow(i, e.amount, 1, 64, 'Pixel size', 'px')
      case 'posterize':
        return sliderRow(i, e.amount, 2, 32, 'Posterize levels', '')
      case 'dither':
        return (
          <>
            <select className="props-select" aria-label="Dither type" value={e.mode} onChange={(ev) => change(i, { mode: ev.target.value as DitherMode })}>
              {DITHER_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
            {sliderRow(i, e.amount, 2, 16, 'Dither levels', '')}
          </>
        )
      case 'grayscale':
        return sliderRow(i, e.amount, 0, 100, 'Grayscale amount', '%')
      case 'noise':
        return (
          <>
            {sliderRow(i, e.amount, 0, 100, 'Noise amount', '%')}
            <label className="props-check">
              <input type="checkbox" checked={e.mono} onChange={(ev) => change(i, { mono: ev.target.checked })} />
              Monochrome
            </label>
          </>
        )
      case 'sharpen':
        return sliderRow(i, e.amount, 0, 100, 'Sharpen amount', '%')
      case 'skew':
        return (
          <>
            <button
              type="button"
              className={skewing ? 'btn-white active' : 'btn-white'}
              aria-pressed={skewing}
              title="Skew on the canvas (Esc cancels, Enter keeps)"
              onClick={onSkew}
            >
              Skew
            </button>
            {/* The sliders would fight with the canvas handles while skew mode is on. */}
            {!skewing && sliderRow(i, e.x, -MAX_SKEW, MAX_SKEW, 'Skew horizontal', '°', 'x')}
            {!skewing && sliderRow(i, e.y, -MAX_SKEW, MAX_SKEW, 'Skew vertical', '°', 'y')}
          </>
        )
      case 'distort':
        return (
          <button
            type="button"
            className={distorting ? 'btn-white active' : 'btn-white'}
            aria-pressed={distorting}
            title="Drag the corners on the canvas (Esc cancels, Enter keeps)"
            onClick={onDistort}
          >
            Distort
          </button>
        )
      case 'invert':
        return null
      case 'replaceColor': {
        const swatch = (key: 'from' | 'to', label: string, caption: string) => (
          <div className="fx-color">
            <ColorField
              label={label}
              value={e[key]}
              opaqueOnPick={key === 'to'}
              onLive={(color) => preview(i, { [key]: color })}
              onCommit={(color) => change(i, { [key]: color })}
              onGestureStart={onGestureStart}
              onGestureEnd={endNumberGesture}
            />
            <span className="num-caption">{caption}</span>
          </div>
        )
        return (
          <>
            <div className="fx-row replace captions">
              {swatch('from', 'Color to replace', 'From')}
              <span className="fx-arrow"><IconArrowRight size={14} aria-hidden /></span>
              {swatch('to', 'Replacement color', 'To')}
            </div>
            <div>
              {sliderRow(i, e.amount, 0, 100, 'Range', '%')}
              <span className="num-caption">Range</span>
            </div>
          </>
        )
      }
      case 'chromaKey':
        return (
          <>
            <div className="fx-color">
              <ColorField
                label="Key color"
                value={e.color}
                onLive={(color) => preview(i, { color })}
                onCommit={(color) => change(i, { color })}
                onGestureStart={onGestureStart}
                onGestureEnd={endNumberGesture}
              />
              <span className="num-caption">Color</span>
            </div>
            {!hasTint(e.color) && <p className="props-note">Pick a colorful backdrop color. Black, gray and white can't be keyed; use Replace color for those.</p>}
            <div>
              {sliderRow(i, e.amount, 0, 100, 'Range', '%')}
              <span className="num-caption">Range</span>
            </div>
            <div>
              {sliderRow(i, e.softness, 0, 100, 'Softness', '%', 'softness')}
              <span className="num-caption">Softness</span>
            </div>
            <label className="props-check">
              <input type="checkbox" checked={e.spill} onChange={(ev) => change(i, { spill: ev.target.checked })} />
              Remove spill
            </label>
          </>
        )
    }
  }

  const adjust = (e: AdjustEffect, i: number) => (
    <>
      {sliderRow(i, e.amount, -100, 100, ADJUST_NAMES[e.type], '')}
    </>
  )

  const blur = (e: BlurEffect, i: number) => (
    <>
      <select className="props-select" aria-label="Blur type" value={e.mode} onChange={(ev) => change(i, { mode: ev.target.value as BlurMode })}>
        {BLUR_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
      </select>
      {sliderRow(i, e.amount, 0, 100, 'Blur intensity', '%')}
    </>
  )

  const border = (e: BorderEffect, i: number) => (
    <>
      <div className="fx-row border-top captions">
        <div className="fx-color">
          <ColorField
            label="Border color"
            value={e.color}
            onLive={(color) => preview(i, { color })}
            onCommit={(color) => change(i, { color })}
            onGestureStart={onGestureStart}
            onGestureEnd={endNumberGesture}
          />
          <span className="num-caption">Color</span>
        </div>
        <Segmented value={e.position} label="Border position" options={POSITIONS} onSelect={(position) => change(i, { position })} />
        {numField(i, 'width', 'Width', e.width)}
      </div>
      <div className="fx-row two">
        <Segmented value={e.cap} label="Border ends" options={CAPS} disabled={textOnly} onSelect={(cap) => change(i, { cap })} />
        <Segmented value={e.join} label="Border joins" options={JOINS} onSelect={(join) => change(i, { join })} />
      </div>
      <div className="fx-row captions" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        {/* Arrowheads only apply to open paths; a layer's border is a closed rectangle. */}
        {(['Start', 'End'] as const).map((l) => (
          <NumberField key={l} label={l} caption disabled value={0} onCommit={() => {}} onLive={() => {}} onGestureStart={onGestureStart} onGestureEnd={endNumberGesture} />
        ))}
        {numField(i, 'dash', 'Dash', e.dash, 0, textOnly)}
        {numField(i, 'gap', 'Gap', e.gap, 0, textOnly)}
      </div>
    </>
  )

  const shadow = (e: ShadowEffect, i: number) => (
    <>
      <div className="fx-row captions" style={{ gridTemplateColumns: '1.3fr repeat(4, 1fr)' }}>
        <div className="fx-color">
          <ColorField
            label="Shadow color"
            value={e.color}
            onLive={(color) => preview(i, { color })}
            onCommit={(color) => change(i, { color })}
            onGestureStart={onGestureStart}
            onGestureEnd={endNumberGesture}
          />
          <span className="num-caption">Color</span>
        </div>
        {numField(i, 'x', 'X', e.x, null)}
        {numField(i, 'y', 'Y', e.y, null)}
        {numField(i, 'blur', 'Blur', e.blur)}
        {numField(i, 'spread', 'Spread', e.spread)}
      </div>
      <Segmented
        value={e.inner ? 'inner' : 'outer'}
        label="Shadow type"
        options={SHADOW_TYPES}
        onSelect={(t) => change(i, { inner: t === 'inner' })}
      />
    </>
  )

  const add = (type: EffectType) => {
    setMenu(false)
    if (type === 'crop') {
      onAddCrop?.()
      return
    }
    if (type === 'skew') {
      onAddSkew?.()
      return
    }
    if (type === 'distort') {
      onAddDistort?.()
      return
    }
    if (type === 'border') onBorderEdit?.()
    // Read the colour before the edit: the edit runs once per selected layer and they should all get the same one.
    const dominant = type === 'replaceColor' || type === 'chromaKey' ? (dominantColor?.() ?? null) : null
    onChange((list) => {
      const effect = makeEffect(type)
      if (effect.type === 'replaceColor') return [...list, { ...effect, from: dominant ?? FALLBACK_REPLACE_FROM }]
      // A backdrop has to be tinted to be keyed, so a white or gray "most common color" is passed over.
      if (effect.type === 'chromaKey') return [...list, { ...effect, color: dominant && hasTint(dominant) ? dominant : DEFAULT_KEY_COLOR }]
      return [...list, effect]
    })
  }

  const openContext = (ev: React.MouseEvent, index: number | null) => {
    // Controls with their own menu (the colour swatches) have already handled it.
    if (ev.defaultPrevented) return
    ev.preventDefault()
    setMenu(false)
    setContext({ x: ev.clientX, y: ev.clientY, index })
  }

  const paste = (after?: number) => {
    if (!clipboard) return
    if (clipboard.some((e) => e.type === 'border')) onBorderEdit?.()
    setReveal((n) => n + 1)
    onChange((list, layer) => pasteEffects(list, clipboard, layer, after))
  }
  const canPaste = !!clipboard?.some((e) => accepts(e.type))

  const remove = (i: number) => {
    touchBorder(i)
    onChange((list) => list.filter((_, j) => j !== i))
  }

  const effectItems = (i: number, e: Effect): MenuItem[] => [
    {
      label: 'Cut',
      icon: <IconScissors size={14} />,
      onSelect: () => {
        onCopy?.([e])
        remove(i)
      },
    },
    { label: 'Copy', icon: <IconCopy size={14} />, onSelect: () => onCopy?.([e]) },
    { label: 'Paste', icon: <IconClipboard size={14} />, disabled: !canPaste, onSelect: () => paste(i) },
    {
      label: 'Duplicate',
      icon: <IconCopyPlus size={14} />,
      separator: true,
      disabled: isSingleEffect(e.type),
      onSelect: () => {
        touchBorder(i)
        onChange((list) => pasteEffects(list, list.slice(i, i + 1), undefined, i))
      },
    },
    { label: e.hidden ? 'Show' : 'Hide', icon: e.hidden ? <IconEye size={14} /> : <IconEyeOff size={14} />, onSelect: () => change(i, { hidden: !e.hidden }) },
    { label: 'Delete', icon: <IconTrash size={14} />, separator: true, onSelect: () => remove(i) },
  ]

  // With differing effects (`effects` is null) there is no one list to copy, but the rest still applies to each layer.
  const listItems = (): MenuItem[] => {
    const none = effects?.length === 0
    const allHidden = !!effects?.length && effects.every((e) => e.hidden)
    const removeAll = () => {
      if (effects?.some((e) => e.type === 'border')) onBorderEdit?.()
      onChange(() => [])
    }
    return [
      {
        label: 'Cut all effects',
        icon: <IconScissors size={14} />,
        disabled: !effects?.length,
        onSelect: () => {
          onCopy?.(effects!)
          removeAll()
        },
      },
      { label: 'Copy all effects', icon: <IconCopy size={14} />, disabled: !effects?.length, onSelect: () => onCopy?.(effects!) },
      { label: 'Paste effects', icon: <IconClipboard size={14} />, disabled: !canPaste, onSelect: () => paste() },
      {
        label: allHidden ? 'Show all effects' : 'Hide all effects',
        icon: allHidden ? <IconEye size={14} /> : <IconEyeOff size={14} />,
        separator: true,
        disabled: none,
        onSelect: () => onChange((list) => list.map((e) => ({ ...e, hidden: !allHidden }))),
      },
      { label: 'Delete all effects', icon: <IconTrash size={14} />, separator: true, disabled: none, onSelect: removeAll },
    ]
  }

  const contextEffect = context && context.index !== null ? effects?.[context.index] : undefined

  return (
    <>
    <PropertySection
      id="effects"
      title="Effects"
      revealKey={reveal}
      onHeaderContextMenu={(ev) => openContext(ev, null)}
      action={
        <div className="fx-add" ref={addRef}>
          <button type="button" className="icon-btn" aria-label="Add effect" aria-haspopup="menu" aria-expanded={menu} title="Add effect" onClick={() => setMenu(!menu)}>
            <IconPlus size={14} />
          </button>
          {menu && (
            <EffectMenu onPick={add} disabled={{ ...(cropAllowed ? {} : { crop: cropHint }), ...(skewAllowed ? {} : { skew: skewHint }), ...(distortAllowed ? {} : { distort: distortHint }) }} />
          )}
        </div>
      }
    >
      {effects === null ? (
        <p className="props-note">The selected layers have different effects. Adding one applies it to all of them.</p>
      ) : (
        <div className="fx-list">
          {effects.map((e, i) => (
            <div
              key={e.id}
              className={`fx-item${e.hidden ? ' hidden' : ''}${drag?.from === i ? ' dragging' : ''}${drag && drag.over === i && drag.from !== i ? ' over' : ''}`}
              aria-label={EFFECT_LABELS[e.type]}
              role="group"
              onContextMenu={(ev) => openContext(ev, i)}
              onDragOver={(ev) => {
                if (!drag) return
                ev.preventDefault()
                if (drag.over !== i) setDrag({ ...drag, over: i })
              }}
              onDrop={(ev) => {
                ev.preventDefault()
                if (drag) onChange((list) => moveEffect(list, drag.from, i))
                setDrag(null)
              }}
            >
              <div className="fx-head">
                <span
                  className="fx-grip"
                  draggable
                  role="button"
                  aria-label={`Reorder ${EFFECT_LABELS[e.type]}`}
                  onDragStart={(ev) => {
                    ev.dataTransfer?.setData('text/plain', String(i))
                    const row = ev.currentTarget.closest('.fx-item')
                    if (row && ev.dataTransfer?.setDragImage) ev.dataTransfer.setDragImage(row, 8, 8)
                    setDrag({ from: i, over: null })
                  }}
                  onDragEnd={() => setDrag(null)}
                >
                  <IconGripVertical size={14} />
                </span>
                <span className="grow">{EFFECT_LABELS[e.type]}</span>
                <button
                  type="button"
                  className={e.hidden ? 'fx-eye off' : 'fx-eye'}
                  aria-label={`${e.hidden ? 'Show' : 'Hide'} ${EFFECT_LABELS[e.type]}`}
                  aria-pressed={!!e.hidden}
                  title={e.hidden ? 'Show effect' : 'Hide effect'}
                  onClick={() => change(i, { hidden: !e.hidden })}
                >
                  {e.hidden ? <IconEyeOff size={14} /> : <IconEye size={14} />}
                </button>
                <button type="button" className="fx-remove" aria-label={`Remove ${EFFECT_LABELS[e.type]}`} title="Remove effect" onClick={() => remove(i)}>
                  <IconTrash size={14} />
                </button>
              </div>
              {e.type === 'blur' ? blur(e, i) : e.type === 'border' ? border(e, i) : e.type === 'shadow' ? shadow(e, i) : isAdjust(e) ? adjust(e, i) : filter(e, i)}
            </div>
          ))}
        </div>
      )}
    </PropertySection>
    {context && (context.index === null || contextEffect) && (
      <ContextMenu
        x={context.x}
        y={context.y}
        items={context.index === null ? listItems() : effectItems(context.index, contextEffect!)}
        onClose={() => setContext(null)}
      />
    )}
    </>
  )
}
