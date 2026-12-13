import { describe, expect, it } from 'vitest'
import { makeLayer } from '../../test/helpers'
import { MIXED, applySelection, commonValue, selectableIds } from '../selection'

describe('applySelection', () => {
  it('set replaces', () => expect(applySelection([1, 2], [3], 'set')).toEqual([3]))
  it('add extends without duplicates', () => expect(applySelection([1, 2], [2, 3], 'add')).toEqual([1, 2, 3]))
  it('toggle removes selected ids and adds unselected ones', () => {
    expect(applySelection([1, 2], [2], 'toggle')).toEqual([1])
    expect(applySelection([1, 2], [3], 'toggle')).toEqual([1, 2, 3])
  })
})

describe('selectableIds', () => {
  it('skips locked and hidden layers', () => {
    const ok = makeLayer()
    const ids = selectableIds([ok, makeLayer({ locked: true }), makeLayer({ visible: false })])
    expect(ids).toEqual([ok.id])
  })
})

describe('commonValue', () => {
  it('returns the shared value, or MIXED when they differ or there is nothing', () => {
    expect(commonValue([{ x: 1 }, { x: 1 }], (o) => o.x)).toBe(1)
    expect(commonValue([{ x: 1 }, { x: 2 }], (o) => o.x)).toBe(MIXED)
    expect(commonValue([], () => 1)).toBe(MIXED)
  })
})
