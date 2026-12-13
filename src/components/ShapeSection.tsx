import { IconBorderCorners, IconSquareRounded } from '@tabler/icons-react'
import { MIXED, commonValue, type Mixed } from '../lib/selection'
import { LINE_CAPS, MAX_POINTS, MAX_SIDES, MIN_POINTS, MIN_SIDES, hasCorners, type CornerRadii, type ShapeData } from '../lib/shapes'
import { ArrowSelect } from './ArrowSelect'
import { ColorField } from './ColorPicker'
import { MaskIcon } from './MaskIcon'
import { NumberField } from './NumberField'
import { SliderField } from './SliderField'

interface Props {
  /** One entry per selected shape layer; fields they disagree on show as "Multi". */
  shapes: ShapeData[]
  onChange: (patch: Partial<ShapeData>) => void
  /** Live update while a slider is dragged or a chevron held; bracketed by the gesture callbacks (one undo step). */
  onPreview: (patch: Partial<ShapeData>) => void
  onGestureStart: () => void
  onGestureEnd: (changed: boolean) => void
  /** The fill colour picker opened/closed (the gradient handles only show on the canvas while it is open). */
  onFillPickerOpen?: (open: boolean) => void
}

/** Fill and shape-specific controls for shape layers. */
export function ShapeSection({ shapes, onChange, onPreview, onGestureStart, onGestureEnd, onFillPickerOpen }: Props) {
  const val = <K extends keyof ShapeData>(k: K) => commonValue(shapes, (s) => s[k])
  const isMixed = (v: unknown): v is Mixed => v === MIXED
  const fill = val('fill')
  const noLines = shapes.every((s) => s.kind !== 'line')
  const onlyLines = shapes.every((s) => s.kind === 'line')
  /** Props for a numeric control: the shared value (or the first shape's, flagged mixed). */
  const num = <K extends 'corners' | 'points' | 'distance' | 'sides' | 'thickness' | 'dash' | 'gap'>(k: K) => {
    const v = val(k)
    return {
      value: (isMixed(v) ? shapes[0][k] : v) as number,
      mixed: isMixed(v),
      onChange: (n: number) => onChange({ [k]: n }),
      onPreview: (n: number) => onPreview({ [k]: n }),
      onGestureStart,
      onGestureEnd,
    }
  }
  const thickness = num('thickness')
  const dash = num('dash')
  const gap = num('gap')
  // Rectangles alone can round their corners one by one.
  const allRects = shapes.every((s) => s.kind === 'rectangle')
  const independent = allRects && shapes.every((s) => s.radii)
  const uniform = (n: number): CornerRadii => [n, n, n, n]
  const radii: CornerRadii = shapes[0].radii ?? uniform(shapes[0].corners)
  const setRadius = (i: number, v: number, live: boolean) => {
    const next = radii.map((r, j) => (j === i ? v : r)) as CornerRadii
    ;(live ? onPreview : onChange)({ radii: next })
  }
  const cornerMode = (
    <div className="segmented corner-mode">
      <button className={independent ? undefined : 'active'} aria-pressed={!independent} title="Same radius for all corners" aria-label="Uniform corners"
        onClick={() => independent && onChange({ radii: null, corners: radii[0] })}>
        <IconSquareRounded size={15} />
      </button>
      <button className={independent ? 'active' : undefined} aria-pressed={independent} title="Independent corners" aria-label="Independent corners"
        onClick={() => !independent && onChange({ radii: uniform(shapes[0].corners) })}>
        <IconBorderCorners size={15} />
      </button>
    </div>
  )
  const lines = shapes.some((s) => s.kind === 'line')
  const cap = val('cap')
  const startArrow = val('startArrow')
  const endArrow = val('endArrow')

  return (
    <>
      <div className="props-row color-row">
        <div className="props-label">{onlyLines ? 'Color' : 'Fill'}</div>
        <ColorField
          label={onlyLines ? 'Line color' : 'Fill color'}
          value={isMixed(fill) ? shapes[0].fill : fill}
          mixed={isMixed(fill)}
          onLive={(fill) => onPreview({ fill })}
          onCommit={(fill) => onChange({ fill })}
          onGestureStart={onGestureStart}
          onGestureEnd={onGestureEnd}
          onOpenChange={onFillPickerOpen}
          gradient={noLines ? shapes[0].gradient : undefined}
          onGradient={noLines ? (gradient, live) => (live ? onPreview : onChange)({ gradient }) : undefined}
        />
        {shapes.some((s) => s.kind === 'line') && (
          <NumberField label="px" title="Thickness" value={thickness.value} mixed={thickness.mixed} min={1}
            onCommit={thickness.onChange} onLive={thickness.onPreview} onGestureStart={onGestureStart} onGestureEnd={onGestureEnd} />
        )}
      </div>
      {allRects ? (
        <>
          {independent ? (
            <div className="corners-block">
              <div className="corners-main">
                <SliderField
                  label="Corners"
                  min={0}
                  max={100}
                  hideInput
                  value={radii[0]}
                  onChange={(v) => onChange({ radii: uniform(v), corners: v })}
                  onPreview={(v) => onPreview({ radii: uniform(v), corners: v })}
                  onGestureStart={onGestureStart}
                  onGestureEnd={onGestureEnd}
                />
              </div>
              <div className="corner-grid">
                {([['Top left', 0], ['Top right', 1], ['Bottom left', 3], ['Bottom right', 2]] as const).map(([name, i]) => (
                  <NumberField key={name} label="" title={`${name} corner`} value={radii[i]} min={0}
                    onCommit={(v) => setRadius(i, v, false)} onLive={(v) => setRadius(i, v, true)} onGestureStart={onGestureStart} onGestureEnd={onGestureEnd} />
                ))}
              </div>
              {cornerMode}
            </div>
          ) : (
            <>
              <SliderField label="Corners" unit="px" min={0} max={100} {...num('corners')} />
              {cornerMode}
            </>
          )}
        </>
      ) : (
        shapes.some((s) => hasCorners(s.kind)) && <SliderField label="Corners" unit="px" min={0} max={100} {...num('corners')} />
      )}
      {lines && (
        <div className="line-ends-block">
          <div className="line-cell wide">
            <div className="segmented" role="group" aria-label="Line ends">
              {LINE_CAPS.map((c) => (
                <button key={c} type="button" className={!isMixed(cap) && cap === c ? 'active' : ''} aria-pressed={!isMixed(cap) && cap === c}
                  aria-label={`${c[0].toUpperCase()}${c.slice(1)} cap`} title={`${c[0].toUpperCase()}${c.slice(1)} cap`} onClick={() => onChange({ cap: c })}>
                  <MaskIcon src={`line-caps/${c}.svg`} />
                </button>
              ))}
            </div>
            <div className="line-caption">Ends</div>
          </div>
          <div className="line-cell">
            <ArrowSelect label="Start arrowhead" flip value={isMixed(startArrow) ? 'none' : startArrow} mixed={isMixed(startArrow)} onChange={(v) => onChange({ startArrow: v })} />
            <div className="line-caption">Start</div>
          </div>
          <div className="line-cell">
            <ArrowSelect label="End arrowhead" value={isMixed(endArrow) ? 'none' : endArrow} mixed={isMixed(endArrow)} onChange={(v) => onChange({ endArrow: v })} />
            <div className="line-caption">End</div>
          </div>
          {([['Dash', dash], ['Gap', gap]] as const).map(([name, f]) => (
            <div key={name} className="line-cell">
              <NumberField label={name} caption value={f.value} mixed={f.mixed} min={0}
                onCommit={f.onChange} onLive={f.onPreview} onGestureStart={onGestureStart} onGestureEnd={onGestureEnd} />
            </div>
          ))}
        </div>
      )}
      {shapes.some((s) => s.kind === 'star') && (
        <>
          <SliderField label="Points" min={MIN_POINTS} max={50} inputMax={MAX_POINTS} {...num('points')} />
          <SliderField label="Center distance" unit="%" min={0} max={100} {...num('distance')} />
        </>
      )}
      {shapes.some((s) => s.kind === 'polygon') && <SliderField label="Sides" min={MIN_SIDES} max={10} inputMax={MAX_SIDES} {...num('sides')} />}
    </>
  )
}
