import type { Layer } from './layers'

/** How a pick combines with the current selection: replace it, add to it, or flip membership (Shift-click). */
export type SelectMode = 'set' | 'add' | 'toggle'

export function applySelection(current: number[], ids: number[], mode: SelectMode): number[] {
  if (mode === 'set') return ids
  if (mode === 'add') return [...current, ...ids.filter((id) => !current.includes(id))]
  const flip = new Set(ids)
  return [...current.filter((id) => !flip.has(id)), ...ids.filter((id) => !current.includes(id))]
}

/** Layers the canvas can pick (also what marquee and Select All catch): visible and unlocked. */
export const isSelectable = (l: Layer) => l.visible && !l.locked

export const selectableIds = (layers: Layer[]) => layers.filter(isSelectable).map((l) => l.id)

/** Marker for "the selected layers disagree on this value". */
export const MIXED = Symbol('mixed')
export type Mixed = typeof MIXED

/** The value shared by every item, or `MIXED` when they differ (an empty list is `MIXED`, too). */
export function commonValue<T, V>(items: T[], get: (item: T) => V): V | Mixed {
  if (items.length === 0) return MIXED
  const first = get(items[0])
  return items.every((i) => get(i) === first) ? first : MIXED
}
