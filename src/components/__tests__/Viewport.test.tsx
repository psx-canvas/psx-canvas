import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeLayer } from '../../test/helpers'
import { lineEndpoints, type Layer } from '../../lib/layers'
import { makeEffect, withCrop } from '../../lib/effects'
import { createProject } from '../../lib/project'
import { addStop, makeGradient, moveStop } from '../../lib/gradient'
import { makeShapeLayer } from '../../lib/shapes'
import { makeTextLayer } from '../../lib/textLayer'
import { Viewport } from '../Viewport'

beforeEach(() => {
  // 800×600 viewport; the texture canvas sits at the origin at 1:1 so client coords == texture coords.
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  HTMLCanvasElement.prototype.getBoundingClientRect = function () {
    return { left: 0, top: 0, width: this.width, height: this.height, right: this.width, bottom: this.height } as DOMRect
  }
})

function setup(layers: Layer[], over: Partial<Parameters<typeof Viewport>[0]> = {}) {
  const project = { ...createProject(100, 100, 'Tex'), layers }
  const props = {
    onPlaceText: vi.fn(),
    onEditText: vi.fn(),
    onTextChange: vi.fn(),
    onTextEnd: vi.fn(),
    onSelect: vi.fn(),
    onDragStart: vi.fn(),
    onDragLayer: vi.fn(),
    onDragEnd: vi.fn(),
  }
  const base = {
    project,
    selectedIds: [],
    keepProportions: true,
    selectAllOnEdit: false,
    editingId: null,
    textTool: false,
    showRulers: true,
    showGrid: true,
    theme: 'dark',
    ...props,
    ...over,
  }
  const utils = render(<Viewport {...base} />)
  const viewport = utils.container.querySelector('.viewport') as HTMLElement
  return { ...utils, ...props, viewport, project, rerender: (o: Partial<typeof base>) => utils.rerender(<Viewport {...base} {...o} />) }
}

const zoomText = () => document.querySelector('.zoom')!.textContent

describe('Viewport with a cropped layer', () => {
  it('the selection outline hugs the kept area, not the whole picture', () => {
    const l = makeLayer({ x: 10, y: 20, w: 40, h: 20, effects: withCrop([], { x: 0.5, y: 0, w: 0.5, h: 1 }) })
    const { container } = setup([l], { selectedIds: [l.id] })
    const outline = container.querySelector('.selection-outline') as HTMLElement
    const zoom = Number(zoomText()!.replace('%', '')) / 100
    expect(parseFloat(outline.style.width)).toBeCloseTo(20 * zoom)
    expect(parseFloat(outline.style.height)).toBeCloseTo(20 * zoom)
  })
  it('clicking where the picture is cut away does not pick the layer', () => {
    const l = makeLayer({ x: 0, y: 0, w: 40, h: 20, effects: withCrop([], { x: 0.5, y: 0, w: 0.5, h: 1 }) })
    const { viewport, onSelect } = setup([l])
    const c = document.querySelector('canvas') as HTMLCanvasElement
    const r = c.getBoundingClientRect()
    expect(r.width).toBeGreaterThan(0)
    // Pointer at texture (10, 10) → inside the picture's box but in the cropped-away half.
    const z = Number(zoomText()!.replace('%', '')) / 100
    fireEvent.pointerDown(viewport, { button: 0, clientX: 10, clientY: 10, pointerId: 1 })
    expect(onSelect).toHaveBeenCalledWith([], 'set')
    expect(z).toBeGreaterThan(0)
  })
})

describe('Viewport zoom', () => {
  it('fits the texture on mount using an integer zoom', () => {
    setup([])
    expect(zoomText()).toBe('500%') // min(752/100, 552/100) = 5.52 → 5
  })

  it('smooths the preview only when zoomed out', () => {
    setup([])
    const texture = document.querySelector('.texture')!
    expect(texture).not.toHaveClass('smooth')
    fireEvent.wheel(document.querySelector('.viewport')!, { deltaY: 100000, ctrlKey: true })
    expect(texture).toHaveClass('smooth')
    fireEvent.click(screen.getByRole('button', { name: '100%' }))
    expect(texture).not.toHaveClass('smooth')
  })

  it('keeps the preview raw when zoomed out with smoothing turned off', () => {
    setup([], { smoothZoomedOut: false })
    fireEvent.wheel(document.querySelector('.viewport')!, { deltaY: 100000, ctrlKey: true })
    expect(document.querySelector('.texture')).not.toHaveClass('smooth')
  })

  it('zoom buttons, Fit and 100% work', () => {
    setup([])
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
    expect(zoomText()).toBe('625%')
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }))
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }))
    expect(zoomText()).toBe('400%')
    fireEvent.click(screen.getByRole('button', { name: '100%' }))
    expect(zoomText()).toBe('100%')
    fireEvent.click(screen.getByRole('button', { name: 'Fit' }))
    expect(zoomText()).toBe('500%')
  })

  it('keyboard: + - 0 (1 is left to the Toolbox)', () => {
    setup([])
    fireEvent.keyDown(window, { key: '1' })
    expect(zoomText()).toBe('500%')
    fireEvent.click(screen.getByRole('button', { name: '100%' }))
    fireEvent.keyDown(window, { key: '+' })
    expect(zoomText()).toBe('125%')
    fireEvent.keyDown(window, { key: '-' })
    expect(zoomText()).toBe('100%')
    fireEvent.keyDown(window, { key: '0' })
    expect(zoomText()).toBe('500%')
  })

  it('ignores shortcuts typed into inputs', () => {
    setup([])
    const input = document.createElement('input')
    document.body.append(input)
    fireEvent.keyDown(input, { key: '0' })
    expect(zoomText()).toBe('500%')
    input.remove()
  })

  it('ctrl+wheel zooms (and is clamped by min/max)', () => {
    const { viewport } = setup([])
    fireEvent.wheel(viewport, { deltaY: -100, ctrlKey: true, clientX: 0, clientY: 0 })
    expect(parseInt(zoomText()!)).toBeGreaterThan(500)
    for (let i = 0; i < 30; i++) fireEvent.wheel(viewport, { deltaY: 1000, ctrlKey: true })
    expect(zoomText()).toBe('5%')
  })

  it('shows the texture size and project name', () => {
    setup([])
    expect(screen.getByText('100×100')).toBeInTheDocument()
    expect(screen.getByText('Tex')).toBeInTheDocument()
  })
})

describe('Viewport selection & dragging', () => {
  const a = makeLayer({ name: 'A', x: 0, y: 0, w: 50, h: 50 })
  const b = makeLayer({ name: 'B', x: 25, y: 25, w: 50, h: 50 }) // overlaps A


  it('clicking selects the topmost layer under the pointer (layers are top-first)', () => {
    const { viewport, onSelect } = setup([b, a])
    fireEvent.click(screen.getByRole('button', { name: '100%' }))
    // At 1:1... texture coords come from the canvas rect (width 100) so clientX == texture x.
    fireEvent.pointerDown(viewport, { button: 0, clientX: 30, clientY: 30 })
    expect(onSelect).toHaveBeenCalledWith([b.id], 'set')
    fireEvent.pointerDown(viewport, { button: 0, clientX: 5, clientY: 5 })
    expect(onSelect).toHaveBeenLastCalledWith([a.id], 'set')
  })

  it('clicking empty space deselects', () => {
    const { viewport, onSelect } = setup([a])
    fireEvent.pointerDown(viewport, { button: 0, clientX: 90, clientY: 90 })
    expect(onSelect).toHaveBeenCalledWith([], 'set')
  })

  it('hidden and locked layers are ignored by clicks', () => {
    const hidden = makeLayer({ x: 0, y: 0, w: 100, h: 100, visible: false })
    const locked = makeLayer({ x: 0, y: 0, w: 100, h: 100, locked: true })
    const { viewport, onSelect } = setup([locked, hidden])
    fireEvent.pointerDown(viewport, { button: 0, clientX: 10, clientY: 10 })
    expect(onSelect).toHaveBeenCalledWith([], 'set')
  })

  it('dragging a layer moves it by the zoomed delta and reports one gesture', () => {
    const { viewport, onDragStart, onDragLayer, onDragEnd } = setup([a])
    fireEvent.click(screen.getByRole('button', { name: '100%' })) // zoom 1
    fireEvent.pointerDown(viewport, { button: 0, clientX: 10, clientY: 10 })
    expect(onDragStart).toHaveBeenCalled()
    fireEvent.pointerMove(viewport, { clientX: 25, clientY: 20 })
    expect(onDragLayer).toHaveBeenLastCalledWith(a.id, { x: 15, y: 10 })
    fireEvent.pointerUp(viewport)
    expect(onDragEnd).toHaveBeenCalledWith(true)
  })

  it('a click without movement ends the gesture as not moved', () => {
    const { viewport, onDragEnd, onDragLayer } = setup([a])
    fireEvent.pointerDown(viewport, { button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(viewport)
    expect(onDragLayer).not.toHaveBeenCalled()
    expect(onDragEnd).toHaveBeenCalledWith(false)
  })

  it('middle-button drag pans without touching layers', () => {
    const { viewport, onSelect, onDragLayer } = setup([a])
    fireEvent.pointerDown(viewport, { button: 1, clientX: 10, clientY: 10 })
    expect(viewport).toHaveClass('panning')
    fireEvent.pointerMove(viewport, { clientX: 40, clientY: 40 })
    fireEvent.pointerUp(viewport)
    expect(viewport).not.toHaveClass('panning')
    expect(onSelect).not.toHaveBeenCalled()
    expect(onDragLayer).not.toHaveBeenCalled()
  })

  it('space + left drag pans', () => {
    const { viewport, onSelect } = setup([a])
    fireEvent.keyDown(window, { code: 'Space', key: ' ' })
    fireEvent.pointerDown(viewport, { button: 0, clientX: 10, clientY: 10 })
    expect(viewport).toHaveClass('panning')
    fireEvent.pointerUp(viewport)
    fireEvent.keyUp(window, { code: 'Space', key: ' ' })
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('shows the cursor texel coordinates in the status bar', () => {
    const { viewport } = setup([])
    expect(screen.getByText('–')).toBeInTheDocument()
    fireEvent.pointerMove(viewport, { clientX: 12.7, clientY: 3.2 })
    expect(screen.getByText('12, 3')).toBeInTheDocument()
    fireEvent.pointerLeave(viewport)
    expect(screen.getByText('–')).toBeInTheDocument()
  })
})

describe('Viewport selection chrome', () => {
  const a = makeLayer({ x: 10, y: 10, w: 30, h: 30 })

  it('selected unlocked layers get 4 corner handles (no edge-midpoint ones) and 4 edge hit areas', () => {
    const { container } = setup([a], { selectedIds: [a.id] })
    expect(container.querySelectorAll('.handle')).toHaveLength(4)
    expect(container.querySelectorAll('.edge-hit')).toHaveLength(4)
  })

  it('locked or hidden layers show an outline but no handles', () => {
    const { container, rerender } = setup([{ ...a, locked: true }], { selectedIds: [a.id] })
    expect(container.querySelector('.selection-outline')).toBeTruthy()
    expect(container.querySelectorAll('.handle')).toHaveLength(0)
    rerender({ project: { ...createProject(100, 100), layers: [{ ...a, visible: false }] } })
    expect(container.querySelectorAll('.handle')).toHaveLength(0)
  })

  it('dragging a corner handle resizes with resizeLayer maths', () => {
    const { container, onDragStart, onDragLayer, onDragEnd } = setup([a], { selectedIds: [a.id], keepProportions: false })
    const handle = container.querySelectorAll('.handle')[3] // bottom-right
    fireEvent.pointerDown(handle, { button: 0, clientX: 40, clientY: 40 })
    expect(onDragStart).toHaveBeenCalled()
    fireEvent.pointerMove(container.querySelector('.viewport')!, { clientX: 60, clientY: 50 })
    expect(onDragLayer).toHaveBeenLastCalledWith(a.id, { x: 10, y: 10, w: 50, h: 40 })
    fireEvent.pointerUp(container.querySelector('.viewport')!)
    expect(onDragEnd).toHaveBeenCalledWith(true)
  })

  it('stretches the old effect result while resizing and recomputes once on release', () => {
    const fx = makeLayer({ x: 10, y: 10, w: 30, h: 30, effects: [makeEffect('border')] })
    const { container, rerender, project } = setup([fx], { selectedIds: [fx.id], keepProportions: false })
    const canvasesCreated = (fn: () => void) => {
      const spy = vi.spyOn(document, 'createElement')
      fn()
      const n = spy.mock.calls.filter(([t]) => t === 'canvas').length
      spy.mockRestore()
      return n
    }
    const resized = (w: number) => ({ project: { ...project, layers: [{ ...fx, w, h: w }] } })
    fireEvent.pointerDown(container.querySelectorAll('.handle')[3], { button: 0, clientX: 40, clientY: 40 })
    expect(canvasesCreated(() => rerender(resized(40)))).toBe(0)
    expect(canvasesCreated(() => rerender(resized(55)))).toBe(0)
    expect(canvasesCreated(() => fireEvent.pointerUp(container.querySelector('.viewport')!))).toBeGreaterThan(0)
  })

  it('shift inverts keep-proportions while resizing', () => {
    const { container, onDragLayer } = setup([a], { selectedIds: [a.id], keepProportions: true })
    const handle = container.querySelectorAll('.handle')[3]
    fireEvent.pointerDown(handle, { button: 0, clientX: 40, clientY: 40 })
    fireEvent.pointerMove(container.querySelector('.viewport')!, { clientX: 60, clientY: 50, shiftKey: true })
    expect(onDragLayer).toHaveBeenLastCalledWith(a.id, { x: 10, y: 10, w: 50, h: 40 })
  })

  it('hides handles while a text layer is being edited', () => {
    const t = makeTextLayer(10, 10)
    const { container } = setup([t], { selectedIds: [t.id], editingId: t.id })
    expect(container.querySelectorAll('.handle')).toHaveLength(0)
    expect(container.querySelector('textarea')).toBeTruthy()
  })

  it('rulers follow their toggle', () => {
    const { container, rerender } = setup([], { showRulers: false })
    expect(container.querySelector('.ruler')).toBeNull()
    rerender({ showRulers: true })
    expect(container.querySelectorAll('.ruler')).toHaveLength(2)
  })

  it('pixel grid only appears when enabled and zoomed in past the threshold', () => {
    const { container, rerender } = setup([], { showGrid: true })
    expect(container.querySelector('.pixel-grid')).toBeNull() // 500% < 600%
    fireEvent.keyDown(window, { key: '+' })
    expect(container.querySelector('.pixel-grid')).toBeTruthy()
    rerender({ showGrid: false })
    expect(container.querySelector('.pixel-grid')).toBeNull()
  })
})

describe('Viewport text tool', () => {
  it('places text at the rounded texture position when the text tool is active', () => {
    const { viewport, onPlaceText, onSelect } = setup([], { textTool: true })
    fireEvent.pointerDown(viewport, { button: 0, clientX: 20.4, clientY: 30.6 })
    expect(onPlaceText).toHaveBeenCalledWith(20, 31)
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('double-clicking the selected text layer edits it; other layers do not', () => {
    const t = { ...makeTextLayer(10, 10), w: 40, h: 20 }
    const img = makeLayer({ x: 50, y: 50, w: 40, h: 40 })
    const { viewport, onEditText } = setup([t, img], { selectedIds: [t.id] })
    fireEvent.doubleClick(viewport, { clientX: 20, clientY: 15 })
    expect(onEditText).toHaveBeenCalledWith(t.id)
    onEditText.mockClear()
    fireEvent.doubleClick(viewport, { clientX: 90, clientY: 90 }) // outside the text layer
    expect(onEditText).not.toHaveBeenCalled()
  })

  it('locked text layers cannot be edited', () => {
    const t = { ...makeTextLayer(10, 10), w: 40, h: 20, locked: true }
    const { viewport, onEditText } = setup([t], { selectedIds: [t.id] })
    fireEvent.doubleClick(viewport, { clientX: 20, clientY: 15 })
    expect(onEditText).not.toHaveBeenCalled()
  })

  it('composites visible layers bottom-to-top, skipping hidden and the layer being edited', () => {
    const top = makeLayer({ name: 'top' })
    const bottom = makeLayer({ name: 'bottom' })
    const hidden = makeLayer({ visible: false })
    const drawn: HTMLCanvasElement[] = []
    vi.spyOn(CanvasRenderingContext2D.prototype, 'drawImage').mockImplementation((img) => void drawn.push(img as HTMLCanvasElement))
    setup([top, hidden, bottom])
    expect(drawn).toEqual([bottom.canvas, top.canvas])
  })
})

describe('Viewport selection rectangle', () => {
  const a = makeLayer({ name: 'A', x: 0, y: 0, w: 20, h: 20 })
  const b = makeLayer({ name: 'B', x: 40, y: 0, w: 20, h: 20 })
  const far = makeLayer({ name: 'Far', x: 80, y: 80, w: 15, h: 15 })
  const locked = makeLayer({ name: 'Locked', x: 20, y: 40, w: 20, h: 20, locked: true })
  const hidden = makeLayer({ name: 'Hidden', x: 40, y: 40, w: 20, h: 20, visible: false })
  const all = [a, b, far, locked, hidden]


  const sweep = (viewport: HTMLElement, from: [number, number], to: [number, number], init: object = {}) => {
    fireEvent.pointerDown(viewport, { button: 0, clientX: from[0], clientY: from[1], ...init })
    fireEvent.pointerMove(viewport, { clientX: to[0], clientY: to[1], ...init })
  }

  it('dragging across empty space draws a grey rectangle and selects what it touches on release', () => {
    const { viewport, onSelect, onDragStart, container } = setup(all)
    sweep(viewport, [30, 70], [50, 5]) // touches B only (A ends at x=20, locked/hidden are skipped)
    expect(container.querySelector('.marquee')).not.toBeNull()
    expect(onDragStart).not.toHaveBeenCalled()
    fireEvent.pointerUp(viewport)
    expect(onSelect).toHaveBeenLastCalledWith([b.id], 'set')
    expect(container.querySelector('.marquee')).toBeNull()
  })

  it('catches every unlocked, visible layer it touches, even partly', () => {
    const { viewport, onSelect } = setup(all)
    sweep(viewport, [98, 98], [10, 10])
    fireEvent.pointerUp(viewport)
    expect(onSelect).toHaveBeenLastCalledWith([a.id, b.id, far.id], 'set')
  })

  it('previews the layers it will select while dragging', () => {
    const { viewport, container } = setup(all)
    sweep(viewport, [30, 70], [50, 5])
    expect(container.querySelectorAll('.selection-outline.hover')).toHaveLength(1)
  })

  it('shift-dragging adds to the selection instead of replacing it', () => {
    const { viewport, onSelect } = setup(all, { selectedIds: [a.id] })
    sweep(viewport, [30, 70], [50, 5], { shiftKey: true })
    fireEvent.pointerUp(viewport)
    expect(onSelect).toHaveBeenCalledTimes(1) // shift never clears on press
    expect(onSelect).toHaveBeenLastCalledWith([b.id], 'add')
  })

  it('a plain click on empty space just clears; a tiny wobble is not a rectangle', () => {
    const { viewport, onSelect, container } = setup(all)
    sweep(viewport, [70, 50], [71, 51])
    expect(container.querySelector('.marquee')).toBeNull()
    fireEvent.pointerUp(viewport)
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith([], 'set')
  })

  it('a rectangle that touches nothing clears the selection', () => {
    const { viewport, onSelect } = setup(all)
    sweep(viewport, [70, 50], [90, 70])
    fireEvent.pointerUp(viewport)
    expect(onSelect).toHaveBeenLastCalledWith([], 'set')
  })

  it('does not start with the text tool or while panning', () => {
    const { viewport, container } = setup(all, { textTool: true })
    sweep(viewport, [30, 70], [50, 5])
    expect(container.querySelector('.marquee')).toBeNull()
  })
})

describe('Viewport multi-selection', () => {
  const a = makeLayer({ name: 'A', x: 0, y: 0, w: 20, h: 20 })
  const b = makeLayer({ name: 'B', x: 40, y: 0, w: 20, h: 20 })
  const lockedSel = makeLayer({ name: 'L', x: 0, y: 40, w: 20, h: 20, locked: true })


  it('shift-click toggles a layer and does not start a drag', () => {
    const { viewport, onSelect, onDragStart } = setup([a, b])
    fireEvent.pointerDown(viewport, { button: 0, clientX: 45, clientY: 5, shiftKey: true })
    expect(onSelect).toHaveBeenCalledWith([b.id], 'toggle')
    expect(onDragStart).not.toHaveBeenCalled()
  })

  it('outlines every selected layer but only offers resize handles for a single one', () => {
    const { container, rerender } = setup([a, b], { selectedIds: [a.id, b.id] })
    expect(container.querySelectorAll('.selection-outline')).toHaveLength(2)
    expect(container.querySelectorAll('.handle')).toHaveLength(0)
    rerender({ selectedIds: [a.id] })
    expect(container.querySelectorAll('.handle')).toHaveLength(4)
  })

  it('dragging one selected layer moves the whole selection (skipping locked ones) as one gesture', () => {
    const { viewport, onDragLayer, onDragEnd, onDragStart } = setup([a, b, lockedSel], { selectedIds: [a.id, b.id, lockedSel.id] })
    fireEvent.click(screen.getByRole('button', { name: '100%' })) // zoom 1
    fireEvent.pointerDown(viewport, { button: 0, clientX: 5, clientY: 5 })
    expect(onDragStart).toHaveBeenCalledTimes(1)
    fireEvent.pointerMove(viewport, { altKey: true, clientX: 15, clientY: 8 })
    expect(onDragLayer).toHaveBeenCalledWith(a.id, { x: 10, y: 3 })
    expect(onDragLayer).toHaveBeenCalledWith(b.id, { x: 50, y: 3 })
    expect(onDragLayer).not.toHaveBeenCalledWith(lockedSel.id, expect.anything())
    fireEvent.pointerUp(viewport)
    expect(onDragEnd).toHaveBeenCalledWith(true)
  })

  it('dragging an unselected layer selects just it', () => {
    const { viewport, onSelect, onDragLayer } = setup([a, b], { selectedIds: [a.id] })
    fireEvent.pointerDown(viewport, { button: 0, clientX: 45, clientY: 5 })
    expect(onSelect).toHaveBeenCalledWith([b.id], 'set')
    fireEvent.pointerMove(viewport, { clientX: 55, clientY: 5 })
    expect(onDragLayer).toHaveBeenCalledTimes(1)
  })

  it('clicking a selected layer inside a multi-selection narrows to it on release', () => {
    const { viewport, onSelect } = setup([a, b], { selectedIds: [a.id, b.id] })
    fireEvent.pointerDown(viewport, { button: 0, clientX: 5, clientY: 5 })
    expect(onSelect).not.toHaveBeenCalled() // the group may still be dragged
    fireEvent.pointerUp(viewport)
    expect(onSelect).toHaveBeenCalledWith([a.id], 'set')
  })

  it('double-click edits text only when it is the sole selection', () => {
    const t = { ...makeTextLayer(10, 10), w: 40, h: 20 }
    const { viewport, onEditText } = setup([t, a], { selectedIds: [t.id, a.id] })
    fireEvent.doubleClick(viewport, { clientX: 20, clientY: 15 })
    expect(onEditText).not.toHaveBeenCalled()
  })
})

describe('Viewport snapping', () => {
  const guides = () => screen.queryAllByTestId('snap-guide')

  it('snaps a dragged layer to the canvas edge and shows a guide', () => {
    const a = makeLayer({ x: 20, y: 20, w: 10, h: 10 })
    const { viewport, onDragLayer } = setup([a])
    fireEvent.click(screen.getByRole('button', { name: '100%' }))
    fireEvent.pointerDown(viewport, { button: 0, clientX: 25, clientY: 25 })
    fireEvent.pointerMove(viewport, { clientX: 25 - 18, clientY: 25 - 10 }) // left edge lands on x=2
    expect(onDragLayer).toHaveBeenLastCalledWith(a.id, { x: 0, y: 10 })
    expect(guides()).toHaveLength(1)
    fireEvent.pointerUp(viewport)
    expect(guides()).toHaveLength(0)
  })

  it('snaps to a repeated spacing and labels the distances, clearing them on release', () => {
    const top = makeLayer({ x: 40, y: 0, w: 10, h: 10 })
    const mid = makeLayer({ x: 40, y: 20, w: 10, h: 10 })
    const m = makeLayer({ x: 40, y: 60, w: 10, h: 10 })
    const { viewport, onDragLayer } = setup([top, mid, m])
    fireEvent.click(screen.getByRole('button', { name: '100%' }))
    fireEvent.pointerDown(viewport, { button: 0, clientX: 45, clientY: 65 })
    fireEvent.pointerMove(viewport, { clientX: 45, clientY: 65 - 19 }) // top lands on 41, pattern wants 40
    expect(onDragLayer).toHaveBeenLastCalledWith(m.id, { x: 40, y: 40 })
    const labels = screen.getAllByTestId('snap-gap').map((g) => g.textContent)
    expect(labels).toEqual(['10', '10'])
    fireEvent.pointerUp(viewport)
    expect(screen.queryAllByTestId('snap-gap')).toHaveLength(0)
  })

  it('keeps moving past the snap, and Alt bypasses it', () => {
    const a = makeLayer({ x: 20, y: 20, w: 10, h: 10 })
    const { viewport, onDragLayer } = setup([a])
    fireEvent.click(screen.getByRole('button', { name: '100%' }))
    fireEvent.pointerDown(viewport, { button: 0, clientX: 25, clientY: 25 })
    fireEvent.pointerMove(viewport, { clientX: 25 - 30, clientY: 25 - 10 }) // well beyond the edge
    expect(onDragLayer).toHaveBeenLastCalledWith(a.id, { x: -10, y: 10 })
    fireEvent.pointerMove(viewport, { clientX: 25 - 18, clientY: 25 - 10, altKey: true })
    expect(onDragLayer).toHaveBeenLastCalledWith(a.id, { x: 2, y: 10 })
    expect(guides()).toHaveLength(0)
  })

  it('snaps a resize handle to the canvas edge, and Alt bypasses it', () => {
    const l = makeLayer({ x: 10, y: 10, w: 20, h: 20 })
    const { container, viewport, onDragLayer } = setup([l], { selectedIds: [l.id], keepProportions: false })
    fireEvent.click(screen.getByRole('button', { name: '100%' }))
    fireEvent.pointerDown(container.querySelectorAll('.handle')[3], { button: 0, clientX: 30, clientY: 30 }) // bottom-right
    fireEvent.pointerMove(viewport, { clientX: 98, clientY: 60 })
    expect(onDragLayer).toHaveBeenLastCalledWith(l.id, { x: 10, y: 10, w: 90, h: 50 })
    expect(guides()).toHaveLength(1)
    fireEvent.pointerMove(viewport, { clientX: 98, clientY: 60, altKey: true })
    expect(onDragLayer).toHaveBeenLastCalledWith(l.id, { x: 10, y: 10, w: 88, h: 50 })
    expect(guides()).toHaveLength(0)
  })
})

describe('Viewport shape insert mode', () => {
  const shapeSetup = (kind: 'rectangle' | 'line' = 'rectangle') => {
    const onShapeStart = vi.fn(() => 42)
    return { onShapeStart, ...setup([], { shapeTool: kind, onShapeStart }) }
  }

  it('turns the cursor into a crosshair', () => {
    const { viewport } = shapeSetup()
    expect(viewport).toHaveClass('shape-tool')
  })

  it('shows a small outline of the shape beside the pointer, hidden when it leaves', () => {
    const { viewport } = shapeSetup()
    expect(screen.queryByTestId('shape-cursor')).toBeNull()
    fireEvent.pointerMove(viewport, { clientX: 60, clientY: 80 })
    const hint = screen.getByTestId('shape-cursor')
    expect(parseInt(hint.style.left)).toBeGreaterThan(60)
    expect(parseInt(hint.style.top)).toBeLessThan(80)
    expect(hint.querySelector('canvas')).not.toBeNull()
    fireEvent.pointerLeave(viewport)
    expect(screen.queryByTestId('shape-cursor')).toBeNull()
  })

  it('pressing starts a shape at the point and dragging sizes it', () => {
    const { viewport, onShapeStart, onDragLayer, onDragEnd } = shapeSetup()
    fireEvent.pointerDown(viewport, { button: 0, clientX: 10, clientY: 20 })
    expect(onShapeStart).toHaveBeenCalledWith('rectangle', 10, 20)
    fireEvent.pointerMove(viewport, { clientX: 40, clientY: 50 })
    expect(onDragLayer).toHaveBeenLastCalledWith(42, { x: 10, y: 20, w: 30, h: 30, rotation: 0, flipX: false, flipY: false })
    fireEvent.pointerUp(viewport)
    expect(onDragEnd).toHaveBeenCalledWith(true)
  })

  it('dragging up-left keeps the top-left corner at the pointer; Shift makes it square', () => {
    const { viewport, onDragLayer } = shapeSetup()
    fireEvent.pointerDown(viewport, { button: 0, clientX: 50, clientY: 50 })
    fireEvent.pointerMove(viewport, { clientX: 30, clientY: 40 })
    expect(onDragLayer).toHaveBeenLastCalledWith(42, expect.objectContaining({ x: 30, y: 40, w: 20, h: 10 }))
    fireEvent.pointerMove(viewport, { clientX: 30, clientY: 40, shiftKey: true })
    expect(onDragLayer).toHaveBeenLastCalledWith(42, expect.objectContaining({ x: 30, y: 30, w: 20, h: 20 }))
  })

  it('a click without dragging places a default-size shape centred on the point', () => {
    const { viewport, onDragLayer, onDragEnd } = shapeSetup()
    fireEvent.pointerDown(viewport, { button: 0, clientX: 50, clientY: 50 })
    fireEvent.pointerUp(viewport)
    expect(onDragLayer).toHaveBeenCalledWith(42, expect.objectContaining({ x: 18, y: 18, w: 64, h: 64 }))
    expect(onDragEnd).toHaveBeenCalledWith(true)
  })

  it('does nothing without insert mode', () => {
    const onShapeStart = vi.fn(() => 1)
    const { viewport } = setup([], { onShapeStart })
    fireEvent.pointerDown(viewport, { button: 0, clientX: 10, clientY: 10 })
    expect(onShapeStart).not.toHaveBeenCalled()
  })
})

describe('Viewport line selection', () => {
  const lineSetup = (over: Partial<Layer> = {}) => {
    const line = makeShapeLayer('line', 10, 10, 40, 20)
    Object.assign(line, over)
    return { line, ...setup([line], { selectedIds: [line.id] }) }
  }

  it('shows no bounding box or edge grips, only a handle at each end of the line', () => {
    const { container } = lineSetup()
    expect(container.querySelector('.selection-outline')).toHaveClass('line')
    expect(container.querySelectorAll('.edge-hit')).toHaveLength(0)
    const handles = [...container.querySelectorAll<HTMLElement>('.handle')].map((h) => [h.style.left, h.style.top])
    expect(handles).toEqual([['0%', '0%'], ['100%', '100%']])
  })

  it('a mirrored line has its handles on the other diagonal', () => {
    const { container } = lineSetup({ flipY: true })
    const handles = [...container.querySelectorAll<HTMLElement>('.handle')].map((h) => [h.style.left, h.style.top])
    expect(handles).toEqual([['0%', '100%'], ['100%', '0%']])
  })

  it('other shapes get corner handles only', () => {
    const rect = makeShapeLayer('rectangle', 0, 0, 40, 20)
    const { container } = setup([rect], { selectedIds: [rect.id] })
    expect(container.querySelectorAll('.handle')).toHaveLength(4)
  })
})

describe('Viewport line interaction', () => {
  // zoom 5×: texture (x, y) is at client (x, y) here, so a hover offset of 1 texture px is within tolerance
  it('hovering the line highlights the line itself, not a box', () => {
    const line = makeShapeLayer('line', 10, 10, 40, 20)
    const { viewport, container } = setup([line])
    fireEvent.pointerMove(viewport, { clientX: 30, clientY: 20 })
    expect(screen.getByTestId('line-highlight')).toBeInTheDocument()
    expect(container.querySelector('.selection-outline.hover')).toBeNull()
  })

  it('the empty part of the line\'s bounding box is not hit', () => {
    const line = makeShapeLayer('line', 10, 10, 40, 20)
    const { viewport, onSelect } = setup([line])
    fireEvent.pointerMove(viewport, { clientX: 48, clientY: 12 })
    expect(screen.queryByTestId('line-highlight')).toBeNull()
    fireEvent.pointerDown(viewport, { button: 0, clientX: 48, clientY: 12 })
    expect(onSelect).toHaveBeenCalledWith([], 'set')
  })

  it('pressing on the line selects and drags it', () => {
    const line = makeShapeLayer('line', 10, 10, 40, 20)
    const { viewport, onSelect, onDragStart } = setup([line])
    fireEvent.pointerDown(viewport, { button: 0, clientX: 30, clientY: 20 })
    expect(onSelect).toHaveBeenCalledWith([line.id], 'set')
    expect(onDragStart).toHaveBeenCalled()
  })

  const dragEnd = (line: ReturnType<typeof makeShapeLayer>, index: number, to: [number, number], init = {}) => {
    const r = setup([line], { selectedIds: [line.id] })
    const handle = r.container.querySelectorAll('.handle')[index]
    fireEvent.pointerDown(handle, { button: 0, clientX: 0, clientY: 0 })
    fireEvent.pointerMove(r.viewport, { clientX: to[0], clientY: to[1], ...init })
    return r
  }

  /** The two ends of `line` after applying the last drag patch. */
  const endsAfter = (line: ReturnType<typeof makeShapeLayer>, onDragLayer: { mock: { calls: unknown[][] } }) =>
    lineEndpoints({ ...line, ...(onDragLayer.mock.calls.at(-1)![1] as object) })
  const expectEnds = (got: { x: number; y: number }[], want: [number, number][]) => {
    got.forEach((p, i) => {
      expect(p.x).toBeCloseTo(want[i][0], 6)
      expect(p.y).toBeCloseTo(want[i][1], 6)
    })
  }

  it('dragging an end moves just that end, the other stays put', () => {
    const line = makeShapeLayer('line', 10, 10, 40, 20) // ends (10,10) and (50,30)
    const { onDragLayer } = dragEnd(line, 1, [80, 70])
    expectEnds(endsAfter(line, onDragLayer), [[10, 10], [80, 70]])
    const first = dragEnd(line, 0, [0, 0])
    expectEnds(endsAfter(line, first.onDragLayer), [[0, 0], [50, 30]])
  })

  it('a dragged line is a straight box turned to its angle, so its ends are exactly the handles', () => {
    const line = makeShapeLayer('line', 10, 10, 40, 20)
    const { onDragLayer } = dragEnd(line, 1, [80, 70])
    const p = onDragLayer.mock.calls.at(-1)![1]
    expect(p.h).toBe(1)
    expect(p.w).toBeCloseTo(Math.hypot(70, 60), 6)
    expect(p.rotation).toBeCloseTo((Math.atan2(60, 70) * 180) / Math.PI, 6)
  })

  it('an end can be dragged past the other end and to any angle (start and end keep their roles)', () => {
    const line = makeShapeLayer('line', 10, 10, 40, 20)
    const { onDragLayer } = dragEnd(line, 1, [3, 40]) // left of and below the fixed end (10,10)
    expectEnds(endsAfter(line, onDragLayer), [[10, 10], [3, 40]])
    const first = dragEnd(line, 0, [90, 5]) // the start end past the other end
    expectEnds(endsAfter(line, first.onDragLayer), [[90, 5], [50, 30]])
  })

  it('reshaping a rotated line keeps the other end in place', () => {
    const line = makeShapeLayer('line', 10, 10, 40, 1)
    line.rotation = 90
    const [, fixed] = lineEndpoints(line)
    const { onDragLayer } = dragEnd(line, 0, [60, 60])
    expectEnds(endsAfter(line, onDragLayer), [[60, 60], [fixed.x, fixed.y]])
  })

  it('Shift snaps the dragged end to 45° steps', () => {
    const line = makeShapeLayer('line', 10, 10, 40, 20)
    const { onDragLayer } = dragEnd(line, 1, [70, 15], { shiftKey: true })
    const p = onDragLayer.mock.calls.at(-1)![1]
    expect(p.h).toBe(1)
    expect(p.rotation).toBe(0) // snapped to horizontal
  })

  it('draws layers fully outside the texture on the workspace, and hides them once they overlap it', () => {
    const outside = makeLayer({ x: 200, y: 10, w: 40, h: 40 })
    const inside = makeLayer({ x: 10, y: 10, w: 40, h: 40 })
    const straddling = makeLayer({ x: 80, y: 10, w: 40, h: 40 })
    const calls: { target: HTMLCanvasElement; img: HTMLCanvasElement }[] = []
    vi.spyOn(CanvasRenderingContext2D.prototype, 'drawImage').mockImplementation(function (this: CanvasRenderingContext2D, img) {
      calls.push({ target: this.canvas, img: img as HTMLCanvasElement })
    })
    const { container } = setup([outside, inside, straddling])
    const workspace = container.querySelector('[data-testid="workspace-layers"]') as HTMLCanvasElement
    expect(workspace).toBeTruthy()
    const onWorkspace = calls.filter((c) => c.target === workspace).map((c) => c.img)
    expect(onWorkspace).toContain(outside.canvas)
    expect(onWorkspace).not.toContain(inside.canvas)
    expect(onWorkspace).not.toContain(straddling.canvas) // overlapping layers stay clipped to the texture
  })
})

describe('Viewport pencil mode', () => {
  const pencilSetup = (over: Partial<Parameters<typeof Viewport>[0]> = {}) => {
    const onPencilStart = vi.fn()
    const onPencilMove = vi.fn()
    return { onPencilStart, onPencilMove, ...setup([makeLayer({ x: 0, y: 0, w: 100, h: 100 })], { pencilTool: true, onPencilStart, onPencilMove, ...over }) }
  }

  it('shows the pencil cursor', () => {
    expect(pencilSetup().viewport).toHaveClass('pencil-tool')
  })

  it('a press starts a stroke at the pixel under the pointer instead of selecting', () => {
    const { viewport, onPencilStart, onSelect, onDragStart } = pencilSetup()
    fireEvent.pointerDown(viewport, { button: 0, clientX: 10.7, clientY: 20.2 })
    expect(onPencilStart).toHaveBeenCalledWith(10, 20, false, false)
    expect(onDragStart).toHaveBeenCalled()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('moving extends the stroke and releasing ends it as one gesture', () => {
    const { viewport, onPencilMove, onDragEnd } = pencilSetup()
    fireEvent.pointerDown(viewport, { button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerMove(viewport, { clientX: 30, clientY: 40 })
    expect(onPencilMove).toHaveBeenLastCalledWith(30, 40, false)
    fireEvent.pointerUp(viewport)
    expect(onDragEnd).toHaveBeenCalledWith(true)
    fireEvent.pointerMove(viewport, { clientX: 50, clientY: 50 })
    expect(onPencilMove).toHaveBeenCalledTimes(1)
  })

  it('moving without pressing draws nothing', () => {
    const { viewport, onPencilMove } = pencilSetup()
    fireEvent.pointerMove(viewport, { clientX: 30, clientY: 40 })
    expect(onPencilMove).not.toHaveBeenCalled()
  })

  it('the right button starts a quick erase, shows the eraser outline, and no context menu', () => {
    const onContextMenu = vi.fn()
    const { viewport, onPencilStart, onDragEnd } = pencilSetup({ eraseSize: 4, onContextMenu })
    fireEvent.pointerDown(viewport, { button: 2, clientX: 10, clientY: 20 })
    expect(onPencilStart).toHaveBeenCalledWith(10, 20, true, false)
    expect(viewport).toHaveClass('eraser-tool')
    expect(screen.getByTestId('eraser-outline')).toBeInTheDocument()
    fireEvent.contextMenu(viewport, { clientX: 10, clientY: 20 })
    expect(onContextMenu).not.toHaveBeenCalled()
    fireEvent.pointerUp(viewport)
    expect(onDragEnd).toHaveBeenCalledWith(true)
    expect(viewport).not.toHaveClass('eraser-tool') // back to the pencil
    expect(viewport).toHaveClass('pencil-tool')
    expect(screen.queryByTestId('eraser-outline')).toBeNull()
  })

  it('a press that starts nothing (false) ends the gesture without a stroke', () => {
    const onPencilStart = vi.fn(() => false)
    const { viewport, onPencilMove, onDragEnd } = pencilSetup({ onPencilStart })
    fireEvent.pointerDown(viewport, { button: 0, clientX: 10, clientY: 10 })
    expect(onDragEnd).toHaveBeenCalledWith(false)
    fireEvent.pointerMove(viewport, { clientX: 30, clientY: 40 })
    expect(onPencilMove).not.toHaveBeenCalled()
  })

  it('the eraser tool shows an outline of its size following the pointer', () => {
    const { viewport } = pencilSetup({ eraserTool: true, eraseSize: 4 })
    expect(viewport).toHaveClass('eraser-tool')
    expect(viewport).not.toHaveClass('pencil-tool')
    expect(screen.queryByTestId('eraser-outline')).toBeNull()
    fireEvent.pointerMove(viewport, { clientX: 20, clientY: 20 })
    const o = screen.getByTestId('eraser-outline')
    expect(o).toHaveStyle({ width: '4px', height: '4px' })
    fireEvent.pointerLeave(viewport)
    expect(screen.queryByTestId('eraser-outline')).toBeNull()
  })

  it('reports whether Shift is held on press and move (straight lines)', () => {
    const { viewport, onPencilStart, onPencilMove } = pencilSetup()
    fireEvent.pointerDown(viewport, { button: 0, clientX: 10, clientY: 10, shiftKey: true })
    expect(onPencilStart).toHaveBeenCalledWith(10, 10, false, true)
    fireEvent.pointerMove(viewport, { clientX: 30, clientY: 40, shiftKey: true })
    expect(onPencilMove).toHaveBeenLastCalledWith(30, 40, true)
  })

  it('bucket tool: a press fills at the pixel, without selecting or starting a stroke', () => {
    const onBucketFill = vi.fn()
    const onPencilStart = vi.fn()
    const { viewport, onSelect } = setup([makeLayer({ x: 0, y: 0, w: 100, h: 100 })], { bucketTool: true, onBucketFill, onPencilStart })
    expect(viewport).toHaveClass('bucket-tool')
    fireEvent.pointerDown(viewport, { button: 0, clientX: 12.9, clientY: 7.1 })
    expect(onBucketFill).toHaveBeenCalledWith(12, 7)
    expect(onPencilStart).not.toHaveBeenCalled()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('renders the toolbox inside the workspace', () => {
    setup([], { toolbox: <div>My toolbox</div> })
    expect(screen.getByText('My toolbox').closest('.toolbox-layer')).not.toBeNull()
  })
})

describe('Viewport gradient handles', () => {
  const gradientLayer = () => {
    const l = makeShapeLayer('rectangle', 20, 20, 60, 40)
    return { ...l, shape: { ...l.shape!, gradient: addStop(makeGradient('#ff0000'), 0.5).gradient } }
  }

  it('shows a handle per colour only while the colour picker is open', () => {
    const l = gradientLayer()
    const { rerender } = setup([l], { selectedIds: [l.id] })
    expect(screen.queryByTestId('gradient-handle-0')).toBeNull()
    rerender({ showGradient: true, selectedIds: [l.id] })
    expect(screen.getByTestId('gradient-handle-0')).toBeInTheDocument()
    expect(screen.getByTestId('gradient-handle-1')).toBeInTheDocument()
    expect(screen.getByTestId('gradient-handle-2')).toBeInTheDocument()
    rerender({ showGradient: true, selectedIds: [] })
    expect(screen.queryByTestId('gradient-handle-0')).toBeNull()
  })

  it('shows none for a solid shape', () => {
    const l = makeShapeLayer('rectangle', 20, 20, 60, 40)
    setup([l], { selectedIds: [l.id], showGradient: true })
    expect(screen.queryByTestId('gradient-handle-0')).toBeNull()
  })

  it('dragging an end handle moves that end of the axis as one gesture', () => {
    const l = gradientLayer()
    const { onDragStart, onDragLayer, onDragEnd } = setup([l], { selectedIds: [l.id], showGradient: true })
    const h = screen.getByTestId('gradient-handle-0')
    fireEvent.pointerDown(h, { button: 0, pointerId: 1, clientX: 20, clientY: 20 })
    fireEvent.pointerMove(h, { pointerId: 1, clientX: 50, clientY: 40 })
    fireEvent.pointerUp(h, { pointerId: 1 })
    expect(onDragStart).toHaveBeenCalledTimes(1)
    const patch = onDragLayer.mock.calls.at(-1)![1] as Partial<Layer>
    expect(patch.shape!.gradient!.start).toEqual({ x: 0.5, y: 0.5 })
    expect(patch.shape!.gradient!.end).toEqual({ x: 1, y: 1 })
    expect(onDragEnd).toHaveBeenCalledWith(true)
  })

  it('dragging a middle handle slides it along the axis', () => {
    const l = gradientLayer()
    const { onDragLayer } = setup([l], { selectedIds: [l.id], showGradient: true })
    const h = screen.getByTestId('gradient-handle-1')
    fireEvent.pointerDown(h, { button: 0, pointerId: 1, clientX: 50, clientY: 40 })
    // axis is the box diagonal; (65, 50) is 75% of the way across the width and height
    fireEvent.pointerMove(h, { pointerId: 1, clientX: 65, clientY: 50 })
    fireEvent.pointerUp(h, { pointerId: 1 })
    const g = (onDragLayer.mock.calls.at(-1)![1] as Partial<Layer>).shape!.gradient!
    expect(g.stops[1].pos).toBeCloseTo(0.75)
    expect(g.start).toEqual({ x: 0, y: 0 })
  })

  it('an end colour pulled inwards on the slider has its handle closer along the axis', () => {
    const l = makeShapeLayer('rectangle', 20, 20, 60, 40)
    const g = moveStop(makeGradient('#ff0000'), 1, 0.5)
    setup([{ ...l, shape: { ...l.shape!, gradient: g } }], { selectedIds: [l.id], showGradient: true })
    expect(screen.getByTestId('gradient-handle-1')).toHaveStyle({ left: '50%', top: '50%' })
  })

  it('handles are hidden on locked layers', () => {
    const l = { ...gradientLayer(), locked: true }
    setup([l], { selectedIds: [l.id], showGradient: true })
    expect(screen.queryByTestId('gradient-handle-0')).toBeNull()
  })
})

describe('Viewport clicking grouped layers', () => {
  const a = makeLayer({ x: 0, y: 0, w: 40, h: 40, groupId: 900 })
  const b = makeLayer({ x: 50, y: 50, w: 40, h: 40, groupId: 900 })
  const setupGroup = (selectedIds: number[]) => {
    const onExpandGroup = vi.fn()
    const r = setup([a, b], { selectedIds, onExpandGroup })
    fireEvent.click(screen.getByRole('button', { name: '100%' }))
    return { ...r, onExpandGroup }
  }

  it('first click selects the whole group', () => {
    const { viewport, onSelect, onExpandGroup } = setupGroup([])
    fireEvent.pointerDown(viewport, { button: 0, clientX: 10, clientY: 10, pointerId: 1 })
    fireEvent.pointerUp(viewport, { button: 0, clientX: 10, clientY: 10, pointerId: 1 })
    expect(onSelect).toHaveBeenCalledWith([a.id, b.id], 'set')
    expect(onExpandGroup).not.toHaveBeenCalled()
  })

  it('clicking again selects the layer itself and expands the group', () => {
    const { viewport, onSelect, onExpandGroup } = setupGroup([a.id, b.id])
    fireEvent.pointerDown(viewport, { button: 0, clientX: 10, clientY: 10, pointerId: 1 })
    fireEvent.pointerUp(viewport, { button: 0, clientX: 10, clientY: 10, pointerId: 1 })
    expect(onSelect).toHaveBeenLastCalledWith([a.id], 'set')
    expect(onExpandGroup).toHaveBeenCalledWith(900)
  })

  it('once inside the group, clicking a sibling selects just that layer', () => {
    const { viewport, onSelect } = setupGroup([a.id])
    fireEvent.pointerDown(viewport, { button: 0, clientX: 60, clientY: 60, pointerId: 1 })
    expect(onSelect).toHaveBeenCalledWith([b.id], 'set')
  })
})

describe('Viewport selected group', () => {
  const a = makeLayer({ x: 0, y: 0, w: 40, h: 40, groupId: 900 })
  const b = makeLayer({ x: 60, y: 60, w: 40, h: 20, groupId: 900 })
  const setupGroup = (layers: Layer[] = [a, b], selectedIds = layers.map((l) => l.id)) => {
    const r = setup(layers, { selectedIds })
    fireEvent.click(screen.getByRole('button', { name: '100%' }))
    return r
  }
  const handles = () => [...document.querySelectorAll<HTMLElement>('.handle')]
  /** Drags the bottom-right handle by (dx, dy); Alt keeps snapping out of the way. */
  const dragCorner = (viewport: HTMLElement, dx: number, dy: number) => {
    fireEvent.pointerDown(handles()[3], { button: 0, clientX: 100, clientY: 80, pointerId: 1 })
    fireEvent.pointerMove(viewport, { clientX: 100 + dx, clientY: 80 + dy, pointerId: 1, altKey: true })
    fireEvent.pointerUp(viewport, { button: 0, pointerId: 1 })
  }

  it('shows one box around the whole group instead of one per layer', () => {
    const { container } = setupGroup()
    expect(container.querySelectorAll('.selection-outline')).toHaveLength(1)
    const box = screen.getByTestId('group-outline')
    expect(parseFloat(box.style.width)).toBe(100)
    expect(parseFloat(box.style.height)).toBe(80)
    expect(handles()).toHaveLength(4)
  })

  it('resizing the box scales every layer in the group about the opposite corner, as one gesture', () => {
    const { viewport, onDragStart, onDragLayer, onDragEnd } = setupGroup()
    dragCorner(viewport, -50, -40)
    expect(onDragLayer).toHaveBeenCalledWith(a.id, { x: 0, y: 0, w: 20, h: 20 })
    expect(onDragLayer).toHaveBeenCalledWith(b.id, { x: 30, y: 30, w: 20, h: 10 })
    expect(onDragStart).toHaveBeenCalledTimes(1)
    expect(onDragEnd).toHaveBeenCalledWith(true)
  })

  it('an edge of the box resizes the group too', () => {
    const { viewport, onDragLayer } = setup([a, b], { selectedIds: [a.id, b.id], keepProportions: false })
    fireEvent.click(screen.getByRole('button', { name: '100%' }))
    const right = [...document.querySelectorAll<HTMLElement>('.edge-hit.vertical')][1]
    fireEvent.pointerDown(right, { button: 0, clientX: 100, clientY: 40, pointerId: 1 })
    fireEvent.pointerMove(viewport, { clientX: 200, clientY: 40, pointerId: 1, altKey: true })
    expect(onDragLayer).toHaveBeenCalledWith(b.id, { x: 120, y: 60, w: 80, h: 20 })
  })

  it('leaves locked and hidden members alone', () => {
    const locked = makeLayer({ x: 200, y: 200, w: 10, h: 10, groupId: 900, locked: true })
    const hidden = makeLayer({ x: 300, y: 300, w: 10, h: 10, groupId: 900, visible: false })
    const { viewport, onDragLayer } = setupGroup([a, b, locked, hidden])
    expect(parseFloat(screen.getByTestId('group-outline').style.width)).toBe(100)
    dragCorner(viewport, -50, -40)
    expect(onDragLayer.mock.calls.map((c) => c[0])).toEqual([a.id, b.id])
  })

  it('a locked group gets a box without handles', () => {
    setupGroup([{ ...a, locked: true }, { ...b, locked: true }])
    expect(screen.getByTestId('group-outline')).toBeInTheDocument()
    expect(handles()).toHaveLength(0)
  })

  it('a layer picked out of the group is highlighted on its own', () => {
    setupGroup([a, b], [a.id])
    expect(screen.queryByTestId('group-outline')).toBeNull()
  })

  it('a group selected with other layers keeps its box but has no handles', () => {
    const loose = makeLayer({ x: 200, y: 0 })
    const { container } = setupGroup([a, b, loose])
    expect(screen.getByTestId('group-outline')).toBeInTheDocument()
    expect(container.querySelectorAll('.selection-outline')).toHaveLength(2)
    expect(handles()).toHaveLength(0)
  })
})

describe('Viewport layers sticking out of the canvas', () => {
  const straddling = () => makeLayer({ x: 80, y: 10, w: 40, h: 20 })

  it('does not pick, hover or open a menu on the hidden part', () => {
    const l = straddling()
    const onContextMenu = vi.fn()
    const { viewport, onSelect, container } = setup([l], { onContextMenu })
    fireEvent.pointerMove(viewport, { clientX: 110, clientY: 20 })
    expect(container.querySelector('.selection-outline.hover')).toBeNull()
    fireEvent.contextMenu(viewport, { clientX: 110, clientY: 20 })
    expect(onContextMenu).toHaveBeenCalledWith(110, 20, null, expect.anything())
    fireEvent.pointerDown(viewport, { button: 0, clientX: 110, clientY: 20, pointerId: 1 })
    expect(onSelect).toHaveBeenCalledWith([], 'set')
    expect(onSelect).not.toHaveBeenCalledWith([l.id], 'set')
  })

  it('still picks the part inside the canvas', () => {
    const l = straddling()
    const { viewport, onSelect, container } = setup([l])
    fireEvent.pointerMove(viewport, { clientX: 90, clientY: 20 })
    expect(container.querySelector('.selection-outline.hover')).not.toBeNull()
    fireEvent.pointerDown(viewport, { button: 0, clientX: 90, clientY: 20, pointerId: 1 })
    expect(onSelect).toHaveBeenCalledWith([l.id], 'set')
  })

  it('picks a layer lying entirely outside', () => {
    const l = makeLayer({ x: 150, y: 10, w: 40, h: 20 })
    const { viewport, onSelect } = setup([l])
    fireEvent.pointerDown(viewport, { button: 0, clientX: 160, clientY: 20, pointerId: 1 })
    expect(onSelect).toHaveBeenCalledWith([l.id], 'set')
  })

  it('a selection rectangle over only the hidden part catches nothing', () => {
    const { viewport, onSelect } = setup([straddling()])
    fireEvent.pointerDown(viewport, { button: 0, clientX: 140, clientY: 60, pointerId: 1 })
    fireEvent.pointerMove(viewport, { clientX: 105, clientY: 0, pointerId: 1 })
    fireEvent.pointerUp(viewport, { clientX: 105, clientY: 0, pointerId: 1 })
    expect(onSelect).toHaveBeenLastCalledWith([], 'set')
  })

  it('does not edit text by double-clicking its hidden part', () => {
    const t = { ...makeTextLayer(80, 10), w: 40, h: 20 }
    const { viewport, onEditText } = setup([t], { selectedIds: [t.id] })
    fireEvent.doubleClick(viewport, { clientX: 110, clientY: 20 })
    expect(onEditText).not.toHaveBeenCalled()
    fireEvent.doubleClick(viewport, { clientX: 90, clientY: 20 })
    expect(onEditText).toHaveBeenCalledWith(t.id)
  })
})
