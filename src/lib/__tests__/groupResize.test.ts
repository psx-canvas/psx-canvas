import { describe, expect, it } from 'vitest'
import { makeLayer } from '../../test/helpers'
import { withCrop } from '../effects'
import { scaleLayerInBox, selectedGroups } from '../groupResize'
import { cropBox, lineEndpoints } from '../layers'
import { makeShapeLayer } from '../shapes'

const from = { x: 0, y: 0, w: 100, h: 100 }

describe('selectedGroups', () => {
  const a = makeLayer({ x: 10, y: 10, groupId: 7 })
  const b = makeLayer({ x: 40, y: 50, groupId: 7 })

  it('boxes a group once all its layers are selected', () => {
    const [g] = selectedGroups([a, b], [a.id, b.id])
    expect(g.box).toMatchObject({ id: 7, x: 10, y: 10, w: 40, h: 50, rotation: 0 })
  })

  it('ignores a partly selected group and loose layers', () => {
    const c = makeLayer({ groupId: 7 })
    expect(selectedGroups([a, b, c], [a.id, b.id])).toEqual([])
    expect(selectedGroups([makeLayer(), makeLayer()], [1, 2])).toEqual([])
  })

  it('covers the turned box of a rotated member', () => {
    const r = makeLayer({ x: 0, y: 0, w: 20, h: 10, rotation: 90, groupId: 7 })
    const [g] = selectedGroups([r, a], [r.id, a.id])
    expect(g.box).toMatchObject({ x: 5, y: -5, w: 15, h: 25 })
  })
})

describe('scaleLayerInBox', () => {
  it('scales position and size with the box', () => {
    const l = makeLayer({ x: 20, y: 40, w: 30, h: 10 })
    expect(scaleLayerInBox(l, from, { x: 10, y: 10, w: 50, h: 200 })).toEqual({ x: 20, y: 90, w: 15, h: 20 })
  })

  it('changes nothing when the box does not', () => {
    const l = makeLayer({ x: 20, y: 40, w: 31, h: 11 })
    expect(scaleLayerInBox(l, from, from)).toEqual({ x: 20, y: 40, w: 31, h: 11 })
  })

  it('a quarter-turned layer stretches along its own other axis', () => {
    const l = makeLayer({ x: 30, y: 40, w: 40, h: 20, rotation: 90 })
    expect(scaleLayerInBox(l, from, { ...from, w: 200 })).toMatchObject({ w: 40, h: 40 })
  })

  it('scales the kept area of a cropped layer', () => {
    const l = makeLayer({ x: 0, y: 0, w: 40, h: 20, effects: withCrop([], { x: 0.5, y: 0, w: 0.5, h: 1 }) })
    const next = { ...l, ...scaleLayerInBox(l, from, { ...from, w: 50, h: 50 }) }
    expect(cropBox(next)).toMatchObject({ x: 10, y: 0, w: 10, h: 10 })
  })

  it('keeps a horizontal line straight and moves its ends', () => {
    const line = makeShapeLayer('line', 10, 20, 40, 1)
    const next = { ...line, ...scaleLayerInBox(line, from, { ...from, w: 200, h: 300 }) }
    const [p, q] = lineEndpoints(next)
    expect([p.x, p.y, q.x, q.y].map(Math.round)).toEqual([20, 62, 100, 62])
    expect(next.h).toBe(line.h)
  })
})
