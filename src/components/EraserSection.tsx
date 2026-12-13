import { MAX_ERASER_SIZE, type EraserSettings } from '../lib/drawing'
import { NumberField } from './NumberField'
import { PropertySection } from './PropertySection'

interface Props {
  eraser: EraserSettings
  onChange: (patch: Partial<EraserSettings>) => void
}

const noop = () => {}

/** Toolbox section for the eraser: its size. A tool setting, so not undoable. */
export function EraserSection({ eraser, onChange }: Props) {
  return (
    <PropertySection id="tool-eraser" title="Eraser">
      <div className="props-row label-field">
        <div className="props-label">Size</div>
        <NumberField
          label="px"
          title="Size"
          value={eraser.size}
          min={1}
          max={MAX_ERASER_SIZE}
          onCommit={(size) => onChange({ size })}
          onLive={(size) => onChange({ size })}
          onGestureStart={noop}
          onGestureEnd={noop}
        />
      </div>
    </PropertySection>
  )
}
