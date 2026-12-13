import { MAX_PENCIL_WIDTH, type PencilSettings } from '../lib/drawing'
import { ColorField } from './ColorPicker'
import { NumberField } from './NumberField'
import { PropertySection } from './PropertySection'

interface Props {
  pencil: PencilSettings
  onChange: (patch: Partial<PencilSettings>) => void
}

const noop = () => {}

/** Toolbox section for the pencil: stroke colour and width. These are tool settings, so none of it is undoable. */
export function PencilSection({ pencil, onChange }: Props) {
  return (
    <PropertySection id="tool-pencil" title="Pencil">
      <div className="props-row color-row">
        <div className="props-label">Color</div>
        <ColorField
          label="Pencil color"
          value={pencil.color}
          onLive={(color) => onChange({ color })}
          onCommit={(color) => onChange({ color })}
          onGestureStart={noop}
          onGestureEnd={noop}
        />
        <NumberField
          label="px"
          title="Width"
          value={pencil.width}
          min={1}
          max={MAX_PENCIL_WIDTH}
          onCommit={(width) => onChange({ width })}
          onLive={(width) => onChange({ width })}
          onGestureStart={noop}
          onGestureEnd={noop}
        />
      </div>
    </PropertySection>
  )
}
