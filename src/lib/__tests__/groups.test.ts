import { describe, expect, it } from 'vitest'
import { makeLayer } from '../../test/helpers'
import { arrangeLayers, canGroup, canUngroup, cleanGroups, effectiveLayers, groupLayers, moveGroupTo, moveLayersTo, ungroup, ungroupLayers } from '../groups'
import { createProject, type Project } from '../project'

const names = (p: Project) => p.layers.map((l) => l.name)
const proj = (...n: string[]): Project => ({ ...createProject(), layers: n.map((name) => makeLayer({ name })) })
const id = (p: Project, name: string) => p.layers.find((l) => l.name === name)!.id
const ids = (p: Project, ...n: string[]) => n.map((x) => id(p, x))
/** Every group's layers are adjacent. */
const contiguous = (p: Project) =>
  p.groups.every((g) => {
    const at = p.layers.flatMap((l, i) => (l.groupId === g.id ? [i] : []))
    return at.length > 0 && at[at.length - 1] - at[0] === at.length - 1
  })

describe('groupLayers', () => {
  it('nests the layers in a "Group" at the lowest one, keeping their order', () => {
    const p = proj('a', 'b', 'c', 'd')
    const r = groupLayers(p, ids(p, 'a', 'c'))!
    expect(names(r.project)).toEqual(['b', 'a', 'c', 'd'])
    expect(r.project.groups).toEqual([{ id: r.groupId, name: 'Group', visible: true, locked: false }])
    expect(r.project.layers.map((l) => l.groupId)).toEqual([undefined, r.groupId, r.groupId, undefined])
  })

  it('a single layer names the group', () => {
    const p = proj('a', 'b')
    expect(groupLayers(p, ids(p, 'b'))!.project.groups[0].name).toBe('b')
  })

  it('returns null for nothing, or exactly one whole group', () => {
    const p = proj('a', 'b')
    expect(groupLayers(p, [])).toBeNull()
    const g = groupLayers(p, ids(p, 'a', 'b'))!.project
    expect(canGroup(g, ids(g, 'a', 'b'))).toBe(false)
    expect(canGroup(g, ids(g, 'a'))).toBe(true)
  })

  it('pulls layers out of old groups and drops groups left empty', () => {
    const p = proj('a', 'b', 'c')
    const g1 = groupLayers(p, ids(p, 'a', 'b'))!.project
    const g2 = groupLayers(g1, ids(g1, 'b', 'c'))!.project
    expect(g2.groups).toHaveLength(2)
    expect(contiguous(g2)).toBe(true)
    expect(groupLayers(g1, ids(g1, 'a', 'b'))).toBeNull() // a and b are exactly the one group
  })

  it("never lands inside another group", () => {
    const p = proj('a', 'b', 'c', 'd')
    const g = groupLayers(p, ids(p, 'a', 'b', 'c'))!.project // [a b c] d  → pick 'a' + 'd'
    const r = groupLayers(g, ids(g, 'a', 'd'))!.project
    expect(contiguous(r)).toBe(true)
  })
})

describe('ungroup', () => {
  it('dissolves the groups of the given layers in place', () => {
    const p = proj('a', 'b', 'c')
    const g = groupLayers(p, ids(p, 'a', 'b'))!.project
    expect(canUngroup(g, ids(g, 'a'))).toBe(true)
    expect(canUngroup(g, ids(g, 'c'))).toBe(false)
    const u = ungroupLayers(g, ids(g, 'a'))
    expect(u.groups).toEqual([])
    expect(names(u)).toEqual(['a', 'b', 'c'])
    expect(u.layers.every((l) => l.groupId === undefined)).toBe(true)
    expect(ungroupLayers(g, ids(g, 'c'))).toBe(g)
  })

  it('folds the group\'s hidden/locked state into its layers', () => {
    const p = proj('a', 'b')
    const g = groupLayers(p, ids(p, 'a', 'b'))!.project
    const hidden = { ...g, groups: g.groups.map((x) => ({ ...x, visible: false, locked: true })) }
    const u = ungroup(hidden, [hidden.groups[0].id])
    expect(u.layers.every((l) => !l.visible && l.locked)).toBe(true)
  })
})

describe('effectiveLayers', () => {
  it('applies group hidden/locked and returns the same array when nothing changes', () => {
    const p = proj('a', 'b', 'c')
    expect(effectiveLayers(p)).toBe(p.layers)
    const g = groupLayers(p, ids(p, 'a', 'b'))!.project
    expect(effectiveLayers(g).every((l) => l.visible && !l.locked)).toBe(true)
    const off = { ...g, groups: [{ ...g.groups[0], visible: false, locked: true }] }
    const eff = effectiveLayers(off)
    expect(eff.map((l) => [l.visible, l.locked])).toEqual([[false, true], [false, true], [true, false]])
    expect(off.layers.every((l) => l.visible)).toBe(true) // originals untouched
  })
})

describe('cleanGroups', () => {
  it('removes empty groups and dangling references', () => {
    const p = proj('a')
    const g = { id: 999, name: 'x', visible: true, locked: false }
    expect(cleanGroups({ ...p, groups: [g] }).groups).toEqual([])
    expect(cleanGroups({ ...p, layers: [{ ...p.layers[0], groupId: 123 }] }).layers[0].groupId).toBeUndefined()
    expect(cleanGroups(p)).toBe(p)
  })
})

describe('arrangeLayers', () => {
  it('moves ungrouped layers forward/back/front/back, passing groups as one block', () => {
    const p = proj('a', 'b', 'c', 'd')
    const g = groupLayers(p, ids(p, 'b', 'c'))!.project // a [b c] d
    expect(names(arrangeLayers(g, ids(g, 'd'), 'forward'))).toEqual(['a', 'd', 'b', 'c']) // hops over the whole group
    expect(arrangeLayers(g, ids(g, 'a'), 'forward')).toBe(g)
    const back = arrangeLayers(g, ids(g, 'a'), 'backward')
    expect(names(back)).toEqual(['b', 'c', 'a', 'd'])
    expect(contiguous(back)).toBe(true)
    expect(names(arrangeLayers(g, ids(g, 'd'), 'front'))).toEqual(['d', 'a', 'b', 'c'])
    expect(names(arrangeLayers(g, ids(g, 'a'), 'back'))).toEqual(['b', 'c', 'd', 'a'])
  })

  it('a layer inside a group only moves within it', () => {
    const p = proj('a', 'b', 'c')
    const g = groupLayers(p, ids(p, 'a', 'b'))!.project // [a b] c
    expect(arrangeLayers(g, ids(g, 'a'), 'forward')).toBe(g)
    expect(names(arrangeLayers(g, ids(g, 'b'), 'forward'))).toEqual(['b', 'a', 'c'])
    expect(names(arrangeLayers(g, ids(g, 'a'), 'back'))).toEqual(['b', 'a', 'c'])
  })

  it('a wholly selected group moves as a unit', () => {
    const p = proj('a', 'b', 'c')
    const g = groupLayers(p, ids(p, 'b', 'c'))!.project // a [b c]
    expect(names(arrangeLayers(g, ids(g, 'b', 'c'), 'front'))).toEqual(['b', 'c', 'a'])
  })
})

describe('moveLayersTo', () => {
  const grouped = () => {
    const p = proj('a', 'b', 'c', 'd')
    return groupLayers(p, ids(p, 'b', 'c'))!.project // a [b c] d
  }

  it('moves a layer into a group at a position, and out again', () => {
    const g = grouped()
    const gid = g.groups[0].id
    const into = moveLayersTo(g, [id(g, 'd')], 1, gid)
    expect(names(into)).toEqual(['a', 'd', 'b', 'c'])
    expect(into.layers[1].groupId).toBe(gid)
    const out = moveLayersTo(g, [id(g, 'b')], 0, null)
    expect(names(out)).toEqual(['b', 'a', 'c', 'd'])
    expect(out.layers[0].groupId).toBeUndefined()
    expect(contiguous(out)).toBe(true)
  })

  it('removes the group when its last layer leaves', () => {
    const p = proj('a', 'b')
    const g = groupLayers(p, ids(p, 'b'))!.project
    const out = moveLayersTo(g, [id(g, 'b')], 0, null)
    expect(out.groups).toEqual([])
  })

  it('is a no-op when nothing would change', () => {
    const g = grouped()
    expect(moveLayersTo(g, [id(g, 'a')], 0, null)).toBe(g)
    expect(moveLayersTo(g, [id(g, 'a')], 1, null)).toBe(g)
  })
})

describe('moveLayersTo with several layers', () => {
  it('gathers them at the drop position in their stacking order', () => {
    const p = proj('a', 'b', 'c', 'd', 'e')
    expect(names(moveLayersTo(p, ids(p, 'd', 'a'), 3, null))).toEqual(['b', 'c', 'a', 'd', 'e'])
    expect(names(moveLayersTo(p, ids(p, 'b', 'd'), 5, null))).toEqual(['a', 'c', 'e', 'b', 'd'])
    expect(moveLayersTo(p, ids(p, 'a', 'b'), 1, null)).toBe(p)
  })

  it('puts them all in the target group', () => {
    const p = proj('a', 'b', 'c', 'd')
    const g = groupLayers(p, ids(p, 'b', 'c'))!.project // a [b c] d
    const gid = g.groups[0].id
    const out = moveLayersTo(g, ids(g, 'a', 'd'), 2, gid)
    expect(names(out)).toEqual(['b', 'a', 'd', 'c'])
    expect(out.layers.every((l) => l.groupId === gid)).toBe(true)
  })

  it('keeps a wholly moved group together at the top level', () => {
    const p = proj('a', 'b', 'c', 'd')
    const g = groupLayers(p, ids(p, 'b', 'c'))!.project // a [b c] d
    const out = moveLayersTo(g, ids(g, 'b', 'c', 'd'), 0, null)
    expect(names(out)).toEqual(['b', 'c', 'd', 'a'])
    expect(out.layers.map((l) => l.groupId)).toEqual([g.groups[0].id, g.groups[0].id, undefined, undefined])
    expect(contiguous(out)).toBe(true)
  })
})

describe('moveGroupTo', () => {
  it('moves the whole block, ignoring drops inside itself', () => {
    const p = proj('a', 'b', 'c', 'd')
    const g = groupLayers(p, ids(p, 'b', 'c'))!.project // a [b c] d
    expect(names(moveGroupTo(g, g.groups[0].id, 4))).toEqual(['a', 'd', 'b', 'c'])
    expect(names(moveGroupTo(g, g.groups[0].id, 0))).toEqual(['b', 'c', 'a', 'd'])
    expect(moveGroupTo(g, g.groups[0].id, 2)).toBe(g)
    expect(moveGroupTo(g, g.groups[0].id, 3)).toBe(g)
  })
})
