import { describe, expect, it } from 'vitest'
import { EFFECT_GROUPS, EFFECT_ICONS, matchEffect } from '../effectMenu'
import { EFFECT_TYPES } from '../effects'

describe('effect menu layout', () => {
  it('lists every effect type in exactly one section, each with an icon', () => {
    const listed = EFFECT_GROUPS.flatMap((g) => g.types)
    expect([...listed].sort()).toEqual([...EFFECT_TYPES].sort())
    for (const t of EFFECT_TYPES) expect(EFFECT_ICONS[t]).toBeDefined()
  })
})

describe('matchEffect', () => {
  it('prefers labels that start with the query, else contains', () => {
    expect(matchEffect('cro')).toBe('crop')
    expect(matchEffect('hue')).toBe('hue')
    expect(matchEffect('adj')).toBe('hue')
    expect(matchEffect('')).toBeNull()
    expect(matchEffect('zzz')).toBeNull()
  })
  it('prefers a prefix match over an earlier substring match', () => {
    expect(matchEffect('s')).toBe('sharpen') // prefix matches (menu order) beat "Adjust saturation"
  })
  it('skips disabled effects', () => {
    expect(matchEffect('cro', { crop: 'no' })).toBeNull()
  })
})
