import { IconChevronDown, IconChevronRight, IconEye, IconEyeOff, IconFolder, IconFolderOpen, IconLock, IconLockOpen } from '@tabler/icons-react'
import { useEffect, useRef, useState, type ComponentType } from 'react'
import { EditableText } from './EditableText'
import { ShapeIcon } from './ShapeIcon'
import { LAYER_ICONS, type Group, type Layer } from '../lib/layers'
import type { Project } from '../lib/project'
import type { SelectMode } from '../lib/selection'

const DEFAULT_WIDTH = 180
const MIN_WIDTH = 140
const MAX_WIDTH = DEFAULT_WIDTH * 2

const clamp = (v: number) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, v))

/** Dragging a layer over a closed group this long opens it. */
const AUTO_OPEN_MS = 600
/** Over the last layer of a group, dropping left of this offset leaves the group. */
const OUTDENT_PX = 28

interface Props {
  project: Project
  selectedIds: number[]
  /** Shift/Ctrl/⌘-click toggles a layer in the selection; a plain click replaces it. */
  onSelect: (ids: number[], mode: SelectMode) => void
  onToggle: (id: number, key: 'visible' | 'locked') => void
  onToggleGroup: (id: number, key: 'visible' | 'locked') => void
  /** Ids of groups to show open. Optional: the sidebar tracks it itself when not given. */
  openGroups?: Set<number>
  onOpenGroupsChange?: (open: Set<number>) => void
  onRenameLayer: (id: number, name: string) => void
  onRenameGroup: (id: number, name: string) => void
  onRenameProject: (name: string) => void
  /** The project itself is selected (its properties are shown). */
  projectSelected?: boolean
  onSelectProject?: () => void
  /** Moves layers so they sit before flat `index` (in the order before the move) inside `groupId` (null = top level). */
  onMoveLayers: (ids: number[], index: number, groupId: number | null) => void
  /** Moves a whole group so it sits before flat `index`. */
  onMoveGroup: (id: number, index: number) => void
  /** Right-click on a layer row. */
  onContextMenu?: (clientX: number, clientY: number, layerId: number) => void
  /** Right-click on a group row. */
  onGroupContextMenu?: (clientX: number, clientY: number, groupId: number) => void
}

type Row =
  | { type: 'group'; key: string; group: Group; first: number; last: number; open: boolean; members: Layer[] }
  | { type: 'layer'; key: string; layer: Layer; index: number; group: number | null; lastInGroup: boolean }

interface Drag {
  kind: 'layer' | 'group'
  id: number
}

/** Where a drop would land (`at`/`group` as for `onMoveLayer`) and which row draws the indicator. */
interface Drop {
  key: string
  edge: 'before' | 'after' | 'into'
  at: number
  group: number | null
}

export function Sidebar({ project, selectedIds, onSelect, onToggle, onToggleGroup, openGroups, onOpenGroupsChange, onRenameLayer, onRenameGroup, onRenameProject, projectSelected, onSelectProject, onMoveLayers, onMoveGroup, onContextMenu, onGroupContextMenu }: Props) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const [drop, setDrop] = useState<Drop | null>(null)
  // Groups are closed until opened.
  const [ownOpen, setOwnOpen] = useState<Set<number>>(new Set())
  const open = openGroups ?? ownOpen
  const setOpen = (f: (s: Set<number>) => Set<number>) => (onOpenGroupsChange ?? setOwnOpen)(f(open))
  const openTimer = useRef<{ id: number; t: ReturnType<typeof setTimeout> } | null>(null)
  const clearOpenTimer = () => {
    if (openTimer.current) clearTimeout(openTimer.current.t)
    openTimer.current = null
  }
  useEffect(() => clearOpenTimer, [])
  const expand = (id: number) => setOpen((s) => (s.has(id) ? s : new Set(s).add(id)))
  const toggleOpen = (id: number) =>
    setOpen((s) => {
      const n = new Set(s)
      if (!n.delete(id)) n.add(id)
      return n
    })
  const endDrag = () => {
    clearOpenTimer()
    setDrag(null)
    setDrop(null)
  }
  const [width, setWidth] = useState(DEFAULT_WIDTH)
  const [dragging, setDragging] = useState(false)

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragging(true)
  }
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return
    const left = e.currentTarget.parentElement!.getBoundingClientRect().left
    setWidth(clamp(e.clientX - left))
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft') setWidth((w) => clamp(w - 10))
    else if (e.key === 'ArrowRight') setWidth((w) => clamp(w + 10))
  }

  // Flat list of what is on screen: layers, group headers, and the layers of open groups.
  const rows: Row[] = []
  project.layers.forEach((layer, index) => {
    const group = layer.groupId === undefined ? undefined : project.groups.find((g) => g.id === layer.groupId)
    if (!group) {
      rows.push({ type: 'layer', key: `l${layer.id}`, layer, index, group: null, lastInGroup: false })
      return
    }
    if (project.layers[index - 1]?.groupId !== group.id) {
      const members = project.layers.filter((l) => l.groupId === group.id)
      rows.push({ type: 'group', key: `g${group.id}`, group, first: index, last: index + members.length - 1, open: open.has(group.id), members })
    }
    if (open.has(group.id)) {
      rows.push({ type: 'layer', key: `l${layer.id}`, layer, index, group: group.id, lastInGroup: project.layers[index + 1]?.groupId !== group.id })
    }
  })
  /** Row where the last plain/⌘ click happened; Shift-click selects from here to the clicked row. */
  const anchor = useRef<string | null>(null)
  const rowIds = (r: Row) => (r.type === 'group' ? r.members.map((l) => l.id) : [r.layer.id])
  const clickRow = (e: React.MouseEvent, i: number) => {
    const row = rows[i]
    const ids = rowIds(row)
    const from = e.shiftKey ? rows.findIndex((r) => r.key === anchor.current) : -1
    if (from >= 0) {
      const [a, b] = from < i ? [from, i] : [i, from]
      onSelect(rows.slice(a, b + 1).flatMap(rowIds), 'set')
      return // keep the anchor so the range can be extended
    }
    anchor.current = row.key
    const multi = e.shiftKey || e.metaKey || e.ctrlKey
    onSelect(ids, multi ? (row.type === 'layer' || rowSelected(row) ? 'toggle' : 'add') : 'set')
  }
  const rowSelected = (r: Row) =>
    r.type === 'group' ? r.members.every((l) => selectedIds.includes(l.id)) : selectedIds.includes(r.layer.id)
  /** The row that draws the line below a group (its last visible row). */
  const lastRowOf = (g: Extract<Row, { type: 'group' }>) => (g.open ? `l${project.layers[g.last].id}` : g.key)

  /** The layers a drag carries: the whole selection when a selected row is dragged, else just that row's. */
  const draggedIds = ({ kind, id }: Drag) => {
    const own = kind === 'layer' ? [id] : project.layers.filter((l) => l.groupId === id).map((l) => l.id)
    return own.every((x) => selectedIds.includes(x)) ? selectedIds : own
  }
  const moving = new Set(drag ? draggedIds(drag) : [])

  /** Works out where a drag over `row` would drop; null = nowhere sensible. */
  const dropFor = (row: Row | 'end', e: React.DragEvent): Drop | null => {
    if (!drag) return null
    if (row === 'end') return { key: 'end', edge: 'before', at: project.layers.length, group: null }
    const r = e.currentTarget.getBoundingClientRect()
    const frac = r.height ? (e.clientY - r.top) / r.height : 1
    const outdent = e.clientX < r.left + OUTDENT_PX
    if (drag.kind === 'group') {
      // Groups only ever sit at the top level: aim at the block around whatever is under the pointer.
      if (row.type === 'layer' && row.group === null) {
        return frac < 0.5 ? { key: row.key, edge: 'before', at: row.index, group: null } : { key: row.key, edge: 'after', at: row.index + 1, group: null }
      }
      const gid = row.type === 'group' ? row.group.id : row.group
      const g = rows.find((x): x is Extract<Row, { type: 'group' }> => x.type === 'group' && x.group.id === gid)
      if (!g || g.group.id === drag.id) return null
      return frac < 0.5 ? { key: g.key, edge: 'before', at: g.first, group: null } : { key: lastRowOf(g), edge: 'after', at: g.last + 1, group: null }
    }
    if (row.type === 'layer') {
      if (row.lastInGroup && frac >= 0.5 && outdent) return { key: row.key, edge: 'after', at: row.index + 1, group: null }
      return frac < 0.5 ? { key: row.key, edge: 'before', at: row.index, group: row.group } : { key: row.key, edge: 'after', at: row.index + 1, group: row.group }
    }
    if (!row.open) {
      if (frac < 0.25) return { key: row.key, edge: 'before', at: row.first, group: null }
      if (frac > 0.75) return { key: row.key, edge: 'after', at: row.last + 1, group: null }
      return { key: row.key, edge: 'into', at: row.first, group: row.group.id }
    }
    return frac < 0.5 ? { key: row.key, edge: 'before', at: row.first, group: null } : { key: row.key, edge: 'after', at: row.first, group: row.group.id }
  }

  const over = (row: Row | 'end') => (e: React.DragEvent) => {
    if (!drag) return
    e.preventDefault()
    const d = dropFor(row, e)
    setDrop((cur) => (cur && d && cur.key === d.key && cur.edge === d.edge && cur.at === d.at && cur.group === d.group ? cur : d))
    // Hovering the middle of a closed group opens it, so the layer can be placed precisely inside.
    if (d?.edge === 'into' && row !== 'end' && row.type === 'group') {
      const id = row.group.id
      if (openTimer.current?.id !== id) {
        clearOpenTimer()
        openTimer.current = { id, t: setTimeout(() => (expand(id), (openTimer.current = null)), AUTO_OPEN_MS) }
      }
    } else clearOpenTimer()
  }

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    if (drag && drop) {
      const ids = draggedIds(drag)
      if (drag.kind === 'group' && ids.every((id) => project.layers.find((l) => l.id === id)?.groupId === drag.id)) onMoveGroup(drag.id, drop.at)
      else {
        onMoveLayers(ids, drop.at, drop.group)
        if (drop.group !== null) expand(drop.group)
      }
    }
    endDrag()
  }

  const rowClass = (r: Row | 'end', i: number) => {
    const key = r === 'end' ? 'end' : r.key
    const sel = r !== 'end' && rowSelected(r)
    const prev = rows[i - 1]
    const next = rows[i + 1]
    return [
      r === 'end' ? 'layers-end' : 'layer',
      r !== 'end' && r.type === 'group' && 'group',
      r !== 'end' && r.type === 'layer' && r.group !== null && 'in-group',
      sel && 'selected',
      sel && prev && rowSelected(prev) && 'join-prev',
      sel && next && rowSelected(next) && 'join-next',
      r !== 'end' && rowIds(r).every((id) => moving.has(id)) && 'dragging',
      drag && drop?.key === key && `drop-${drop.edge}`,
    ]
      .filter(Boolean)
      .join(' ')
  }

  const startDrag = (kind: Drag['kind'], id: number, name: string) => (e: React.DragEvent) => {
    // Let text inside the rename field be selected instead of dragging the row.
    if (document.activeElement instanceof HTMLInputElement) return e.preventDefault()
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', name)
    setDrag({ kind, id })
  }

  const toggleButton = (on: boolean, label: [string, string], [On, Off]: [ComponentType<{ size?: number }>, ComponentType<{ size?: number }>], activeWhenOn: boolean, run: () => void) => (
    <button
      className={on === activeWhenOn ? 'layer-btn active' : 'layer-btn'}
      aria-label={on ? label[0] : label[1]}
      title={on ? label[0] : label[1]}
      onClick={(e) => {
        e.stopPropagation()
        run()
      }}
    >
      {on ? <On size={15} /> : <Off size={15} />}
    </button>
  )

  return (
    <aside className="sidebar" aria-label="Layers" style={{ width }}>
      <div
        className={projectSelected ? 'sidebar-title selected' : 'sidebar-title'}
        title={project.name}
        aria-selected={projectSelected}
        onClick={() => onSelectProject?.()}
      >
        <EditableText value={project.name} trigger="dblclick" onCommit={onRenameProject} />
      </div>
      <ul
        className="layers"
        onClick={(e) => e.target === e.currentTarget && onSelect([], 'set')}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            clearOpenTimer()
            setDrop(null)
          }
        }}
      >
        {rows.map((row, i) => {
          if (row.type === 'group') {
            const { group } = row
            return (
              <li
                key={row.key}
                className={rowClass(row, i)}
                draggable
                onDragStart={startDrag('group', group.id, group.name)}
                onDragOver={over(row)}
                onDrop={onDrop}
                onDragEnd={endDrag}
                title={group.name}
                aria-label={`Group ${group.name}`}
                aria-selected={rowSelected(row)}
                aria-expanded={row.open}
                onContextMenu={(e) => {
                  e.preventDefault()
                  onGroupContextMenu?.(e.clientX, e.clientY, group.id)
                }}
                onClick={(e) => clickRow(e, i)}
              >
                <button
                  className="layer-btn chevron"
                  aria-label={row.open ? 'Collapse group' : 'Expand group'}
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleOpen(group.id)
                  }}
                >
                  {row.open ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
                </button>
                {row.open ? <IconFolderOpen size={16} stroke={1.75} /> : <IconFolder size={16} stroke={1.75} />}
                <EditableText className="layer-name" value={group.name} trigger="dblclick" onCommit={(name) => onRenameGroup(group.id, name)} />
                {toggleButton(group.visible, ['Hide group', 'Show group'], [IconEye, IconEyeOff], false, () => onToggleGroup(group.id, 'visible'))}
                {toggleButton(group.locked, ['Unlock group', 'Lock group'], [IconLock, IconLockOpen], true, () => onToggleGroup(group.id, 'locked'))}
              </li>
            )
          }
          const { layer } = row
          const Icon = LAYER_ICONS[layer.kind]
          return (
            <li
              key={row.key}
              className={rowClass(row, i)}
              draggable
              onDragStart={startDrag('layer', layer.id, layer.name)}
              onDragOver={over(row)}
              onDrop={onDrop}
              onDragEnd={endDrag}
              title={layer.name}
              onContextMenu={(e) => {
                e.preventDefault()
                onContextMenu?.(e.clientX, e.clientY, layer.id)
              }}
              aria-selected={selectedIds.includes(layer.id)}
              onClick={(e) => clickRow(e, i)}
            >
              {layer.shape ? <ShapeIcon shape={layer.shape} w={layer.w} h={layer.h} flipX={layer.flipX} flipY={layer.flipY} /> : <Icon size={16} stroke={1.75} />}
              <EditableText
                className="layer-name"
                value={layer.name}
                trigger="dblclick"
                onCommit={(name) => onRenameLayer(layer.id, name)}
              />
              {toggleButton(layer.visible, ['Hide layer', 'Show layer'], [IconEye, IconEyeOff], false, () => onToggle(layer.id, 'visible'))}
              {toggleButton(layer.locked, ['Unlock layer', 'Lock layer'], [IconLock, IconLockOpen], true, () => onToggle(layer.id, 'locked'))}
            </li>
          )
        })}
        {/* Blank space below the rows: dropping here sends the layer to the very bottom, outside any group. */}
        <li className={rowClass('end', rows.length)} aria-hidden onDragOver={over('end')} onDrop={onDrop} />
      </ul>
      <div
        className={dragging ? 'sidebar-resizer dragging' : 'sidebar-resizer'}
        role="separator"
        aria-orientation="vertical"
        aria-valuemin={MIN_WIDTH}
        aria-valuemax={MAX_WIDTH}
        aria-valuenow={width}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onDoubleClick={() => setWidth(DEFAULT_WIDTH)}
        onKeyDown={onKeyDown}
      />
    </aside>
  )
}
