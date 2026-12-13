import { IconFlipHorizontal, IconFlipVertical, IconLock, IconLockOpen } from '@tabler/icons-react'
import { cropBox, dominantLayerColor, fromCropBox, isLine, type Layer, type LayerPatch } from '../lib/layers'
import { MIXED, commonValue, type Mixed } from '../lib/selection'
import { EffectsSection, type EffectsEdit } from './EffectsSection'
import { acceptsEffect } from '../lib/effectClipboard'
import type { Effect } from '../lib/effects'
import { ImageSection } from './ImageSection'
import { NumberField } from './NumberField'
import { PropertySection } from './PropertySection'
import { ShapeSection } from './ShapeSection'
import { SliderField } from './SliderField'
import { TextSection } from './TextSection'
import { lineAngle, lineAnglePatch, type ShapeData } from '../lib/shapes'
import { withTextProps, type TextData } from '../lib/textLayer'
import { IMAGE_ACCEPT, UV_ACCEPT } from '../lib/uvLoader'

/** The layer fields that change when text settings do. */
const textPatch = (layer: Layer, patch: Partial<TextData>): Partial<Layer> => {
  const { text, canvas, w, h } = withTextProps(layer, patch)
  return { text, canvas, w, h }
}

interface Props {
  /** The selected layers. Fields they disagree on show "Multi"; edits apply to all of them. */
  layers: Layer[]
  /** Keep proportions (shared with the canvas resize handles). */
  linked: boolean
  onLinkedChange: (v: boolean) => void
  onChange: (patch: LayerPatch) => void
  /** Live (non-undoable) update used while a slider is being dragged; `onGestureEnd(true)` then records one undo step. */
  onPreview: (patch: LayerPatch) => void
  onGestureStart: () => void
  onGestureEnd: (changed: boolean) => void
  /** A border effect is being edited. */
  onBorderEdit?: () => void
  /** The shape fill colour picker opened/closed. */
  onFillPickerOpen?: (open: boolean) => void
  /** Crop mode is on for the selected image. */
  cropping?: boolean
  /** The crop effect's button: enters crop mode, or leaves it keeping the crop. */
  onCrop?: () => void
  /** Adding the crop effect: also starts crop mode. */
  onAddCrop?: () => void
  /** The skew effect's button: enters skew mode, or leaves it keeping the skew. */
  onSkew?: () => void
  /** Skew mode is on for the selected layer. */
  skewing?: boolean
  /** Adding the skew effect: also starts skew mode. */
  onAddSkew?: () => void
  /** The distort effect's button: enters distort mode, or leaves it keeping the corners. */
  onDistort?: () => void
  /** Distort mode is on for the selected layer. */
  distorting?: boolean
  /** Adding the distort effect: also starts distort mode. */
  onAddDistort?: () => void
  /** A new file was chosen (or dropped) for the selected image or UV layer's picture. */
  onReplaceImage?: (id: number, file: File) => void
  /** Effects last copied or cut from any layer. */
  effectClipboard?: Effect[] | null
  onCopyEffects?: (effects: Effect[]) => void
}

export function PropertiesPanel({ layers, linked, onLinkedChange, onChange, onPreview, onGestureStart, onGestureEnd, onBorderEdit, onFillPickerOpen, cropping = false, onCrop, onAddCrop, onSkew, skewing = false, onAddSkew, onDistort, distorting = false, onAddDistort, onReplaceImage, effectClipboard, onCopyEffects }: Props) {
  const layer = layers[0]
  // Text settings only touch the text layers in the selection.
  const textPatchFor = (patch: Partial<TextData>): LayerPatch => (l) => (l.text ? textPatch(l, patch) : null)
  const texts = layers.filter((l) => l.kind === 'text' && l.text)
  // Shape settings only touch the shape layers in the selection (patchLayer redraws their bitmaps).
  const shapePatchFor = (patch: Partial<ShapeData>): LayerPatch => (l) => (l.shape ? { shape: { ...l.shape, ...patch } } : null)
  const shapes = layers.filter((l) => l.kind === 'shape' && l.shape)

  // A cropped layer shows (and is edited as) its kept area: the picture scales and moves with it.
  const boxPatch = (plain: (l: Layer) => Partial<Layer>, visible: (v: Layer) => Partial<Layer>) => (l: Layer): Partial<Layer> =>
    cropBox(l) !== l ? fromCropBox(l, { ...cropBox(l), ...visible(cropBox(l)) }) : plain(l)
  // With proportions linked, each layer keeps its own aspect ratio.
  const patchW = (w: number): LayerPatch =>
    boxPatch(
      linked ? (l) => ({ w, h: Math.max(1, Math.round((w * l.h) / l.w)) }) : () => ({ w }),
      linked ? (v) => ({ w, h: Math.max(1, Math.round((w * v.h) / v.w)) }) : () => ({ w }),
    )
  const patchH = (h: number): LayerPatch =>
    boxPatch(
      linked ? (l) => ({ h, w: Math.max(1, Math.round((h * l.w) / l.h)) }) : () => ({ h }),
      linked ? (v) => ({ h, w: Math.max(1, Math.round((h * v.w) / v.h)) }) : () => ({ h }),
    )
  const patchX = (x: number): LayerPatch => boxPatch(() => ({ x }), () => ({ x }))
  const patchY = (y: number): LayerPatch => boxPatch(() => ({ y }), () => ({ y }))
  // Props shared by every number field: commit once, or preview live while a chevron is held.
  const field = (patch: (v: number) => LayerPatch, mixed: boolean) => ({
    onCommit: (v: number) => onChange(patch(v)),
    onLive: (v: number) => onPreview(patch(v)),
    onGestureStart,
    onGestureEnd,
    mixed,
  })
  // A shared value (shown normally) or the first layer's, flagged as mixed so the field reads "Multi".
  const shared = <V,>(get: (l: Layer) => V) => {
    const v = commonValue(layers, get)
    return { value: (v === MIXED ? get(layer) : v) as V, mixed: v === MIXED }
  }
  const num = (get: (l: Layer) => number) => {
    const { value, mixed } = shared(get)
    return { value, mixed }
  }
  // A line's "rotation" is the direction it points in, not the turn of its (invisible) box.
  const angle = num((l) => (isLine(l) ? lineAngle(l) : l.rotation))
  const patchAngle = (deg: number): LayerPatch => (l) => (isLine(l) ? lineAnglePatch(l, deg) : boxPatch(() => ({ rotation: deg }), () => ({ rotation: deg }))(l))
  const flip = (key: 'flipX' | 'flipY') => {
    const v: boolean | Mixed = commonValue(layers, (l) => l[key])
    return { active: v === true, toggle: () => onChange({ [key]: v !== true }) }
  }
  const flipX = flip('flipX')
  const flipY = flip('flipY')
  // Effects are edited as a list; with several layers they must match (ignoring ids) to be shown.
  const effectKey = (l: Layer) => JSON.stringify((l.effects ?? []).map(({ id: _id, ...rest }) => rest))
  const sharedEffects = commonValue(layers, effectKey) === MIXED ? null : (layer.effects ?? [])
  const effectsPatch = (edit: EffectsEdit): LayerPatch => (l) => ({ effects: edit(l.effects ?? [], l) })
  const opacity = shared((l) => Math.round(l.opacity * 100))

  return (
    <aside className="props" aria-label="Layer properties">
      <div className="props-title" title={layers.length === 1 ? layer.name : undefined}>
        {layers.length === 1 ? layer.name : `${layers.length} layers`}
      </div>
      <div className="props-body">
        <div className="props-row three">
          <NumberField label="X" value={num((l) => cropBox(l).x).value} {...field(patchX, num((l) => cropBox(l).x).mixed)} />
          <NumberField label="Y" value={num((l) => cropBox(l).y).value} {...field(patchY, num((l) => cropBox(l).y).mixed)} />
          <NumberField label="°" value={angle.value} decimals={2} {...field(patchAngle, angle.mixed)} />
        </div>
        <div className="props-row size">
          <NumberField label="W" value={num((l) => cropBox(l).w).value} min={1} {...field(patchW, num((l) => cropBox(l).w).mixed)} />
          <button
            className={linked ? 'icon-btn active' : 'icon-btn'}
            aria-label="Keep proportions"
            aria-pressed={linked}
            title="Keep proportions"
            onClick={() => onLinkedChange(!linked)}
          >
            {linked ? <IconLock size={15} /> : <IconLockOpen size={15} />}
          </button>
          <NumberField label="H" value={num((l) => cropBox(l).h).value} min={1} {...field(patchH, num((l) => cropBox(l).h).mixed)} />
          <div className="flips">
          <button
            className={flipX.active ? 'icon-btn active' : 'icon-btn'}
            aria-pressed={flipX.active}
            title="Mirror horizontally"
            onClick={flipX.toggle}
          >
            <IconFlipHorizontal size={15} />
          </button>
          <button
            className={flipY.active ? 'icon-btn active' : 'icon-btn'}
            aria-pressed={flipY.active}
            title="Mirror vertically"
            onClick={flipY.toggle}
          >
            <IconFlipVertical size={15} />
          </button>
        </div>
        </div>
        <SliderField
          label="Opacity"
          unit="%"
          value={opacity.value}
          mixed={opacity.mixed}
          min={0}
          max={100}
          onChange={(v) => onChange({ opacity: v / 100 })}
          onPreview={(v) => onPreview({ opacity: v / 100 })}
          onGestureStart={onGestureStart}
          onGestureEnd={onGestureEnd}
        />
        {shapes.length > 0 && (
          <PropertySection id="shape" title="Shape">
            <ShapeSection
              shapes={shapes.map((l) => l.shape!)}
              onChange={(patch) => onChange(shapePatchFor(patch))}
              onPreview={(patch) => onPreview(shapePatchFor(patch))}
              onGestureStart={onGestureStart}
              onGestureEnd={onGestureEnd}
              onFillPickerOpen={onFillPickerOpen}
            />
          </PropertySection>
        )}
        {texts.length > 0 && (
          <PropertySection id="text" title="Text">
            <TextSection
              texts={texts.map((l) => l.text!)}
              disabled={false}
              onChange={(patch: Partial<TextData>) => onChange(textPatchFor(patch))}
              onPreview={(patch: Partial<TextData>) => onPreview(textPatchFor(patch))}
              onGestureStart={onGestureStart}
              onGestureEnd={onGestureEnd}
            />
          </PropertySection>
        )}
        {layers.length === 1 && (layer.kind === 'image' || layer.kind === 'uv') && (
          <PropertySection id="image" title="Image">
            <ImageSection
              key={layer.id}
              accept={layer.kind === 'uv' ? UV_ACCEPT : IMAGE_ACCEPT}
              onReplace={(file) => onReplaceImage?.(layer.id, file)}
            />
          </PropertySection>
        )}
        <EffectsSection
          effects={sharedEffects}
          clipboard={effectClipboard}
          onCopy={onCopyEffects}
          accepts={(type) => layers.some((l) => acceptsEffect(l, type))}
          dominantColor={() => dominantLayerColor(layers)}
          onChange={(edit) => onChange(effectsPatch(edit))}
          onPreview={(edit) => onPreview(effectsPatch(edit))}
          onGestureStart={onGestureStart}
          onGestureEnd={onGestureEnd}
          onBorderEdit={onBorderEdit}
          canCrop={layers.length === 1 && layer.kind === 'image'}
          cropping={cropping}
          onCrop={onCrop}
          onAddCrop={onAddCrop}
          canSkew={layers.length === 1 && !isLine(layer)}
          skewing={skewing}
          onSkew={onSkew}
          onAddSkew={onAddSkew}
          canDistort={layers.length === 1 && !isLine(layer)}
          distorting={distorting}
          onDistort={onDistort}
          onAddDistort={onAddDistort}
          textOnly={layers.every((l) => l.kind === 'text' || l.kind === 'shape')}
        />
      </div>
    </aside>
  )
}
