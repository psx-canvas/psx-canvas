import type { PencilSettings } from '../lib/drawing'
import { ColorField } from './ColorPicker'
import { PropertySection } from './PropertySection'

interface Props {
  /** The fill colour is the pencil's colour: one shared drawing colour. */
  pencil: PencilSettings
  onChange: (patch: Partial<PencilSettings>) => void
}

const noop = () => {}

/** Toolbox section for the fill bucket: its colour (shared with the pencil). A tool setting, so not undoable. */
export function FillSection({ pencil, onChange }: Props) {
  return (
    <PropertySection id="tool-fill" title="Fill">
      <div className="props-row color-row">
        <div className="props-label">Color</div>
        <ColorField
          label="Fill color"
          value={pencil.color}
          onLive={(color) => onChange({ color })}
          onCommit={(color) => onChange({ color })}
          onGestureStart={noop}
          onGestureEnd={noop}
        />
      </div>
    </PropertySection>
  )
}
