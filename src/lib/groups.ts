import { newLayerId, type Group, type Layer } from './layers'
import type { Project } from './project'

/*
 * Groups are one level deep and stored flat: `Project.layers` stays the single stacking order, every layer may
 * carry a `groupId`, and a group's layers are always adjacent. All helpers here keep that invariant.
 */

export type ArrangeOp = 'forward' | 'backward' | 'front' | 'back'

const sameOrder = (a: Layer[], b: Layer[]) => a.length === b.length && a.every((l, i) => l === b[i])

/** Layers with their group's hidden/locked state folded in: what is actually shown and pickable. */
export function effectiveLayers(p: Project): Layer[] {
  if (!p.groups.length) return p.layers
  return p.layers.map((l) => {
    const g = l.groupId === undefined ? undefined : p.groups.find((x) => x.id === l.groupId)
    if (!g || (g.visible && !g.locked)) return l
    return { ...l, visible: l.visible && g.visible, locked: l.locked || g.locked }
  })
}

/** The project as the canvas should see it (see `effectiveLayers`). */
export function effectiveProject(p: Project): Project {
  const layers = effectiveLayers(p)
  return layers === p.layers ? p : { ...p, layers }
}

export const groupMembers = (p: Project, groupId: number) => p.layers.filter((l) => l.groupId === groupId)

/** Drops groups that have no layers left (and forgets dangling `groupId`s). Returns `p` itself when already clean. */
export function cleanGroups(p: Project): Project {
  const ids = new Set(p.groups.map((g) => g.id))
  const used = new Set(p.layers.flatMap((l) => (l.groupId !== undefined && ids.has(l.groupId) ? [l.groupId] : [])))
  const dangling = p.layers.some((l) => l.groupId !== undefined && !ids.has(l.groupId))
  if (used.size === p.groups.length && !dangling) return p
  return {
    ...p,
    groups: p.groups.filter((g) => used.has(g.id)),
    layers: dangling ? p.layers.map((l) => (l.groupId !== undefined && !ids.has(l.groupId) ? { ...l, groupId: undefined } : l)) : p.layers,
  }
}

/** Grouping makes sense for any selection except exactly one whole group (that would just recreate it). */
export function canGroup(p: Project, ids: number[]): boolean {
  const picked = p.layers.filter((l) => ids.includes(l.id))
  if (!picked.length) return false
  const gid = picked[0].groupId
  if (gid === undefined || picked.some((l) => l.groupId !== gid)) return true
  return groupMembers(p, gid).length !== picked.length
}

export const canUngroup = (p: Project, ids: number[]) => p.layers.some((l) => ids.includes(l.id) && l.groupId !== undefined)

/**
 * Nests the layers in a new group placed where the lowest of them was. A single layer lends its name to the group.
 * Returns null when there is nothing to group.
 */
export function groupLayers(p: Project, ids: number[]): { project: Project; groupId: number } | null {
  if (!canGroup(p, ids)) return null
  const picked = p.layers.filter((l) => ids.includes(l.id))
  let lowest = 0
  p.layers.forEach((l, i) => {
    if (ids.includes(l.id)) lowest = i
  })
  const rest = p.layers.filter((l) => !ids.includes(l.id))
  let at = p.layers.slice(0, lowest).filter((l) => !ids.includes(l.id)).length
  // Never land in the middle of another group: step past it.
  while (at > 0 && at < rest.length && rest[at - 1].groupId !== undefined && rest[at - 1].groupId === rest[at].groupId) at++
  const group: Group = { id: newLayerId(), name: picked.length === 1 ? picked[0].name : 'Group', visible: true, locked: false }
  const members = picked.map((l) => ({ ...l, groupId: group.id }))
  const layers = [...rest.slice(0, at), ...members, ...rest.slice(at)]
  return { project: cleanGroups({ ...p, layers, groups: [...p.groups, group] }), groupId: group.id }
}

/** Dissolves the given groups in place; their layers keep the hidden/locked state the group gave them. */
export function ungroup(p: Project, groupIds: number[]): Project {
  const set = new Set(groupIds.filter((id) => p.groups.some((g) => g.id === id)))
  if (!set.size) return p
  const state = new Map(p.groups.map((g) => [g.id, g]))
  return {
    ...p,
    groups: p.groups.filter((g) => !set.has(g.id)),
    layers: p.layers.map((l) => {
      if (l.groupId === undefined || !set.has(l.groupId)) return l
      const g = state.get(l.groupId)!
      return { ...l, groupId: undefined, visible: l.visible && g.visible, locked: l.locked || g.locked }
    }),
  }
}

/** Dissolves every group that any of the layers belongs to. */
export function ungroupLayers(p: Project, ids: number[]): Project {
  const gids = new Set(p.layers.flatMap((l) => (ids.includes(l.id) && l.groupId !== undefined ? [l.groupId] : [])))
  return ungroup(p, [...gids])
}

/** Stacking units: each ungrouped layer, and each group as one block. */
interface Block {
  gid: number | null
  layers: Layer[]
}

function toBlocks(layers: Layer[]): Block[] {
  const out: Block[] = []
  for (const l of layers) {
    const last = out[out.length - 1]
    if (l.groupId !== undefined && last?.gid === l.groupId) last.layers.push(l)
    else out.push({ gid: l.groupId ?? null, layers: [l] })
  }
  return out
}

/** Moves the picked items one step (or all the way) forward/back, keeping their relative order. */
function arrange<T>(items: T[], picked: (t: T) => boolean, op: ArrangeOp): T[] {
  if (op === 'front') return [...items.filter(picked), ...items.filter((t) => !picked(t))]
  if (op === 'back') return [...items.filter((t) => !picked(t)), ...items.filter(picked)]
  const out = [...items]
  if (op === 'forward') {
    for (let i = 1; i < out.length; i++) if (picked(out[i]) && !picked(out[i - 1])) [out[i - 1], out[i]] = [out[i], out[i - 1]]
  } else {
    for (let i = out.length - 2; i >= 0; i--) if (picked(out[i]) && !picked(out[i + 1])) [out[i + 1], out[i]] = [out[i], out[i + 1]]
  }
  return out
}

/**
 * Bring forward/to front, send backward/to back. Ungrouped layers and whole selected groups move among the top-level
 * items (a group passes as one block); layers selected inside a group move within that group only.
 */
export function arrangeLayers(p: Project, ids: number[], op: ArrangeOp): Project {
  const blocks = toBlocks(p.layers).map((b) =>
    b.gid !== null && !b.layers.every((l) => ids.includes(l.id)) ? { ...b, layers: arrange(b.layers, (l) => ids.includes(l.id), op) } : b,
  )
  const picked = (b: Block) => (b.gid === null ? ids.includes(b.layers[0].id) : b.layers.every((l) => ids.includes(l.id)))
  const layers = arrange(blocks, picked, op).flatMap((b) => b.layers)
  return sameOrder(layers, p.layers) ? p : { ...p, layers }
}

/**
 * Moves layers so they sit together, in their current stacking order, before flat index `at` (measured before
 * removal) and belong to `groupId` (null = top level). Groups that move to the top level with all their layers,
 * alongside each other or other layers, stay grouped.
 * Callers pass an `at` that lies inside that group's block, or at a top-level boundary.
 */
export function moveLayersTo(p: Project, ids: number[], at: number, groupId: number | null): Project {
  const set = new Set(ids)
  const moved = p.layers.filter((l) => set.has(l.id))
  if (!moved.length) return p
  const whole = new Set(
    moved.length > 1 ? p.groups.filter((g) => groupMembers(p, g.id).every((l) => set.has(l.id))).map((g) => g.id) : [],
  )
  const placed = moved.map((l) => {
    const gid = groupId ?? (l.groupId !== undefined && whole.has(l.groupId) ? l.groupId : undefined)
    return l.groupId === gid ? l : { ...l, groupId: gid }
  })
  const rest = p.layers.filter((l) => !set.has(l.id))
  const to = p.layers.slice(0, at).filter((l) => !set.has(l.id)).length
  const layers = [...rest.slice(0, to), ...placed, ...rest.slice(to)]
  return sameOrder(layers, p.layers) ? p : cleanGroups({ ...p, layers })
}

/** Moves a whole group so it sits before flat index `at` (measured before the move). Dropping inside itself is a no-op. */
export function moveGroupTo(p: Project, groupId: number, at: number): Project {
  const first = p.layers.findIndex((l) => l.groupId === groupId)
  if (first < 0) return p
  const len = groupMembers(p, groupId).length
  if (at >= first && at <= first + len) return p
  const block = p.layers.slice(first, first + len)
  const rest = [...p.layers.slice(0, first), ...p.layers.slice(first + len)]
  const to = at > first ? at - len : at
  return { ...p, layers: [...rest.slice(0, to), ...block, ...rest.slice(to)] }
}
