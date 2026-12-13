import { cloneEffects, type Effect, type EffectType } from './effects'
import { isLine, type Layer } from './layers'

/** Crop, skew and distort exist at most once per layer. */
export const isSingleEffect = (type: EffectType) => type === 'crop' || type === 'skew' || type === 'distort'

/** Whether a layer can carry this kind of effect at all. */
export function acceptsEffect(layer: Layer, type: EffectType): boolean {
  if (type === 'crop') return layer.kind === 'image'
  if (type === 'skew' || type === 'distort') return !isLine(layer)
  return true
}

/**
 * The list with copies (fresh ids) of `clip` inserted after index `after`, or at the end without one. Effects the
 * layer can't carry are skipped; a crop, skew or distort it already has takes the pasted settings where it is.
 */
export function pasteEffects(list: Effect[], clip: Effect[], layer?: Layer, after?: number): Effect[] {
  const next = list.slice()
  let at = after === undefined ? next.length : Math.min(after + 1, next.length)
  for (const effect of cloneEffects(clip)!) {
    if (layer && !acceptsEffect(layer, effect.type)) continue
    const existing = isSingleEffect(effect.type) ? next.findIndex((e) => e.type === effect.type) : -1
    if (existing >= 0) next[existing] = effect
    else next.splice(at++, 0, effect)
  }
  return next
}
