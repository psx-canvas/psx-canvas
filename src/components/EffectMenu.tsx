import { useState } from 'react'
import { EFFECT_GROUPS, EFFECT_ICONS, matchEffect } from '../lib/effectMenu'
import { EFFECT_LABELS, type EffectType } from '../lib/effects'
import { keepInView } from '../lib/keepInView'

interface Props {
  onPick: (type: EffectType) => void
  /** Effects that can't be added right now, with the reason shown as a tooltip. */
  disabled?: Partial<Record<EffectType, string>>
}

const group = (title: string) => EFFECT_GROUPS.find((g) => g.title === title)!

/** Two side-by-side columns of sections, balanced in height. */
const COLUMNS = [
  [group('Color'), group('Transform')],
  [group('Blur & detail'), group('Style'), group('Retro')],
]

/** The "add effect" popup: grouped, titled sections with icons, plus a search that highlights the best match. */
export function EffectMenu({ onPick, disabled = {} }: Props) {
  const [query, setQuery] = useState('')
  const match = matchEffect(query, disabled)
  return (
    <div className="fx-menu" role="menu" aria-label="Add effect" ref={keepInView}>
      <input
        className="fx-search"
        type="search"
        placeholder="Search..."
        aria-label="Search effects"
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && match) {
            e.preventDefault()
            onPick(match)
          }
        }}
      />
      {COLUMNS.map((col, ci) => (
        <div key={ci} className="fx-col">
          {col.map((g) => (
            <div key={g.title} className="fx-group" role="group" aria-label={g.title}>
              <div className="fx-group-title">
                <g.icon size={13} />
                <span>{g.title}</span>
              </div>
              <div className="fx-grid">
                {g.types.map((t) => {
                  const Icon = EFFECT_ICONS[t]
                  return (
                    <button key={t} type="button" role="menuitem" className={`fx-option${t === match ? ' match' : ''}`} disabled={t in disabled} title={disabled[t]} onClick={() => onPick(t)}>
                      <Icon size={16} />
                      <span>{EFFECT_LABELS[t]}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
