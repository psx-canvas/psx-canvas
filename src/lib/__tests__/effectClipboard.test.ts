import { describe, expect, it } from 'vitest'
import { makeLayer } from '../../test/helpers'
import { acceptsEffect, pasteEffects } from '../effectClipboard'
import { makeEffect } from '../effects'

const types = (list: { type: string }[]) => list.map((e) => e.type)

describe('pasteEffects', () => {
  it('appends copies with fresh ids, or inserts them after an index', () => {
    const list = [makeEffect('blur'), makeEffect('noise')]
    const clip = [makeEffect('invert'), makeEffect('border')]
    expect(types(pasteEffects(list, clip))).toEqual(['blur', 'noise', 'invert', 'border'])
    const next = pasteEffects(list, clip, undefined, 0)
    expect(types(next)).toEqual(['blur', 'invert', 'border', 'noise'])
    expect(next[1].id).not.toBe(clip[0].id)
    expect(types(list)).toEqual(['blur', 'noise'])
  })

  it('updates a single-instance effect in place instead of adding another', () => {
    const skew = { ...makeEffect('skew'), x: 20 } as ReturnType<typeof makeEffect>
    const next = pasteEffects([makeEffect('skew'), makeEffect('blur')], [skew])
    expect(types(next)).toEqual(['skew', 'blur'])
    expect(next[0]).toMatchObject({ x: 20 })
  })

  it('skips effects the layer cannot carry', () => {
    const clip = [makeEffect('crop'), makeEffect('distort'), makeEffect('blur')]
    const line = makeLayer({ kind: 'shape', shape: { kind: 'line' } as never })
    expect(types(pasteEffects([], clip, line))).toEqual(['blur'])
    expect(types(pasteEffects([], clip, makeLayer({ kind: 'uv' })))).toEqual(['distort', 'blur'])
    expect(acceptsEffect(makeLayer({ kind: 'image' }), 'crop')).toBe(true)
  })
})
