import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { act } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { makeLayer } from '../../test/helpers'
import { groupLayers } from '../../lib/groups'
import { createProject } from '../../lib/project'
import { makeShapeLayer } from '../../lib/shapes'
import { Sidebar } from '../Sidebar'

/** jsdom has no DragEvent, so clientY must be attached by hand. */
function dragOver(el: Element, clientY: number, dataTransfer: unknown) {
  const ev = createEvent.dragOver(el, { dataTransfer })
  Object.defineProperty(ev, 'clientY', { value: clientY })
  fireEvent(el, ev)
}

const setup = (selectedId: number | null = null) => {
  const layers = [
    makeLayer({ name: 'Top' }),
    makeLayer({ name: 'Mid', visible: false }),
    makeLayer({ name: 'Bottom', locked: true, kind: 'uv' }),
  ]
  const project = { ...createProject(64, 64, 'My Tex'), layers }
  const props = {
    onSelect: vi.fn(),
    onToggle: vi.fn(),
    onRenameLayer: vi.fn(),
    onRenameProject: vi.fn(),
    onToggleGroup: vi.fn(),
    onRenameGroup: vi.fn(),
    onMoveLayers: vi.fn(),
    onMoveGroup: vi.fn(),
  }
  render(<Sidebar project={project} selectedIds={[selectedId ?? layers[0].id]} {...props} />)
  return { layers, ...props }
}

describe('Sidebar', () => {
  it('lists project name and layers in order, marking the selected one', () => {
    const { layers } = setup(undefined)
    expect(screen.getByText('My Tex')).toBeInTheDocument()
    const rows = screen.getAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual(['Top', 'Mid', 'Bottom'])
    expect(rows[0]).toHaveAttribute('aria-selected', 'true')
    expect(rows[1]).toHaveAttribute('aria-selected', 'false')
    void layers
  })

  it('clicking a row selects it; clicking empty list space deselects', async () => {
    const { layers, onSelect } = setup()
    await userEvent.click(screen.getByText('Mid'))
    expect(onSelect).toHaveBeenCalledWith([layers[1].id], 'set')
    await userEvent.click(screen.getByRole('list'))
    expect(onSelect).toHaveBeenLastCalledWith([], 'set')
  })

  it('shift/ctrl/⌘-click toggles a row in the selection', () => {
    const { layers, onSelect } = setup()
    fireEvent.click(screen.getByText('Mid'), { shiftKey: true })
    expect(onSelect).toHaveBeenLastCalledWith([layers[1].id], 'toggle')
    fireEvent.click(screen.getByText('Bottom'), { ctrlKey: true })
    expect(onSelect).toHaveBeenLastCalledWith([layers[2].id], 'toggle')
    fireEvent.click(screen.getByText('Top'), { metaKey: true })
    expect(onSelect).toHaveBeenLastCalledWith([layers[0].id], 'toggle')
  })

  it('shift-click selects the whole range from the last clicked row', () => {
    const { layers, onSelect } = setup()
    fireEvent.click(screen.getByText('Top'))
    fireEvent.click(screen.getByText('Bottom'), { shiftKey: true })
    expect(onSelect).toHaveBeenLastCalledWith(layers.map((l) => l.id), 'set')
    // The anchor stays, so a second shift-click re-ranges from Top; direction doesn't matter.
    fireEvent.click(screen.getByText('Mid'), { shiftKey: true })
    expect(onSelect).toHaveBeenLastCalledWith([layers[0].id, layers[1].id], 'set')
    fireEvent.click(screen.getByText('Bottom'))
    fireEvent.click(screen.getByText('Top'), { shiftKey: true })
    expect(onSelect).toHaveBeenLastCalledWith(layers.map((l) => l.id), 'set')
  })

  it('marks every selected row', () => {
    const layers = [makeLayer({ name: 'One' }), makeLayer({ name: 'Two' }), makeLayer({ name: 'Three' })]
    const project = { ...createProject(64, 64, 'T'), layers }
    cleanup()
    render(<Sidebar project={project} selectedIds={[layers[0].id, layers[2].id]} onSelect={vi.fn()} onToggle={vi.fn()} onRenameLayer={vi.fn()} onRenameProject={vi.fn()} onToggleGroup={vi.fn()} onRenameGroup={vi.fn()} onMoveLayers={vi.fn()} onMoveGroup={vi.fn()} />)
    expect(screen.getAllByRole('listitem').map((r) => r.getAttribute('aria-selected'))).toEqual(['true', 'false', 'true'])
  })

  it('joins adjacent selected rows', () => {
    const layers = [makeLayer({ name: 'One' }), makeLayer({ name: 'Two' }), makeLayer({ name: 'Three' }), makeLayer({ name: 'Four' })]
    const project = { ...createProject(64, 64, 'T'), layers }
    cleanup()
    render(<Sidebar project={project} selectedIds={[layers[0].id, layers[1].id, layers[3].id]} onSelect={vi.fn()} onToggle={vi.fn()} onRenameLayer={vi.fn()} onRenameProject={vi.fn()} onToggleGroup={vi.fn()} onRenameGroup={vi.fn()} onMoveLayers={vi.fn()} onMoveGroup={vi.fn()} />)
    const rows = screen.getAllByRole('listitem')
    expect(rows[0]).toHaveClass('join-next')
    expect(rows[0]).not.toHaveClass('join-prev')
    expect(rows[1]).toHaveClass('join-prev')
    expect(rows[1]).not.toHaveClass('join-next')
    expect(rows[3]).not.toHaveClass('join-prev')
  })

  it('visibility and lock buttons reflect state and toggle without selecting', async () => {
    const { layers, onToggle, onSelect } = setup()
    expect(screen.getAllByRole('button', { name: 'Show layer' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Hide layer' })).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: 'Unlock layer' })).toHaveLength(1)
    await userEvent.click(screen.getByRole('button', { name: 'Show layer' }))
    expect(onToggle).toHaveBeenCalledWith(layers[1].id, 'visible')
    await userEvent.click(screen.getByRole('button', { name: 'Unlock layer' }))
    expect(onToggle).toHaveBeenCalledWith(layers[2].id, 'locked')
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('clicking the project title selects the project', async () => {
    const onSelectProject = vi.fn()
    const project = createProject(64, 64, 'My Tex')
    const { rerender } = render(<Sidebar project={project} selectedIds={[]} onSelect={vi.fn()} onToggle={vi.fn()} onRenameLayer={vi.fn()} onRenameProject={vi.fn()} onToggleGroup={vi.fn()} onRenameGroup={vi.fn()} onMoveLayers={vi.fn()} onMoveGroup={vi.fn()} onSelectProject={onSelectProject} />)
    await userEvent.click(screen.getByText('My Tex'))
    expect(onSelectProject).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(document.querySelector('.sidebar-title')).not.toHaveClass('selected')
    rerender(<Sidebar project={project} selectedIds={[]} projectSelected onSelect={vi.fn()} onToggle={vi.fn()} onRenameLayer={vi.fn()} onRenameProject={vi.fn()} onToggleGroup={vi.fn()} onRenameGroup={vi.fn()} onMoveLayers={vi.fn()} onMoveGroup={vi.fn()} onSelectProject={onSelectProject} />)
    expect(document.querySelector('.sidebar-title')).toHaveClass('selected')
  })

  it('double-click renames a layer; double-clicking the project name renames the project', async () => {
    const { layers, onRenameLayer, onRenameProject } = setup()
    await userEvent.dblClick(screen.getByText('Top'))
    await userEvent.type(screen.getByRole('textbox'), '2{Enter}')
    expect(onRenameLayer).toHaveBeenCalledWith(layers[0].id, 'Top2')
    await userEvent.dblClick(screen.getByText('My Tex'))
    await userEvent.type(screen.getByRole('textbox'), '!{Enter}')
    expect(onRenameProject).toHaveBeenCalledWith('My Tex!')
  })

  it('drag-reorders layers using the drop position relative to the row midpoint', () => {
    const { layers, onMoveLayers } = setup()
    const rows = screen.getAllByRole('listitem')
    rows[2].getBoundingClientRect = () => ({ top: 100, height: 20 }) as DOMRect
    const dt = { effectAllowed: '', setData: () => {} }
    fireEvent.dragStart(rows[0], { dataTransfer: dt })
    dragOver(rows[2], 118, dt) // lower half → after row 2
    expect(rows[2]).toHaveClass('drop-after')
    fireEvent.drop(rows[2], { dataTransfer: dt })
    expect(onMoveLayers).toHaveBeenCalledWith([layers[0].id], 3, null)
    expect(rows[0]).not.toHaveClass('dragging')
  })

  it('upper half of a row drops before it', () => {
    const { layers, onMoveLayers } = setup()
    const rows = screen.getAllByRole('listitem')
    rows[1].getBoundingClientRect = () => ({ top: 100, height: 20 }) as DOMRect
    const dt = { effectAllowed: '', setData: () => {} }
    fireEvent.dragStart(rows[2], { dataTransfer: dt })
    dragOver(rows[1], 101, dt)
    expect(rows[1]).toHaveClass('drop-before')
    fireEvent.drop(rows[1], { dataTransfer: dt })
    expect(onMoveLayers).toHaveBeenCalledWith([layers[2].id], 1, null)
  })

  it('width can be changed with the resizer keys (clamped) and reset by double-click', async () => {
    setup()
    const sep = screen.getByRole('separator')
    expect(sep).toHaveAttribute('aria-valuenow', '180')
    sep.focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(sep).toHaveAttribute('aria-valuenow', '190')
    await userEvent.keyboard('{ArrowLeft>20/}')
    expect(sep).toHaveAttribute('aria-valuenow', '140')
    await userEvent.dblClick(sep)
    expect(sep).toHaveAttribute('aria-valuenow', '180')
  })
})

describe('Sidebar groups', () => {
  /** top, [in1, in2], bottom — the group is closed. */
  const setupGroups = (selectedIds: number[] = []) => {
    const layers = ['top', 'in1', 'in2', 'bottom'].map((name) => makeLayer({ name }))
    const base = { ...createProject(64, 64, 'T'), layers }
    const project = groupLayers(base, [layers[1].id, layers[2].id])!.project
    const props = {
      onSelect: vi.fn(), onToggle: vi.fn(), onToggleGroup: vi.fn(), onRenameLayer: vi.fn(), onRenameGroup: vi.fn(),
      onRenameProject: vi.fn(), onMoveLayers: vi.fn(), onMoveGroup: vi.fn(), onGroupContextMenu: vi.fn(),
    }
    render(<Sidebar project={project} selectedIds={selectedIds} {...props} />)
    return { layers, project, gid: project.groups[0].id, ...props }
  }
  const rowEls = () => [...document.querySelectorAll('.layers .layer')] as HTMLElement[]
  const dt = { effectAllowed: '', setData: () => {}, types: [] as string[] }
  /** Drags over `el` at fraction `f` of its (20px) height, `x` from the left edge. */
  function over(el: HTMLElement, f: number, x = 100) {
    el.getBoundingClientRect = () => ({ top: 0, left: 0, height: 20 }) as DOMRect
    const ev = createEvent.dragOver(el, { dataTransfer: dt })
    Object.defineProperty(ev, 'clientY', { value: f * 20 })
    Object.defineProperty(ev, 'clientX', { value: x })
    fireEvent(el, ev)
  }

  it('groups are closed by default; the chevron opens them and indents the layers', async () => {
    setupGroups()
    expect(rowEls().map((r) => r.textContent)).toEqual(['top', 'Group', 'bottom'])
    await userEvent.click(screen.getByRole('button', { name: 'Expand group' }))
    expect(rowEls().map((r) => r.textContent)).toEqual(['top', 'Group', 'in1', 'in2', 'bottom'])
    expect(rowEls()[2]).toHaveClass('in-group')
    await userEvent.click(screen.getByRole('button', { name: 'Collapse group' }))
    expect(rowEls()).toHaveLength(3)
  })

  it('clicking a group selects its layers (⌘-click adds); it shows selected when all are', () => {
    const { layers, onSelect } = setupGroups()
    fireEvent.click(screen.getByText('Group'))
    expect(onSelect).toHaveBeenLastCalledWith([layers[1].id, layers[2].id], 'set')
    fireEvent.click(screen.getByText('Group'), { metaKey: true })
    expect(onSelect).toHaveBeenLastCalledWith([layers[1].id, layers[2].id], 'add')
  })

  it('shows the group row selected only when all its layers are', () => {
    const layers = ['x', 'y'].map((name) => makeLayer({ name }))
    const project = groupLayers({ ...createProject(), layers }, layers.map((l) => l.id))!.project
    const noop = { onSelect: vi.fn(), onToggle: vi.fn(), onToggleGroup: vi.fn(), onRenameLayer: vi.fn(), onRenameGroup: vi.fn(), onRenameProject: vi.fn(), onMoveLayers: vi.fn(), onMoveGroup: vi.fn() }
    const { rerender } = render(<Sidebar project={project} selectedIds={[layers[0].id]} {...noop} />)
    expect(rowEls()[0]).toHaveAttribute('aria-selected', 'false')
    rerender(<Sidebar project={project} selectedIds={layers.map((l) => l.id)} {...noop} />)
    expect(rowEls()[0]).toHaveAttribute('aria-selected', 'true')
  })

  it('group visibility/lock buttons and double-click rename', async () => {
    const { gid, onToggleGroup, onRenameGroup } = setupGroups()
    await userEvent.click(screen.getByRole('button', { name: 'Hide group' }))
    expect(onToggleGroup).toHaveBeenLastCalledWith(gid, 'visible')
    await userEvent.click(screen.getByRole('button', { name: 'Lock group' }))
    expect(onToggleGroup).toHaveBeenLastCalledWith(gid, 'locked')
    fireEvent.doubleClick(screen.getByText('Group'))
    await userEvent.keyboard('{Control>}a{/Control}Walls{Enter}')
    expect(onRenameGroup).toHaveBeenCalledWith(gid, 'Walls')
  })

  it('right-clicking a group asks for its menu', () => {
    const { gid, onGroupContextMenu } = setupGroups()
    fireEvent.contextMenu(screen.getByText('Group'), { clientX: 5, clientY: 6 })
    expect(onGroupContextMenu).toHaveBeenCalledWith(5, 6, gid)
  })

  it('dropping on the middle of a closed group puts the layer in it (first) and opens it', () => {
    const { layers, gid, onMoveLayers } = setupGroups()
    const [top, group] = rowEls()
    fireEvent.dragStart(top, { dataTransfer: dt })
    over(group, 0.5)
    expect(group).toHaveClass('drop-into')
    fireEvent.drop(group, { dataTransfer: dt })
    expect(onMoveLayers).toHaveBeenCalledWith([layers[0].id], 1, gid)
    expect(rowEls().map((r) => r.textContent)).toEqual(['top', 'Group', 'in1', 'in2', 'bottom'])
  })

  it('dragging one of several selected rows carries the whole selection', () => {
    const ids: number[] = []
    const layers = ['a', 'b', 'c'].map((name) => makeLayer({ name }))
    ids.push(layers[0].id, layers[1].id)
    const onMoveLayers = vi.fn()
    render(<Sidebar project={{ ...createProject(), layers }} selectedIds={ids} onSelect={vi.fn()} onToggle={vi.fn()} onToggleGroup={vi.fn()} onRenameLayer={vi.fn()} onRenameGroup={vi.fn()} onRenameProject={vi.fn()} onMoveLayers={onMoveLayers} onMoveGroup={vi.fn()} />)
    const [a, b, c] = rowEls()
    fireEvent.dragStart(b, { dataTransfer: dt })
    expect(a).toHaveClass('dragging')
    expect(b).toHaveClass('dragging')
    expect(c).not.toHaveClass('dragging')
    over(c, 0.9)
    fireEvent.drop(c, { dataTransfer: dt })
    expect(onMoveLayers).toHaveBeenCalledWith(ids, 3, null)
  })

  it('dragging an unselected row moves only that row', () => {
    const { layers, onMoveLayers } = setupGroups([])
    const [top, , bottom] = rowEls()
    fireEvent.dragStart(bottom, { dataTransfer: dt })
    over(top, 0.1)
    fireEvent.drop(top, { dataTransfer: dt })
    expect(onMoveLayers).toHaveBeenCalledWith([layers[3].id], 0, null)
  })

  it('the edges of a closed group drop beside it, outside', () => {
    const { layers, onMoveLayers } = setupGroups()
    const [top, group] = rowEls()
    fireEvent.dragStart(top, { dataTransfer: dt })
    over(group, 0.1)
    expect(group).toHaveClass('drop-before')
    over(group, 0.9)
    expect(group).toHaveClass('drop-after')
    fireEvent.drop(group, { dataTransfer: dt })
    expect(onMoveLayers).toHaveBeenCalledWith([layers[0].id], 3, null)
  })

  it('hovering a closed group while dragging opens it after a moment', () => {
    vi.useFakeTimers()
    try {
      setupGroups()
      const [top, group] = rowEls()
      fireEvent.dragStart(top, { dataTransfer: dt })
      over(group, 0.5)
      expect(rowEls()).toHaveLength(3)
      act(() => void vi.advanceTimersByTime(700))
      expect(rowEls().map((r) => r.textContent)).toEqual(['top', 'Group', 'in1', 'in2', 'bottom'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('moving off the group before the delay cancels the auto-open', () => {
    vi.useFakeTimers()
    try {
      setupGroups()
      const [top, group, bottom] = rowEls()
      fireEvent.dragStart(top, { dataTransfer: dt })
      over(group, 0.5)
      over(bottom, 0.5)
      act(() => void vi.advanceTimersByTime(1000))
      expect(rowEls()).toHaveLength(3)
    } finally {
      vi.useRealTimers()
    }
  })

  it('inside an open group, drops land in the group; left of the indent after the last one leaves it', async () => {
    const { layers, gid, onMoveLayers } = setupGroups()
    await userEvent.click(screen.getByRole('button', { name: 'Expand group' }))
    const [top, , in1, in2] = rowEls()
    fireEvent.dragStart(top, { dataTransfer: dt })
    over(in1, 0.2)
    fireEvent.drop(in1, { dataTransfer: dt })
    expect(onMoveLayers).toHaveBeenLastCalledWith([layers[0].id], 1, gid)
    fireEvent.dragStart(in1, { dataTransfer: dt })
    over(in2, 0.8, 100)
    expect(in2).toHaveClass('drop-after')
    fireEvent.drop(in2, { dataTransfer: dt })
    expect(onMoveLayers).toHaveBeenLastCalledWith([layers[1].id], 3, gid)
    fireEvent.dragStart(in1, { dataTransfer: dt })
    over(in2, 0.8, 4)
    fireEvent.drop(in2, { dataTransfer: dt })
    expect(onMoveLayers).toHaveBeenLastCalledWith([layers[1].id], 3, null)
  })

  it('the bottom half of an open group header drops as first in the group; the top half above it', async () => {
    const { layers, gid, onMoveLayers } = setupGroups()
    await userEvent.click(screen.getByRole('button', { name: 'Expand group' }))
    const [top, group] = rowEls()
    fireEvent.dragStart(top, { dataTransfer: dt })
    over(group, 0.8)
    fireEvent.drop(group, { dataTransfer: dt })
    expect(onMoveLayers).toHaveBeenLastCalledWith([layers[0].id], 1, gid)
    fireEvent.dragStart(top, { dataTransfer: dt })
    over(group, 0.2)
    fireEvent.drop(group, { dataTransfer: dt })
    expect(onMoveLayers).toHaveBeenLastCalledWith([layers[0].id], 1, null)
  })

  it('dropping in the blank space below the list sends the layer to the bottom, outside groups', () => {
    const { layers, onMoveLayers } = setupGroups()
    const end = document.querySelector('.layers-end') as HTMLElement
    fireEvent.dragStart(rowEls()[0], { dataTransfer: dt })
    over(end, 0.5)
    fireEvent.drop(end, { dataTransfer: dt })
    expect(onMoveLayers).toHaveBeenCalledWith([layers[0].id], 4, null)
  })

  it('dragging a group moves it as a block, never into another group, and not onto itself', async () => {
    const { gid, layers, onMoveGroup, onMoveLayers } = setupGroups()
    const [, group, bottom] = rowEls()
    fireEvent.dragStart(group, { dataTransfer: dt })
    over(bottom, 0.8)
    fireEvent.drop(bottom, { dataTransfer: dt })
    expect(onMoveGroup).toHaveBeenLastCalledWith(gid, 4)
    fireEvent.dragStart(group, { dataTransfer: dt })
    over(rowEls()[0], 0.2)
    fireEvent.drop(rowEls()[0], { dataTransfer: dt })
    expect(onMoveGroup).toHaveBeenLastCalledWith(gid, 0)
    fireEvent.dragStart(group, { dataTransfer: dt })
    over(group, 0.5)
    expect(group).not.toHaveClass('drop-before')
    expect(group).not.toHaveClass('drop-after')
    expect(onMoveLayers).not.toHaveBeenCalled()
    void layers
  })
})

describe('Sidebar shape icons', () => {
  const rows = (layers: ReturnType<typeof makeLayer>[]) => {
    const project = { ...createProject(64, 64), layers }
    render(<Sidebar project={project} selectedIds={[]} onSelect={vi.fn()} onToggle={vi.fn()} onRenameLayer={vi.fn()} onRenameProject={vi.fn()} onToggleGroup={vi.fn()} onRenameGroup={vi.fn()} onMoveLayers={vi.fn()} onMoveGroup={vi.fn()} />)
    return screen.getAllByRole('listitem')
  }

  it('shape layers show a canvas preview of the shape instead of a generic icon', () => {
    const [shape, image] = rows([makeShapeLayer('star', 0, 0, 20, 20), makeLayer({ name: 'Img' })])
    expect(shape.querySelector('canvas.shape-icon')).not.toBeNull()
    expect(shape.querySelector(':scope > svg')).toBeNull()
    expect(image.querySelector('canvas.shape-icon')).toBeNull()
    expect(image.querySelector(':scope > svg')).not.toBeNull()
  })

  it('draws the preview with the default fill and border, ignoring the layer\'s own colour and effects', () => {
    const l = makeShapeLayer('rectangle', 0, 0, 40, 20)
    l.shape = { ...l.shape!, fill: '#ff0000' }
    const [row] = rows([l])
    const canvas = row.querySelector('canvas.shape-icon') as HTMLCanvasElement
    const styles = new Set(
      (canvas.getContext('2d') as unknown as { __getEvents(): { type: string; props: { value?: unknown } }[] }).__getEvents()
        .filter((e) => e.type === 'fillStyle' || e.type === 'strokeStyle')
        .map((e) => String(e.props.value).toLowerCase()),
    )
    expect(styles.has('#d8d8d8')).toBe(true)
    expect(styles.has('#979797')).toBe(true)
    expect(styles.has('#ff0000')).toBe(false)
  })
})
