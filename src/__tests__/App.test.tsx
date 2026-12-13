import { act, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { readAutosave, writeAutosave } from '../lib/autosaveStore'
import { createProject } from '../lib/project'
import { projectToJson } from '../lib/projectFile'
import { fakeBitmap, makeFile, makeLayer } from '../test/helpers'

const PNG = (name = 'brick.png') => makeFile(name, 'image/png')

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  HTMLCanvasElement.prototype.getBoundingClientRect = function () {
    return { left: 0, top: 0, width: this.width, height: this.height, right: this.width, bottom: this.height } as DOMRect
  }
  vi.stubGlobal('createImageBitmap', async () => fakeBitmap(32, 16))
})

/** The inline text-layer textarea (the properties panel also has plain inputs). */
const editor = () => document.querySelector('.text-editor textarea') as HTMLTextAreaElement | null
const viewport = () => document.querySelector('.viewport') as HTMLElement
const layerRows = () => screen.queryAllByRole('listitem').map((r) => r.textContent)

async function menu(name: string, item: RegExp | string) {
  await userEvent.click(screen.getByRole('menuitem', { name }))
  await userEvent.click(within(screen.getByRole('menu')).getByText(item))
}

/** Imports files through the hidden file input behind Insert → Image… */
async function insertImages(...files: File[]) {
  const input = document.querySelector('input[type=file][multiple][accept="image/*"]') as HTMLInputElement
  await act(async () => {
    fireEvent.change(input, { target: { files } })
  })
}

async function insertUV(...files: File[]) {
  const input = document.querySelector('input[type=file][multiple][accept*=".svg"]') as HTMLInputElement
  await act(async () => {
    fireEvent.change(input, { target: { files } })
  })
}

describe('App startup', () => {
  it('starts with a blank 512×512 project and no layers or properties panel', () => {
    render(<App />)
    expect(screen.getByText('512×512')).toBeInTheDocument()
    expect(screen.getByText('Unnamed project', { selector: '.sidebar-title *' })).toBeInTheDocument()
    expect(layerRows()).toEqual([])
    expect(screen.queryByLabelText('Layer properties')).toBeNull()
  })
})

describe('New project', () => {
  it('File → Export opens the project panel and flashes the export section', async () => {
    render(<App />)
    await menu('File', /Export/)
    expect(screen.getByLabelText('Project properties')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Export' })).toHaveClass('flash')
  })

  it('does not replay the export flash when the project panel is reopened later', async () => {
    render(<App />)
    await menu('File', /Export/)
    await waitFor(() => expect(screen.getByRole('region', { name: 'Export' })).not.toHaveClass('flash'), { timeout: 3000 })
    fireEvent.keyDown(window, { key: 'a', metaKey: true }) // no layers: nothing selected, panel stays
    await menu('File', /Export/)
    expect(screen.getByRole('region', { name: 'Export' })).toHaveClass('flash')
  })

  it('File → New Project… creates a project of the chosen size and clears layers', async () => {
    render(<App />)
    await insertImages(PNG())
    await waitFor(() => expect(layerRows()).toEqual(['brick']))
    await menu('File', /New Project/)
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' })) // the layer made it unsaved
    await userEvent.click(screen.getByRole('button', { name: '64×64' }))
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(screen.getByText('64×64')).toBeInTheDocument()
    expect(layerRows()).toEqual([])
    expect(screen.queryByLabelText('Layer properties')).toBeNull()
  })

  it('cancelling leaves the project alone', async () => {
    render(<App />)
    await menu('File', /New Project/)
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByText('512×512')).toBeInTheDocument()
    expect(document.querySelector('dialog[open]')).toBeNull()
  })

  it('renaming the project via the sidebar title', async () => {
    render(<App />)
    await userEvent.dblClick(screen.getByText('Unnamed project', { selector: '.sidebar-title *' }))
    const input = within(screen.getByLabelText('Layers')).getByRole('textbox')
    await userEvent.clear(input)
    await userEvent.type(input, 'Wall{Enter}')
    expect(screen.getAllByText('Wall').length).toBeGreaterThan(0)
  })
})

describe('Project properties', () => {
  const title = () => screen.getByText('Unnamed project', { selector: '.sidebar-title *' })
  const size = (n: 'W' | 'H') => screen.getByRole('textbox', { name: n }) as HTMLInputElement
  const setSize = async (n: 'W' | 'H', v: string) => {
    await userEvent.clear(size(n))
    await userEvent.type(size(n), `${v}{Enter}`)
  }

  it('clicking the project in the sidebar or its name on the canvas shows project properties', async () => {
    render(<App />)
    expect(screen.queryByLabelText('Project properties')).toBeNull()
    await userEvent.click(title())
    expect(screen.getByLabelText('Project properties')).toBeInTheDocument()
    // clicking empty canvas deselects it
    fireEvent.pointerDown(viewport(), { button: 0, clientX: 5, clientY: 5 })
    expect(screen.queryByLabelText('Project properties')).toBeNull()
    fireEvent.pointerDown(document.querySelector('.project-label')!, { button: 0 })
    expect(screen.getByLabelText('Project properties')).toBeInTheDocument()
    expect(size('W').value).toBe('512')
  })

  it('selecting a layer replaces the project panel and vice versa', async () => {
    render(<App />)
    await insertImages(PNG())
    await waitFor(() => expect(screen.getByLabelText('Layer properties')).toBeInTheDocument())
    await userEvent.click(title())
    expect(screen.getByLabelText('Project properties')).toBeInTheDocument()
    expect(screen.queryByLabelText('Layer properties')).toBeNull()
    await userEvent.click(screen.getByText('brick', { selector: '.layer *' }))
    expect(screen.getByLabelText('Layer properties')).toBeInTheDocument()
    expect(screen.queryByLabelText('Project properties')).toBeNull()
  })

  it('resizes the canvas keeping proportions by default, and it is undoable', async () => {
    render(<App />)
    await userEvent.click(title())
    await setSize('W', '256')
    expect(size('H').value).toBe('256')
    expect(screen.getByText('256×256')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Keep proportions' }))
    await setSize('W', '128')
    expect(size('H').value).toBe('256')
    expect(screen.getByText('128×256')).toBeInTheDocument()
    await userEvent.click(document.body)
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(screen.getByText('256×256')).toBeInTheDocument()
  })

  it('background is off by default; enabling it paints a colour instead of the checkerboard (undoable)', async () => {
    render(<App />)
    await userEvent.click(title())
    const canvas = document.querySelector('canvas.texture') as HTMLCanvasElement
    const box = screen.getByRole('checkbox', { name: 'Background color' })
    expect(box).not.toBeChecked()
    expect(canvas.style.backgroundImage).not.toBe('none')
    await userEvent.click(box)
    expect(screen.getByRole('button', { name: 'Background color' })).toBeInTheDocument()
    expect(canvas.style.backgroundImage).toBe('none')
    const fill = canvas.getContext('2d')!.fillRect as unknown as ReturnType<typeof vi.fn>
    expect(fill).toHaveBeenCalledWith(0, 0, 512, 512)
    await userEvent.click(document.body)
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(canvas.style.backgroundImage).not.toBe('none')
    expect(screen.queryByRole('button', { name: 'Background color' })).toBeNull()
  })

  it('shows an outline with resize handles on the canvas while the project is selected', async () => {
    render(<App />)
    expect(screen.queryByTestId('project-outline')).toBeNull()
    await userEvent.click(title())
    const outline = screen.getByTestId('project-outline')
    expect(outline.querySelectorAll('.handle')).toHaveLength(8)
    await insertImages(PNG())
    await waitFor(() => expect(screen.queryByTestId('project-outline')).toBeNull())
  })

  it('dragging a canvas handle resizes the project in one undo step', async () => {
    render(<App />)
    await userEvent.click(title())
    // view starts fitted at some zoom; drag by one texel-width worth of pixels and read back the result
    const handle = screen.getByTestId('project-outline').querySelectorAll('.handle')[4] // right edge
    fireEvent.pointerDown(handle, { button: 0, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(viewport(), { clientX: 140, clientY: 100 })
    fireEvent.pointerUp(viewport())
    const w = Number((screen.getByRole('textbox', { name: 'W' }) as HTMLInputElement).value)
    const h = Number((screen.getByRole('textbox', { name: 'H' }) as HTMLInputElement).value)
    expect(w).toBeGreaterThan(512)
    expect(h).toBe(w) // proportions kept by default
    await userEvent.click(document.body)
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(screen.getByText('512×512')).toBeInTheDocument()
  })

  it('dragging the left handle shifts layers so they stay in place', async () => {
    render(<App />)
    await insertImages(PNG())
    await waitFor(() => expect(layerRows()).toEqual(['brick']))
    const x0 = (screen.getByRole('textbox', { name: 'X' }) as HTMLInputElement).value
    await userEvent.click(title())
    await userEvent.click(screen.getByRole('button', { name: 'Keep proportions' }))
    const handle = screen.getByTestId('project-outline').querySelectorAll('.handle')[3] // left edge
    fireEvent.pointerDown(handle, { button: 0, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(viewport(), { clientX: 60, clientY: 100 })
    fireEvent.pointerUp(viewport())
    expect(Number((screen.getByRole('textbox', { name: 'W' }) as HTMLInputElement).value)).toBeGreaterThan(512)
    await userEvent.click(screen.getByText('brick', { selector: '.layer *' }))
    expect(Number((screen.getByRole('textbox', { name: 'X' }) as HTMLInputElement).value)).toBeGreaterThan(Number(x0))
  })

  it('a new project clears the project selection', async () => {
    render(<App />)
    await userEvent.click(title())
    await menu('File', /New Project/)
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(screen.queryByLabelText('Project properties')).toBeNull()
  })
})

describe('Importing', () => {
  it('Insert → Image adds an image layer on top and selects it', async () => {
    render(<App />)
    await insertImages(PNG('a.png'))
    await waitFor(() => expect(layerRows()).toEqual(['a']))
    await insertImages(PNG('b.png'))
    await waitFor(() => expect(layerRows()).toEqual(['b', 'a']))
    expect(screen.getAllByRole('listitem')[0]).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByLabelText('Layer properties')).toBeInTheDocument()
  })

  it('File → Load UV Layout adds locked UV layers at the very bottom without selecting', async () => {
    render(<App />)
    await insertImages(PNG('img.png'))
    await waitFor(() => expect(layerRows()).toEqual(['img']))
    await insertUV(PNG('uv.png'))
    await waitFor(() => expect(layerRows()).toEqual(['img', 'uv']))
    expect(screen.getAllByRole('button', { name: 'Unlock layer' })).toHaveLength(1)
  })

  it('multiple files are added in order, last on top', async () => {
    render(<App />)
    await insertImages(PNG('one.png'), PNG('two.png'))
    await waitFor(() => expect(layerRows()).toEqual(['two', 'one']))
  })

  it('shows a dismissible error for files that fail to load', async () => {
    render(<App />)
    vi.stubGlobal('createImageBitmap', async () => {
      throw new Error('bad')
    })
    await insertImages(PNG('broken.png'))
    const toast = await screen.findByRole('alert')
    expect(toast).toHaveTextContent(/Couldn't load "broken\.png"/)
    expect(layerRows()).toEqual([])
    await userEvent.click(within(toast).getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  function dropFiles(files: File[]) {
    const e = new Event('drop', { cancelable: true }) as Event & { dataTransfer: unknown }
    e.dataTransfer = { types: ['Files'], files }
    act(() => void window.dispatchEvent(e))
  }

  it('dropping files opens the import dialog; number keys choose the action', async () => {
    render(<App />)
    dropFiles([PNG('dropped.png')])
    expect(screen.getByText('Select import action')).toBeInTheDocument()
    await userEvent.keyboard('1') // Add Image Layer
    await waitFor(() => expect(layerRows()).toEqual(['dropped']))
    expect(screen.queryByText('Select import action')).toBeNull()
    expect(screen.getAllByRole('listitem')[0]).toHaveAttribute('aria-selected', 'true')
  })

  it('choosing Add UV Layout from the dialog adds a locked layer', async () => {
    render(<App />)
    dropFiles([PNG('map.png')])
    await userEvent.click(screen.getByRole('button', { name: /Add UV Layout/ }))
    await waitFor(() => expect(layerRows()).toEqual(['map']))
    expect(screen.getByRole('button', { name: 'Unlock layer' })).toBeInTheDocument()
  })

  it('shortcuts are suspended while a dialog is open', async () => {
    render(<App />)
    await insertImages(PNG())
    await waitFor(() => expect(layerRows()).toEqual(['brick']))
    dropFiles([PNG('x.png')])
    await userEvent.keyboard('{Backspace}')
    expect(layerRows()).toEqual(['brick'])
  })
})

describe('Layer editing and undo/redo', () => {
  async function withLayer() {
    render(<App />)
    await insertImages(PNG())
    await waitFor(() => expect(layerRows()).toEqual(['brick']))
  }

  it('Backspace / Delete remove the selected layer; undo brings it back', async () => {
    await withLayer()
    await userEvent.keyboard('{Backspace}')
    expect(layerRows()).toEqual([])
    expect(screen.queryByLabelText('Layer properties')).toBeNull()
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(layerRows()).toEqual(['brick'])
  })

  it('Edit → Delete Layer is disabled without a selection, works with one', async () => {
    render(<App />)
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit' }))
    expect(screen.getByRole('menuitem', { name: /Delete Layer/ })).toBeDisabled()
    await userEvent.keyboard('{Escape}')
    await insertImages(PNG())
    await waitFor(() => expect(layerRows()).toEqual(['brick']))
    await menu('Edit', /Delete Layer/)
    expect(layerRows()).toEqual([])
  })

  it('Undo / Redo menu items reflect availability; keyboard redo variants work', async () => {
    await withLayer()
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit' }))
    expect(screen.getByRole('menuitem', { name: /Undo/ })).toBeEnabled()
    expect(screen.getByRole('menuitem', { name: /Redo/ })).toBeDisabled()
    await userEvent.keyboard('{Escape}')
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(layerRows()).toEqual([])
    await userEvent.keyboard('{Control>}{Shift>}z{/Shift}{/Control}')
    expect(layerRows()).toEqual(['brick'])
    await userEvent.keyboard('{Control>}z{/Control}')
    await userEvent.keyboard('{Control>}y{/Control}')
    expect(layerRows()).toEqual(['brick'])
  })

  it('adding and removing an effect are undoable steps', async () => {
    render(<App />)
    await insertImages(PNG())
    await waitFor(() => expect(layerRows()).toEqual(['brick']))
    expect(screen.queryByRole('group', { name: 'Blur' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Add effect' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Blur' }))
    expect(screen.getByRole('group', { name: 'Blur' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Remove Blur' }))
    expect(screen.queryByRole('group', { name: 'Blur' })).toBeNull()
    await userEvent.keyboard('{Meta>}z{/Meta}')
    expect(screen.getByRole('group', { name: 'Blur' })).toBeInTheDocument()
    await userEvent.keyboard('{Meta>}z{/Meta}')
    expect(screen.queryByRole('group', { name: 'Blur' })).toBeNull()
  })

  it('copies all effects to another layer, keeps them across selections, and undoes the paste', async () => {
    render(<App />)
    await insertImages(PNG('brick.png'), PNG('moss.png'))
    await waitFor(() => expect(layerRows()).toHaveLength(2))
    const rows = () => screen.getAllByRole('listitem')
    await userEvent.click(rows()[0])
    await userEvent.click(screen.getByRole('button', { name: 'Add effect' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Blur' }))
    fireEvent.contextMenu(screen.getByRole('button', { name: 'Effects section' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Copy all effects' }))
    await userEvent.click(rows()[1])
    expect(screen.queryByRole('group', { name: 'Blur' })).toBeNull()
    fireEvent.contextMenu(screen.getByRole('button', { name: 'Effects section' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Paste effects' }))
    expect(screen.getByRole('group', { name: 'Blur' })).toBeInTheDocument()
    await userEvent.keyboard('{Meta>}z{/Meta}')
    expect(screen.queryByRole('group', { name: 'Blur' })).toBeNull()
    expect(layerRows()).toHaveLength(2)
  })

  it('Replace color starts on the fallback green for an empty picture, and is undoable', async () => {
    await withLayer()
    await userEvent.click(screen.getByRole('button', { name: 'Add effect' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Replace color' }))
    await userEvent.click(screen.getByRole('button', { name: 'Color to replace' }))
    expect(screen.getByRole('textbox', { name: 'Hex' })).toHaveValue('14ff0e')
    await userEvent.keyboard('{Escape}')
    await userEvent.keyboard('{Meta>}z{/Meta}')
    expect(screen.queryByRole('group', { name: 'Replace color' })).toBeNull()
  })

  it('adding Chroma key is undoable', async () => {
    await withLayer()
    await userEvent.click(screen.getByRole('button', { name: 'Add effect' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Chroma key' }))
    expect(screen.getByRole('group', { name: 'Chroma key' })).toBeInTheDocument()
    await userEvent.keyboard('{Meta>}z{/Meta}')
    expect(screen.queryByRole('group', { name: 'Chroma key' })).toBeNull()
  })

  it('hides the selection outline briefly while a border effect is edited', async () => {
    render(<App />)
    await insertImages(PNG())
    await waitFor(() => expect(layerRows()).toEqual(['brick']))
    const outline = () => document.querySelector('.selection-outline:not(.hover)')
    expect(outline()).not.toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Add effect' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Shadow' }))
    expect(outline()).not.toBeNull() // other effects leave it alone
    await userEvent.click(screen.getByRole('button', { name: 'Add effect' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Border' }))
    expect(outline()).toBeNull()
    await waitFor(() => expect(outline()).not.toBeNull(), { timeout: 2000 })
  })

  it('toggling visibility and lock are undoable steps', async () => {
    await withLayer()
    await userEvent.click(screen.getByRole('button', { name: 'Hide layer' }))
    expect(screen.getByRole('button', { name: 'Show layer' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Lock layer' }))
    expect(screen.getByRole('button', { name: 'Unlock layer' })).toBeInTheDocument()
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(screen.getByRole('button', { name: 'Lock layer' })).toBeInTheDocument()
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(screen.getByRole('button', { name: 'Hide layer' })).toBeInTheDocument()
  })

  it('renaming a layer by double-click', async () => {
    await withLayer()
    await userEvent.dblClick(within(screen.getByRole('list')).getByText('brick'))
    await userEvent.type(document.querySelector('.inline-edit')!, 's{Enter}')
    expect(layerRows()).toEqual(['bricks'])
  })

  it('properties panel edits are undoable', async () => {
    await withLayer()
    const x = screen.getByText('X').closest('label')!.querySelector('input')!
    const before = x.value
    await userEvent.type(x, '77{Enter}')
    expect(x).toHaveValue('77')
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(x).toHaveValue(before)
  })

  it('a canvas drag is a single undo step', async () => {
    await withLayer()
    const x = () => screen.getByText('X').closest('label')!.querySelector('input')!.value
    const start = Number(x())
    // The layer is 32×16 centred in 512×512; texture coords == client coords in this test.
    fireEvent.keyDown(window, { key: '1' })
    fireEvent.pointerDown(viewport(), { button: 0, clientX: 260, clientY: 256 })
    fireEvent.pointerMove(viewport(), { altKey: true, clientX: 270, clientY: 256 })
    fireEvent.pointerMove(viewport(), { altKey: true, clientX: 280, clientY: 256 })
    fireEvent.pointerUp(viewport())
    expect(Number(x())).toBe(start + 20)
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(Number(x())).toBe(start)
  })

  it('selection is dropped when undo removes the selected layer', async () => {
    await withLayer()
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(screen.queryByLabelText('Layer properties')).toBeNull()
  })

  it('keeping proportions links W and H from the panel', async () => {
    await withLayer() // 32×16
    const field = (l: string) => screen.getByText(l).closest('label')!.querySelector('input')!
    await userEvent.type(field('W'), '64{Enter}')
    expect(field('H')).toHaveValue('32')
    await userEvent.click(screen.getByRole('button', { name: 'Keep proportions' }))
    await userEvent.type(field('W'), '10{Enter}')
    expect(field('H')).toHaveValue('32')
  })

  it('reordering via the sidebar changes layer order (undoable)', async () => {
    render(<App />)
    await insertImages(PNG('a.png'))
    await waitFor(() => expect(layerRows()).toEqual(['a']))
    await insertImages(PNG('b.png'))
    await waitFor(() => expect(layerRows()).toEqual(['b', 'a']))
    const rows = screen.getAllByRole('listitem')
    rows[1].getBoundingClientRect = () => ({ top: 0, height: 20 }) as DOMRect
    const dt = { effectAllowed: '', setData: () => {}, types: [] as string[] }
    fireEvent.dragStart(rows[0], { dataTransfer: dt })
    fireEvent.dragOver(rows[1], { dataTransfer: dt }) // clientY 0 → lower half of a zero-height... → after row 1
    fireEvent.drop(rows[1], { dataTransfer: dt })
    expect(layerRows()).toEqual(['a', 'b'])
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(layerRows()).toEqual(['b', 'a'])
  })
})

describe('Text layers', () => {
  async function placeText(text: string) {
    await userEvent.keyboard('t')
    fireEvent.pointerDown(viewport(), { button: 0, clientX: 40, clientY: 50 })
    const ta = await waitFor(() => editor()!)
    await userEvent.type(ta, text)
    return ta
  }

  it('T activates the text tool; clicking places an editable layer named after its text', async () => {
    render(<App />)
    expect(viewport()).not.toHaveClass('text-tool')
    await userEvent.keyboard('t')
    expect(viewport()).toHaveClass('text-tool')
    fireEvent.pointerDown(viewport(), { button: 0, clientX: 40, clientY: 50 })
    expect(viewport()).not.toHaveClass('text-tool')
    const ta = await waitFor(() => editor()!)
    await userEvent.type(ta, 'Hello')
    fireEvent.blur(ta)
    await waitFor(() => expect(editor()).toBeNull())
    expect(layerRows()).toEqual(['Hello'])
  })

  it('Text section edits are undoable and apply to the layer', async () => {
    render(<App />)
    const ta = await placeText('Hello')
    fireEvent.blur(ta)
    await waitFor(() => expect(editor()).toBeNull())
    expect(screen.getByRole('button', { name: 'Font' })).toHaveTextContent('Helvetica')
    await userEvent.click(screen.getByRole('button', { name: 'Font' }))
    await userEvent.click(screen.getByRole('option', { name: 'Georgia' }))
    expect(screen.getByRole('button', { name: 'Font' })).toHaveTextContent('Georgia')
    await userEvent.click(screen.getByRole('button', { name: 'Align center' }))
    expect(screen.getByRole('button', { name: 'Align center' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.keyboard('{Meta>}z{/Meta}')
    expect(screen.getByRole('button', { name: 'Align left' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.keyboard('{Meta>}z{/Meta}')
    expect(screen.getByRole('button', { name: 'Font' })).toHaveTextContent('Helvetica')
  })

  it('keep proportions is off by default for text layers but on for images', async () => {
    render(<App />)
    const ta = await placeText('Hello')
    fireEvent.blur(ta)
    await waitFor(() => expect(editor()).toBeNull())
    expect(screen.getByRole('button', { name: 'Keep proportions' })).toHaveAttribute('aria-pressed', 'false')
    await insertImages(PNG())
    await waitFor(() => expect(screen.getByRole('button', { name: 'Keep proportions' })).toHaveAttribute('aria-pressed', 'true'))
  })

  it('long first lines are truncated in the layer name', async () => {
    render(<App />)
    const ta = await placeText('abcdefghijklmnopqrstuvwxyz0123456789')
    fireEvent.blur(ta)
    await waitFor(() => expect(layerRows()).toEqual(['abcdefghijklmnopqrstuvwx…']))
  })

  it('Insert → Text also activates the tool', async () => {
    render(<App />)
    await menu('Insert', /^Text/)
    expect(viewport()).toHaveClass('text-tool')
  })

  it('Escape cancels the text tool', async () => {
    render(<App />)
    await userEvent.keyboard('t')
    await userEvent.keyboard('{Escape}')
    expect(viewport()).not.toHaveClass('text-tool')
  })

  it('placing text and typing nothing leaves no layer and no undo step', async () => {
    render(<App />)
    await userEvent.keyboard('t')
    fireEvent.pointerDown(viewport(), { button: 0, clientX: 40, clientY: 50 })
    const ta = await waitFor(() => editor()!)
    fireEvent.blur(ta)
    await waitFor(() => expect(editor()).toBeNull())
    expect(layerRows()).toEqual([])
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit' }))
    expect(screen.getByRole('menuitem', { name: /Undo/ })).toBeDisabled()
  })

  it('creating text is one undo step', async () => {
    render(<App />)
    const ta = await placeText('Hi')
    fireEvent.blur(ta)
    await waitFor(() => expect(layerRows()).toEqual(['Hi']))
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(layerRows()).toEqual([])
  })

  it('double-clicking text edits it; clearing all text deletes the layer (undoable)', async () => {
    render(<App />)
    const ta = await placeText('Hi')
    fireEvent.blur(ta)
    await waitFor(() => expect(layerRows()).toEqual(['Hi']))
    fireEvent.doubleClick(viewport(), { clientX: 41, clientY: 52 })
    const again = await waitFor(() => editor()!)
    expect(again).toHaveValue('Hi')
    fireEvent.change(again, { target: { value: '' } })
    fireEvent.blur(again)
    await waitFor(() => expect(layerRows()).toEqual([]))
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(layerRows()).toEqual(['Hi'])
  })

  it('keys typed into the text editor do not trigger app shortcuts', async () => {
    render(<App />)
    const zoom = document.querySelector('.zoom')!.textContent
    const ta = await placeText('t0+1') // t, 0, +, 1 are all shortcuts elsewhere
    expect(ta).toHaveValue('t0+1')
    expect(document.querySelector('.zoom')!.textContent).toBe(zoom)
  })

  const style = () => screen.getByRole('combobox', { name: 'Font style' })
  const undo = () => userEvent.keyboard('{Control>}z{/Control}')
  async function placed(text: string) {
    const ta = await placeText(text)
    fireEvent.blur(ta)
    await waitFor(() => expect(editor()).toBeNull())
  }

  it('formatting shortcuts apply to the selected text layer, one undo step each', async () => {
    render(<App />)
    await placed('Hi')
    await userEvent.keyboard('{Control>}b{/Control}{Meta>}i{/Meta}')
    expect(style()).toHaveValue('bold-italic')
    await userEvent.keyboard('{Control>}b{/Control}')
    expect(style()).toHaveValue('italic')
    await userEvent.keyboard('{Control>}{Shift>}e{/Shift}{/Control}')
    expect(screen.getByRole('button', { name: 'Align center' })).toHaveAttribute('aria-pressed', 'true')
    await undo()
    expect(screen.getByRole('button', { name: 'Align left' })).toHaveAttribute('aria-pressed', 'true')
    await undo()
    expect(style()).toHaveValue('bold-italic')
  })

  it('shortcuts change the font size', async () => {
    render(<App />)
    await placed('Hi')
    const size = () => screen.getByRole('textbox', { name: 'Size' })
    fireEvent.keyDown(window, { key: '>', code: 'Period', ctrlKey: true, shiftKey: true })
    expect(size()).toHaveValue('17')
    fireEvent.keyDown(window, { key: '<', code: 'Comma', ctrlKey: true, shiftKey: true })
    fireEvent.keyDown(window, { key: '<', code: 'Comma', ctrlKey: true, shiftKey: true })
    expect(size()).toHaveValue('15')
  })

  it('a shortcut that changes nothing adds no undo step', async () => {
    render(<App />)
    await placed('Hi')
    await userEvent.keyboard('{Control>}{Shift>}l{/Shift}{/Control}')
    await undo()
    expect(layerRows()).toEqual([])
  })

  it('shortcuts work while typing and join the edit as one undo step', async () => {
    render(<App />)
    const ta = await placeText('Hi')
    await userEvent.keyboard('{Control>}b{/Control}')
    expect(ta).toHaveStyle({ fontWeight: '700' })
    expect(ta).toHaveFocus()
    await userEvent.type(ta, '!')
    fireEvent.blur(ta)
    await waitFor(() => expect(editor()).toBeNull())
    expect(style()).toHaveValue('bold')
    await undo()
    expect(layerRows()).toEqual([])
  })

  it('formatting alone while editing existing text is undoable', async () => {
    render(<App />)
    await placed('Hi')
    fireEvent.doubleClick(viewport(), { clientX: 41, clientY: 52 })
    const ta = await waitFor(() => editor()!)
    await waitFor(() => expect(ta).toHaveFocus())
    await userEvent.keyboard('{Control>}i{/Control}')
    fireEvent.blur(ta)
    await waitFor(() => expect(editor()).toBeNull())
    expect(style()).toHaveValue('italic')
    await undo()
    expect(style()).toHaveValue('regular')
    expect(layerRows()).toEqual(['Hi'])
  })

  it('formatting shortcuts are ignored inside other inputs', async () => {
    render(<App />)
    await placed('Hi')
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Size' }), { key: 'b', ctrlKey: true })
    expect(style()).toHaveValue('regular')
  })
})

describe('View menu and theme', () => {
  it('toggles rulers and pixel grid', async () => {
    render(<App />)
    expect(document.querySelectorAll('.ruler')).toHaveLength(2)
    await menu('View', /Rulers/)
    expect(document.querySelectorAll('.ruler')).toHaveLength(0)
    await userEvent.click(screen.getByRole('menuitem', { name: 'View' }))
    expect(screen.getByRole('menuitemcheckbox', { name: /Rulers/ })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('menuitemcheckbox', { name: /Pixel Grid/ })).toHaveAttribute('aria-checked', 'true')
  })

  it('toggles smoothing of the zoomed-out preview', async () => {
    render(<App />)
    const texture = document.querySelector('.texture')!
    fireEvent.wheel(document.querySelector('.viewport')!, { deltaY: 100000, ctrlKey: true })
    expect(texture).toHaveClass('smooth')
    await menu('View', /Smooth Preview/)
    expect(texture).not.toHaveClass('smooth')
    await menu('View', /Smooth Preview/)
    expect(texture).toHaveClass('smooth')
  })

  it('theme options apply and persist', async () => {
    render(<App />)
    await menu('View', /Theme: Light/)
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(localStorage.getItem('psx-theme')).toBe('light')
    await menu('View', /Theme: Dark/)
    expect(document.documentElement.dataset.theme).toBe('dark')
    await userEvent.click(screen.getByRole('menuitem', { name: 'View' }))
    expect(screen.getByRole('menuitemcheckbox', { name: /Theme: Dark/ })).toHaveAttribute('aria-checked', 'true')
  })
})

describe('Focus selected layer', () => {
  it('/ pans and zooms to the selected layer', async () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
    try {
      render(<App />)
      await act(async () => {
        fireEvent.change(document.querySelector('input[type=file][multiple][accept="image/*"]')!, { target: { files: [PNG()] } })
      })
      await vi.waitFor(() => expect(layerRows()).toEqual(['brick']))
      const before = document.querySelector('.zoom')!.textContent
      fireEvent.keyDown(window, { key: '/' })
      await act(async () => void vi.advanceTimersByTime(1000))
      expect(document.querySelector('.zoom')!.textContent).not.toBe(before)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('Multi-selection', () => {
  const selected = () => screen.getAllByRole('listitem').map((r) => r.getAttribute('aria-selected') === 'true')
  const input = (label: string) => screen.getByText(label).closest('label')!.querySelector('input')!
  const row = (name: string) => screen.getByText(name, { selector: '.layer-name *, .layer-name' })

  async function twoImages() {
    render(<App />)
    await insertImages(PNG('a.png'), PNG('b.png')) // b ends up on top
    await waitFor(() => expect(layerRows()).toEqual(['b', 'a']))
  }

  it('⌘/Ctrl+A selects every visible, unlocked layer', async () => {
    render(<App />)
    await insertImages(PNG('a.png'), PNG('b.png'))
    await insertUV(makeFile('uv.png', 'image/png'))
    await waitFor(() => expect(layerRows()).toEqual(['b', 'a', 'uv']))
    await userEvent.keyboard('{Control>}a{/Control}')
    expect(selected()).toEqual([true, true, false]) // the locked UV layout is skipped
    expect(screen.getByLabelText('Layer properties')).toHaveTextContent('2 layers')
  })

  it('Select All is in the Edit menu and ignored while typing in a field', async () => {
    await twoImages()
    await userEvent.click(input('X'))
    await userEvent.keyboard('{Control>}a{/Control}')
    expect(selected()).toEqual([true, false]) // still just the last-imported layer: native select-all in the input
    await userEvent.keyboard('{Escape}')
    await menu('Edit', /Select All/)
    expect(selected()).toEqual([true, true])
  })

  it('Shift/⌘-click in the sidebar adds to and removes from the selection', async () => {
    await twoImages()
    expect(selected()).toEqual([true, false])
    fireEvent.click(row('a'), { shiftKey: true })
    expect(selected()).toEqual([true, true])
    fireEvent.click(row('b'), { metaKey: true })
    expect(selected()).toEqual([false, true])
    await userEvent.click(row('b'))
    expect(selected()).toEqual([true, false]) // a plain click replaces the selection
  })

  it('dragging a rectangle over the canvas selects what it touches; shift-drag adds', async () => {
    await twoImages()
    fireEvent.keyDown(window, { key: '1' })
    await userEvent.click(row('a')) // select only a (both layers occupy the same spot)
    fireEvent.pointerDown(viewport(), { button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerMove(viewport(), { clientX: 300, clientY: 270 })
    expect(document.querySelector('.marquee')).not.toBeNull()
    fireEvent.pointerUp(viewport())
    expect(selected()).toEqual([true, true])
    fireEvent.pointerDown(viewport(), { button: 0, clientX: 10, clientY: 400 })
    fireEvent.pointerUp(viewport())
    expect(selected()).toEqual([false, false])
    fireEvent.pointerDown(viewport(), { button: 0, clientX: 10, clientY: 10, shiftKey: true })
    fireEvent.pointerMove(viewport(), { clientX: 300, clientY: 270, shiftKey: true })
    fireEvent.pointerUp(viewport())
    expect(selected()).toEqual([true, true])
  })

  it('properties show shared values normally and "Multi" for differing ones; edits apply to all (one undo step)', async () => {
    await twoImages()
    await userEvent.type(input('X'), '10{Enter}') // b only
    await userEvent.keyboard('{Control>}a{/Control}')
    expect(input('X')).toHaveValue('')
    expect(input('X')).toHaveAttribute('placeholder', 'Multi')
    expect(input('Y')).toHaveValue('248')
    expect(input('W')).toHaveValue('32')
    expect(screen.queryByRole('button', { name: 'Increase X' })).toBeNull() // no stepping from "Multi"

    await userEvent.type(input('X'), '50{Enter}')
    expect(input('X')).toHaveValue('50')
    await userEvent.type(input('%'), '40{Enter}')
    expect(input('%')).toHaveValue('40')

    await userEvent.keyboard('{Control>}z{/Control}{Control>}z{/Control}')
    expect(input('X')).toHaveAttribute('placeholder', 'Multi')
    expect(input('%')).toHaveValue('100')
  })

  it('width with linked proportions keeps each layer’s own aspect ratio', async () => {
    await twoImages()
    await userEvent.keyboard('{Control>}a{/Control}')
    await userEvent.type(input('W'), '64{Enter}')
    expect(input('W')).toHaveValue('64')
    expect(input('H')).toHaveValue('32')
  })

  it('flip buttons set all layers (mixed state counts as off)', async () => {
    await twoImages()
    await userEvent.click(screen.getByTitle('Mirror horizontally')) // b only
    await userEvent.keyboard('{Control>}a{/Control}')
    const flip = screen.getByTitle('Mirror horizontally')
    expect(flip).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(flip)
    expect(flip).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(flip)
    expect(flip).toHaveAttribute('aria-pressed', 'false')
  })

  it('Backspace deletes the whole selection; undo restores it', async () => {
    await twoImages()
    await userEvent.keyboard('{Control>}a{/Control}{Backspace}')
    expect(layerRows()).toEqual([])
    expect(screen.queryByLabelText('Layer properties')).toBeNull()
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(layerRows()).toEqual(['b', 'a'])
  })

  it('dragging one of several selected layers moves them all as one undo step', async () => {
    await twoImages()
    fireEvent.keyDown(window, { key: '1' })
    await userEvent.keyboard('{Control>}a{/Control}')
    fireEvent.pointerDown(viewport(), { button: 0, clientX: 250, clientY: 256 })
    fireEvent.pointerMove(viewport(), { altKey: true, clientX: 260, clientY: 256 })
    fireEvent.pointerUp(viewport())
    expect(input('X')).toHaveValue('250') // both moved, so they still agree
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(input('X')).toHaveValue('240')
  })

  describe('with text and images together', () => {
    async function textAndImage() {
      render(<App />)
      await insertImages(PNG('pic.png'))
      await waitFor(() => expect(layerRows()).toEqual(['pic']))
      await userEvent.keyboard('t')
      fireEvent.pointerDown(viewport(), { button: 0, clientX: 40, clientY: 50 })
      const ta = await waitFor(() => editor()!)
      await userEvent.type(ta, 'Hello')
      fireEvent.blur(ta)
      await waitFor(() => expect(layerRows()).toEqual(['Hello', 'pic']))
      await userEvent.keyboard('{Control>}a{/Control}')
    }

    it('still shows the Text section and applies text edits only to text layers', async () => {
      await textAndImage()
      expect(screen.getByRole('button', { name: 'Font' })).toBeInTheDocument()
      await userEvent.type(screen.getByLabelText('Size'), '30{Enter}')
      expect(screen.getByLabelText('Size')).toHaveValue('30')
      await userEvent.click(row('pic'))
      expect(screen.queryByRole('button', { name: 'Font' })).toBeNull()
      await userEvent.click(row('Hello'))
      expect(screen.getByLabelText('Size')).toHaveValue('30')
    })

    it('text fields show "Multi" when several text layers differ', async () => {
      await textAndImage()
      await userEvent.type(screen.getByLabelText('Size'), '30{Enter}')
      // a second text layer with the default size
      await userEvent.keyboard('t')
      fireEvent.pointerDown(viewport(), { button: 0, clientX: 40, clientY: 150 })
      const ta = await waitFor(() => editor()!)
      await userEvent.type(ta, 'World')
      fireEvent.blur(ta)
      await waitFor(() => expect(layerRows()).toEqual(['World', 'Hello', 'pic']))
      await userEvent.keyboard('{Control>}a{/Control}')
      expect(screen.getByLabelText('Size')).toHaveAttribute('placeholder', 'Multi')
      expect(screen.getByLabelText('Size')).toHaveValue('')
      expect(screen.getByRole('combobox', { name: 'Font style' })).toHaveValue('regular')
      await userEvent.type(screen.getByLabelText('Size'), '20{Enter}')
      expect(screen.getByLabelText('Size')).toHaveValue('20')
    })
  })
})

describe('Context menu, clipboard and layer order', () => {
  const rows = () => document.querySelectorAll('.layers .layer')
  const rightClick = (el: Element, x = 260, y = 256) => fireEvent.contextMenu(el, { clientX: x, clientY: y })
  const ctx = () => screen.queryByRole('menu')
  const item = (name: RegExp | string) => within(screen.getByRole('menu')).getByRole('menuitem', { name })

  async function twoLayers() {
    render(<App />)
    await insertImages(PNG('one.png'))
    await waitFor(() => expect(layerRows()).toEqual(['one']))
    await insertImages(PNG('two.png'))
    await waitFor(() => expect(layerRows()).toEqual(['two', 'one']))
  }

  it('never lets the browser context menu through', () => {
    render(<App />)
    const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    document.body.dispatchEvent(e)
    expect(e.defaultPrevented).toBe(true)
  })

  it('right-clicking a layer row selects it and shows the layer menu', async () => {
    await twoLayers()
    rightClick(rows()[1])
    expect(rows()[1]).toHaveAttribute('aria-selected', 'true')
    expect(within(screen.getByRole('menu')).getAllByRole('menuitem').map((m) => m.querySelector('.label')!.textContent)).toEqual([
      'Cut', 'Copy', 'Paste here', 'Delete', 'Bring forward', 'Send backward', 'Group selection', 'Ungroup', 'Lock layer', 'Hide layer',
    ])
  })

  it('right-clicking empty canvas offers only Paste here, disabled until something is copied', async () => {
    render(<App />)
    rightClick(viewport(), 5, 5)
    expect(within(screen.getByRole('menu')).getAllByRole('menuitem')).toHaveLength(1)
    expect(item(/Paste here/)).toBeDisabled()
  })

  it('closes on Escape and on an outside click', async () => {
    await twoLayers()
    rightClick(rows()[0])
    await userEvent.keyboard('{Escape}')
    expect(ctx()).toBeNull()
    rightClick(rows()[0])
    fireEvent.pointerDown(document.body)
    expect(ctx()).toBeNull()
  })

  it('Delete removes the layer; undo restores it', async () => {
    await twoLayers()
    rightClick(rows()[0])
    await userEvent.click(item(/Delete/))
    expect(layerRows()).toEqual(['one'])
    expect(ctx()).toBeNull()
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(layerRows()).toEqual(['two', 'one'])
  })

  it('Bring forward / Send backward reorder, are disabled at the ends, and undo', async () => {
    await twoLayers()
    rightClick(rows()[0])
    expect(item(/Bring forward/)).toBeDisabled()
    await userEvent.click(item(/Send backward/))
    expect(layerRows()).toEqual(['one', 'two'])
    rightClick(rows()[1])
    expect(item(/Send backward/)).toBeDisabled()
    await userEvent.click(item(/Bring forward/))
    expect(layerRows()).toEqual(['two', 'one'])
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(layerRows()).toEqual(['one', 'two'])
  })

  it('Lock and Hide toggle (and flip their labels); undoable', async () => {
    await twoLayers()
    rightClick(rows()[0])
    await userEvent.click(item('Lock layer'))
    expect(screen.getAllByRole('button', { name: 'Unlock layer' })).toHaveLength(1)
    rightClick(rows()[0])
    await userEvent.click(item('Hide layer'))
    expect(screen.getAllByRole('button', { name: 'Show layer' })).toHaveLength(1)
    rightClick(rows()[0])
    expect(item('Unlock layer')).toBeInTheDocument()
    expect(item('Show layer')).toBeInTheDocument()
    await userEvent.click(item('Unlock layer'))
    expect(screen.queryAllByRole('button', { name: 'Unlock layer' })).toHaveLength(0)
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(screen.getAllByRole('button', { name: 'Unlock layer' })).toHaveLength(1)
  })

  it('right-clicking a locked layer on the canvas still opens its menu (so it can be unlocked)', async () => {
    render(<App />)
    await insertImages(PNG())
    await waitFor(() => expect(layerRows()).toEqual(['brick']))
    await userEvent.click(screen.getByRole('button', { name: 'Lock layer' }))
    fireEvent.keyDown(window, { key: '1' })
    rightClick(viewport())
    expect(item('Unlock layer')).toBeInTheDocument()
  })

  it('a locked layer can still be edited from the properties panel, and undone', async () => {
    render(<App />)
    await insertImages(PNG())
    await waitFor(() => expect(layerRows()).toEqual(['brick']))
    await userEvent.click(screen.getByRole('button', { name: 'Lock layer' }))
    await userEvent.click(screen.getAllByRole('listitem')[0])
    const x = screen.getByLabelText('X') as HTMLInputElement
    const before = x.value
    await userEvent.clear(x)
    await userEvent.type(x, '7{Enter}')
    expect(x.value).toBe('7')
    fireEvent.keyDown(window, { key: 'z', metaKey: true })
    expect((screen.getByLabelText('X') as HTMLInputElement).value).toBe(before)
  })

  it('Copy then Paste here puts an exact copy at the clicked point, on top and selected', async () => {
    await twoLayers()
    rightClick(rows()[1]) // "one"
    await userEvent.click(item(/Copy/))
    expect(layerRows()).toEqual(['two', 'one'])
    fireEvent.keyDown(window, { key: '1' })
    rightClick(viewport(), 400, 300)
    await userEvent.click(item(/Paste here/))
    expect(layerRows()).toEqual(['one', 'two', 'one'])
    expect(rows()[0]).toHaveAttribute('aria-selected', 'true')
    expect(rows()[2]).toHaveAttribute('aria-selected', 'false')
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(layerRows()).toEqual(['two', 'one'])
  })

  it('Cut removes the layers and Paste (Edit menu) brings them back as new layers', async () => {
    await twoLayers()
    rightClick(rows()[0])
    await userEvent.click(item(/Cut/))
    expect(layerRows()).toEqual(['one'])
    await menu('Edit', /^Paste/)
    expect(layerRows()).toEqual(['two', 'one'])
  })

  it('Cmd/Ctrl+C, X and V work on the whole selection; ignored inside inputs', async () => {
    await twoLayers()
    await userEvent.keyboard('{Control>}a{/Control}')
    await userEvent.keyboard('{Control>}c{/Control}')
    fireEvent.paste(document.body)
    expect(layerRows()).toEqual(['two', 'one', 'two', 'one'])
    await userEvent.keyboard('{Control>}x{/Control}')
    expect(layerRows()).toEqual(['two', 'one'])
    await userEvent.click(rows()[0].querySelector('.layer-name')!)
    await userEvent.dblClick(rows()[0].querySelector('.layer-name')!)
    const input = document.querySelector('.layer input') as HTMLInputElement
    fireEvent.paste(input)
    await userEvent.keyboard('{Control>}x{/Control}')
    expect(document.querySelectorAll('.layer')).toHaveLength(2)
  })

  it('pasting something copied elsewhere does not paste the stale in-app copy', async () => {
    await twoLayers()
    await userEvent.keyboard('{Control>}a{/Control}')
    await userEvent.keyboard('{Control>}c{/Control}')
    fireEvent.paste(document.body, { clipboardData: { files: [], getData: () => 'from another app' } })
    expect(layerRows()).toEqual(['two', 'one'])
  })

  it('pasting our own copy back keeps the layers even though the browser hands over a re-encoded PNG', async () => {
    await twoLayers()
    await userEvent.keyboard('{Control>}a{/Control}')
    await userEvent.keyboard('{Control>}c{/Control}')
    // Both layers are 32×16 at the origin, so the copied group is 32×16; the PNG's bytes are irrelevant.
    const png = makeFile('image.png', 'image/png', 'different bytes')
    fireEvent.paste(document.body, { clipboardData: { files: [png], getData: () => '' } })
    await waitFor(() => expect(layerRows()).toEqual(['two', 'one', 'two', 'one']))
  })

  it('an image from another app (different size) becomes a new image layer instead', async () => {
    await twoLayers()
    await userEvent.keyboard('{Control>}a{/Control}')
    await userEvent.keyboard('{Control>}c{/Control}')
    vi.stubGlobal('createImageBitmap', async () => fakeBitmap(7, 7))
    fireEvent.paste(document.body, { clipboardData: { files: [makeFile('shot.png', 'image/png')], getData: () => '' } })
    await waitFor(() => expect(layerRows()).toEqual(['shot', 'two', 'one']))
  })
})

describe('Groups and the Arrange menu', () => {
  const rows = () => [...document.querySelectorAll('.layers .layer')] as HTMLElement[]
  const names = () => rows().map((r) => r.textContent)
  const rightClick = (el: Element) => fireEvent.contextMenu(el, { clientX: 260, clientY: 256 })
  const ctxItem = (name: RegExp | string) => within(screen.getByRole('menu')).getByRole('menuitem', { name })

  async function layers(...n: string[]) {
    render(<App />)
    for (const name of n) {
      await insertImages(PNG(`${name}.png`))
      await waitFor(() => expect(layerRows()).toContain(name))
    }
  }

  async function groupAll() {
    await userEvent.keyboard('{Control>}a{/Control}')
    await menu('Arrange', 'Group')
  }

  it('Arrange has the layer-order, visibility/lock and group items, disabled with no selection', async () => {
    await layers('a')
    await userEvent.keyboard('{Escape}')
    fireEvent.click(screen.getByRole('list')) // deselect
    await userEvent.click(screen.getByRole('menuitem', { name: 'Arrange' }))
    const labels = within(screen.getByRole('menu')).getAllByRole('menuitem').map((i) => i.textContent)
    expect(labels).toEqual(['Bring forward', 'Bring to front', 'Send backward', 'Send to back', 'Hide layer', 'Lock layer', 'Group', 'Ungroup'])
    expect(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Group' })).toBeDisabled()
  })

  it('Bring to front / Send to back move the selection all the way (undoable)', async () => {
    await layers('a', 'b', 'c') // c, b, a
    fireEvent.click(screen.getByText('a'))
    await menu('Arrange', 'Bring to front')
    expect(names()).toEqual(['a', 'c', 'b'])
    await menu('Arrange', 'Send to back')
    expect(names()).toEqual(['c', 'b', 'a'])
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(names()).toEqual(['a', 'c', 'b'])
  })

  it('copy/paste of a whole group pastes a new group, undoable', async () => {
    await layers('a', 'b')
    await groupAll()
    expect(names()).toEqual(['Group'])
    await menu('Edit', 'Copy')
    await menu('Edit', 'Paste')
    expect(names()).toEqual(['Group', 'Group'])
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(names()).toEqual(['Group'])
  })

  it('Group nests the selection in a closed "Group" folder, undoable; Ungroup restores', async () => {
    await layers('a', 'b')
    await groupAll()
    expect(names()).toEqual(['Group'])
    expect(rows()[0]).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(screen.getByRole('button', { name: 'Expand group' }))
    expect(names()).toEqual(['Group', 'b', 'a'])
    await menu('Arrange', 'Ungroup')
    expect(names()).toEqual(['b', 'a'])
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(names()).toEqual(['Group', 'b', 'a'])
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(names()).toEqual(['b', 'a'])
  })

  it('a single layer names the group after itself; the group sits where the lowest layer was', async () => {
    await layers('a', 'b', 'c') // c, b, a
    fireEvent.click(screen.getByText('b'))
    rightClick(rows()[1])
    await userEvent.click(ctxItem('Group selection'))
    expect(names()).toEqual(['c', 'b', 'a'])
    expect(rows()[1]).toHaveAttribute('aria-label', 'Group b')
    fireEvent.click(screen.getByText('c'), { shiftKey: true })
    fireEvent.click(screen.getByText('a'), { shiftKey: true })
    await menu('Arrange', 'Group')
    expect(names()).toEqual(['Group'])
  })

  it('double-clicking a group renames it', async () => {
    await layers('a', 'b')
    await groupAll()
    fireEvent.doubleClick(screen.getByText('Group'))
    await userEvent.keyboard('{Control>}a{/Control}Walls{Enter}')
    expect(names()).toEqual(['Walls'])
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(names()).toEqual(['Group'])
  })

  it('hiding and locking a group applies to its layers on the canvas, and undoes', async () => {
    await layers('a', 'b')
    await groupAll()
    await userEvent.click(screen.getByRole('button', { name: 'Hide group' }))
    expect(screen.getByRole('button', { name: 'Show group' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Lock group' }))
    expect(screen.getByRole('button', { name: 'Unlock group' })).toBeInTheDocument()
    // Hidden/locked layers can't be selected on the canvas: Select All has nothing to pick.
    await userEvent.keyboard('{Control>}a{/Control}')
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toBeInTheDocument()
    await userEvent.keyboard('{Control>}z{/Control}{Control>}z{/Control}')
    expect(screen.getByRole('button', { name: 'Hide group' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lock group' })).toBeInTheDocument()
  })

  it('Hide layer / Lock layer act on a whole selected group, not its layers', async () => {
    await layers('a', 'b')
    await groupAll()
    await menu('Arrange', 'Hide layer')
    expect(screen.getByRole('button', { name: 'Show group' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Expand group' }))
    expect(screen.getAllByRole('button', { name: 'Hide layer' })).toHaveLength(2)
  })

  it('Ungroup keeps what the group hid or locked', async () => {
    await layers('a', 'b')
    await groupAll()
    await userEvent.click(screen.getByRole('button', { name: 'Lock group' }))
    await menu('Arrange', 'Ungroup')
    expect(screen.getAllByRole('button', { name: 'Unlock layer' })).toHaveLength(2)
  })

  it('dragging a handle of the group box resizes all its layers in one undo step', async () => {
    render(<App />)
    const drag = (el: Element, from: [number, number], to: [number, number]) => {
      fireEvent.pointerDown(el, { button: 0, clientX: from[0], clientY: from[1], altKey: true })
      fireEvent.pointerMove(viewport(), { clientX: to[0], clientY: to[1], altKey: true })
      fireEvent.pointerUp(viewport(), { clientX: to[0], clientY: to[1] })
    }
    await userEvent.keyboard('r')
    drag(viewport(), [10, 10], [50, 50])
    await userEvent.keyboard('r')
    drag(viewport(), [70, 70], [110, 90])
    await groupAll()
    const box = () => {
      const { width, height } = screen.getByTestId('group-outline').style
      return [parseFloat(width), parseFloat(height)]
    }
    const [w, h] = box()
    const corner = screen.getByTestId('group-outline').querySelectorAll('.handle')[3]
    drag(corner, [110, 90], [60, 50])
    expect(box()).toEqual([w / 2, h / 2])
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(box()).toEqual([w, h])
  })

  it('deleting every layer of a group removes the group', async () => {
    await layers('a', 'b')
    await groupAll()
    await userEvent.keyboard('{Backspace}')
    expect(names()).toEqual([])
  })

  it('dragging a layer onto a closed group puts it inside', async () => {
    await layers('a', 'b', 'c') // c, b, a
    fireEvent.click(screen.getByText('b'))
    fireEvent.click(screen.getByText('a'), { shiftKey: true })
    await menu('Arrange', 'Group') // c, Group[b, a]
    const dt = { effectAllowed: '', setData: () => {}, types: [] as string[] }
    const [c, g] = rows()
    g.getBoundingClientRect = () => ({ top: 0, height: 20 }) as DOMRect
    fireEvent.dragStart(c, { dataTransfer: dt })
    const ev = createEvent.dragOver(g, { dataTransfer: dt })
    Object.defineProperty(ev, 'clientY', { value: 10 })
    fireEvent(g, ev)
    fireEvent.drop(g, { dataTransfer: dt })
    expect(names()).toEqual(['Group', 'c', 'b', 'a']) // opened to show it
  })

  it('dragging one of several selected layers in the sidebar reorders them all, in one undo step', async () => {
    await layers('a', 'b', 'c') // c, b, a
    const [c, b, a] = rows()
    fireEvent.click(c)
    fireEvent.click(b, { metaKey: true })
    const dt = { effectAllowed: '', setData: () => {}, types: [] as string[] }
    fireEvent.dragStart(b, { dataTransfer: dt })
    fireEvent.dragOver(a, { dataTransfer: dt }) // zero-height row → after it
    fireEvent.drop(a, { dataTransfer: dt })
    expect(names()).toEqual(['a', 'c', 'b'])
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(names()).toEqual(['c', 'b', 'a'])
  })
})

describe('Shapes', () => {
  const insertShape = async (menuItem: string) => {
    await userEvent.click(screen.getByRole('menuitem', { name: 'Insert' }))
    await userEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: /^Shapes/ }))
    await userEvent.click(within(screen.getByRole('menu', { name: 'Shapes' })).getByRole('menuitem', { name: new RegExp(`^${menuItem}`) }))
  }
  const draw = (from: [number, number], to: [number, number]) => {
    fireEvent.pointerDown(viewport(), { button: 0, clientX: from[0], clientY: from[1] })
    fireEvent.pointerMove(viewport(), { clientX: to[0], clientY: to[1] })
    fireEvent.pointerUp(viewport(), { clientX: to[0], clientY: to[1] })
  }

  it('Insert → Shapes lists every shape, with hotkeys on rectangle, oval and line', async () => {
    render(<App />)
    await userEvent.click(screen.getByRole('menuitem', { name: 'Insert' }))
    await userEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: /^Shapes/ }))
    const items = within(screen.getByRole('menu', { name: 'Shapes' })).getAllByRole('menuitem').map((i) => i.textContent)
    expect(items).toEqual(['Rectangle' + 'R', 'Oval' + 'O', 'Line' + 'L', 'Triangle', 'Star', 'Polygon'])
  })

  it('choosing a shape enters insert mode with a crosshair and a hint following the cursor', async () => {
    render(<App />)
    await insertShape('Oval')
    expect(viewport()).toHaveClass('shape-tool')
    expect(screen.queryByTestId('shape-cursor')).toBeNull()
    fireEvent.pointerMove(viewport(), { clientX: 50, clientY: 50 })
    expect(screen.getByTestId('shape-cursor')).toBeInTheDocument()
  })

  it.each([['r', 'Rectangle'], ['o', 'Oval'], ['l', 'Line']])('the %s key draws a %s by dragging', async (key, name) => {
    render(<App />)
    await userEvent.keyboard(key)
    expect(viewport()).toHaveClass('shape-tool')
    draw([10, 20], [70, 60])
    expect(layerRows()).toEqual([name])
    // one-shot: insert mode ends once drawing starts
    expect(viewport()).not.toHaveClass('shape-tool')
    expect(screen.getByLabelText('Layer properties')).toBeInTheDocument()
  })

  it('sizes the layer from the drag and sets the default fill and border', async () => {
    render(<App />)
    await userEvent.keyboard('r')
    draw([10, 20], [70, 60])
    const props = screen.getByLabelText('Layer properties')
    const val = (label: string) => (screen.getByText(label, { selector: '.num-label' }).closest('label')!.querySelector('input') as HTMLInputElement).value
    expect([val('X'), val('Y'), val('W'), val('H')]).toEqual(['10', '20', '60', '40'])
    expect(within(props).getByRole('button', { name: 'Fill color' })).toBeInTheDocument()
    expect(within(props).getByText('Border')).toBeInTheDocument()
  })

  it('a plain click places a default-size shape, and the drawing is one undo step', async () => {
    render(<App />)
    await userEvent.keyboard('r')
    fireEvent.pointerDown(viewport(), { button: 0, clientX: 100, clientY: 100 })
    fireEvent.pointerUp(viewport(), { clientX: 100, clientY: 100 })
    expect(layerRows()).toEqual(['Rectangle'])
    const w = screen.getByText('W', { selector: '.num-label' }).closest('label')!.querySelector('input')!
    expect(w).toHaveValue('64')
    await userEvent.keyboard('{Meta>}z{/Meta}')
    expect(layerRows()).toEqual([])
    await userEvent.keyboard('{Meta>}{Shift>}z{/Shift}{/Meta}')
    expect(layerRows()).toEqual(['Rectangle'])
  })

  it('Escape cancels insert mode; text and shape tools replace each other', async () => {
    render(<App />)
    await userEvent.keyboard('r')
    await userEvent.keyboard('{Escape}')
    expect(viewport()).not.toHaveClass('shape-tool')
    await userEvent.keyboard('r')
    await userEvent.keyboard('t')
    expect(viewport()).toHaveClass('text-tool')
    expect(viewport()).not.toHaveClass('shape-tool')
    await userEvent.keyboard('o')
    expect(viewport()).toHaveClass('shape-tool')
    expect(viewport()).not.toHaveClass('text-tool')
  })

  it('shape hotkeys are ignored while typing in a field', async () => {
    render(<App />)
    await userEvent.keyboard('r')
    draw([10, 10], [50, 50])
    await userEvent.click(screen.getByText('X', { selector: '.num-label' }).closest('label')!.querySelector('input')!)
    await userEvent.keyboard('o')
    expect(viewport()).not.toHaveClass('shape-tool')
  })

  it('Triangle, Star and Polygon insert from the menu', async () => {
    render(<App />)
    for (const name of ['Triangle', 'Star', 'Polygon']) {
      await insertShape(name)
      draw([10, 10], [60, 60])
    }
    expect(layerRows()).toEqual(['Polygon', 'Star', 'Triangle'])
  })

  it('shows the Shape section with kind-specific controls and edits redraw the layer', async () => {
    render(<App />)
    await insertShape('Star')
    draw([10, 10], [60, 60])
    const section = screen.getByRole('region', { name: 'Shape' })
    expect(within(section).getByRole('slider', { name: 'Corners' })).toHaveValue('0')
    expect(within(section).getByRole('slider', { name: 'Points' })).toHaveValue('5')
    expect(within(section).getByRole('slider', { name: 'Center distance' })).toHaveValue('40')
    expect(within(section).queryByRole('slider', { name: 'Sides' })).toBeNull()
    fireEvent.change(within(section).getByRole('slider', { name: 'Points' }), { target: { value: '8' } })
    expect(within(section).getByRole('slider', { name: 'Points' })).toHaveValue('8')
    await userEvent.keyboard('{Meta>}z{/Meta}')
    expect(within(screen.getByRole('region', { name: 'Shape' })).getByRole('slider', { name: 'Points' })).toHaveValue('5')
  })

  it('shapes are copied and pasted with their settings', async () => {
    render(<App />)
    await userEvent.keyboard('r')
    draw([10, 10], [60, 60])
    await userEvent.keyboard('{Meta>}c{/Meta}')
    fireEvent.paste(document.body)
    await waitFor(() => expect(layerRows()).toEqual(['Rectangle', 'Rectangle']))
  })
})


describe('Persistence', () => {
  const stored = () => readAutosave().then((r) => r && JSON.parse(r.json))
  /** A project file as the user would have on disk. */
  const psxc = (name = 'Saved wall', layerName = 'brick') =>
    makeFile('wall.psxc', '', projectToJson({ ...createProject(64, 64, name), layers: [makeLayer({ name: layerName })] }))
  const openThroughInput = async (file: File) => {
    const input = document.querySelector('input[type=file][accept=".psxc"]') as HTMLInputElement
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } })
    })
  }
  const leave = () => {
    const e = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(e)
    return e.defaultPrevented
  }
  const status = () => screen.queryByRole('status')?.textContent
  /** Pretends the browser can save to a chosen file. */
  const stubSavePicker = () => {
    const write = vi.fn(async () => {})
    const handle = { name: 'a.psxc', createWritable: async () => ({ write, close: async () => {} }), getFile: vi.fn() }
    const picker = vi.fn(async () => handle)
    vi.stubGlobal('showSaveFilePicker', picker)
    return { picker, write }
  }

  it('does not autosave a new, untouched project', async () => {
    render(<App />)
    await new Promise((r) => setTimeout(r, 600))
    expect(await readAutosave()).toBeNull()
    expect(status()).toBeUndefined()
  })

  it('autosaves after a change, showing Saving... then Autosaved', async () => {
    render(<App />)
    await insertImages(PNG())
    await waitFor(() => expect(status()).toBe('Saving...'))
    await waitFor(() => expect(status()).toBe('Autosaved'))
    const data = await stored()
    expect(data.project.layers.map((l: { name: string }) => l.name)).toEqual(['brick'])
    expect((await readAutosave())!.dirty).toBe(true)
  })

  it('restores the last project on startup, still unsaved', async () => {
    await writeAutosave({ json: projectToJson({ ...createProject(64, 32, 'Recovered'), layers: [makeLayer({ name: 'kept' })] }), dirty: true })
    render(<App />)
    await waitFor(() => expect(layerRows()).toEqual(['kept']))
    expect(screen.getByText('64×32')).toBeInTheDocument()
    expect(screen.getByText('Recovered', { selector: '.sidebar-title *' })).toBeInTheDocument()
    expect(leave()).toBe(true)
  })

  it('a restored project that had been saved is not unsaved', async () => {
    await writeAutosave({ json: projectToJson({ ...createProject(64, 32, 'Clean'), layers: [makeLayer({ name: 'kept' })] }), dirty: false })
    render(<App />)
    await waitFor(() => expect(layerRows()).toEqual(['kept']))
    expect(leave()).toBe(false)
  })

  it('starting a fresh project clears the autosave so it is not restored next time', async () => {
    render(<App />)
    await insertImages(PNG())
    await waitFor(() => expect(status()).toBe('Autosaved'))
    await menu('File', /New Project/)
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(async () => expect(await readAutosave()).toBeNull())
  })

  it('warns before leaving only while there are unsaved changes', async () => {
    render(<App />)
    expect(leave()).toBe(false)
    await insertImages(PNG())
    await waitFor(() => expect(leave()).toBe(true))
    await waitFor(() => expect(status()).toBe('Autosaved'))
    expect(leave()).toBe(true) // the autosave doesn't count as saved
  })

  it('undoing back to a clean state is no longer unsaved', async () => {
    render(<App />)
    await insertImages(PNG())
    await waitFor(() => expect(leave()).toBe(true))
    await userEvent.keyboard('{Meta>}z{/Meta}')
    await waitFor(() => expect(leave()).toBe(false))
  })

  it('File → Save writes the file, marks the project saved, and ⌘S does the same', async () => {
    const { picker, write } = stubSavePicker()
    render(<App />)
    await insertImages(PNG())
    await waitFor(() => expect(leave()).toBe(true))
    await menu('File', /^Save$/)
    await waitFor(() => expect(leave()).toBe(false))
    expect(picker).toHaveBeenCalledTimes(1)
    expect(write).toHaveBeenCalledTimes(1)
    // the autosave follows, now recorded as saved
    await waitFor(async () => expect((await readAutosave())!.dirty).toBe(false))
    // a later change is unsaved again; ⌘S overwrites without asking again
    await userEvent.keyboard('{Meta>}z{/Meta}')
    await waitFor(() => expect(leave()).toBe(true))
    await userEvent.keyboard('{Meta>}s{/Meta}')
    await waitFor(() => expect(leave()).toBe(false))
    expect(picker).toHaveBeenCalledTimes(1)
    expect(write).toHaveBeenCalledTimes(2)
  })

  it('Save As asks where to save again', async () => {
    const { picker } = stubSavePicker()
    render(<App />)
    await menu('File', /^Save$/)
    await waitFor(() => expect(picker).toHaveBeenCalledTimes(1))
    await menu('File', /Save As/)
    await waitFor(() => expect(picker).toHaveBeenCalledTimes(2))
  })

  it('a cancelled save leaves the project unsaved', async () => {
    vi.stubGlobal('showSaveFilePicker', async () => {
      throw new DOMException('no', 'AbortError')
    })
    render(<App />)
    await insertImages(PNG())
    await waitFor(() => expect(leave()).toBe(true))
    await menu('File', /^Save$/)
    expect(leave()).toBe(true)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows an error when saving fails', async () => {
    vi.stubGlobal('showSaveFilePicker', async () => {
      throw new Error('disk full')
    })
    render(<App />)
    await menu('File', /^Save$/)
    expect(await screen.findByRole('alert')).toHaveTextContent('disk full')
  })

  it('File → Open loads a project file directly when nothing is unsaved', async () => {
    render(<App />)
    await menu('File', /Open/)
    await openThroughInput(psxc())
    await waitFor(() => expect(layerRows()).toEqual(['brick']))
    expect(screen.getByText('Saved wall', { selector: '.sidebar-title *' })).toBeInTheDocument()
    expect(screen.getByText('64×64')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(leave()).toBe(false) // opened projects start out saved
  })

  it('an opened project is autosaved so the next start brings it back', async () => {
    render(<App />)
    await openThroughInput(psxc())
    await waitFor(() => expect(status()).toBe('Autosaved'))
    expect((await readAutosave())!.dirty).toBe(false)
  })

  it('asks before opening a file over unsaved changes; cancelling keeps the current project', async () => {
    render(<App />)
    await insertImages(PNG())
    await waitFor(() => expect(layerRows()).toEqual(['brick']))
    await openThroughInput(psxc('Other', 'other'))
    const dialog = await screen.findByRole('dialog', { name: 'Discard unsaved changes?' })
    expect(dialog).toHaveTextContent('wall.psxc')
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(layerRows()).toEqual(['brick'])
    expect(leave()).toBe(true)
  })

  it('confirming discards the unsaved changes and loads the file', async () => {
    render(<App />)
    await insertImages(PNG())
    await waitFor(() => expect(layerRows()).toEqual(['brick']))
    await openThroughInput(psxc('Other', 'other'))
    await userEvent.click(await screen.findByRole('button', { name: 'Discard changes' }))
    await waitFor(() => expect(layerRows()).toEqual(['other']))
    expect(leave()).toBe(false)
    // history belongs to the old project
    await userEvent.keyboard('{Meta>}z{/Meta}')
    expect(layerRows()).toEqual(['other'])
  })

  it('does not ask when the project was saved since its last change', async () => {
    stubSavePicker()
    render(<App />)
    await insertImages(PNG())
    await menu('File', /^Save$/)
    await waitFor(() => expect(leave()).toBe(false))
    await openThroughInput(psxc('Other', 'other'))
    await waitFor(() => expect(layerRows()).toEqual(['other']))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens a .psxc dropped on the page instead of offering to import it', async () => {
    render(<App />)
    const e = new Event('drop', { cancelable: true }) as Event & { dataTransfer: unknown }
    e.dataTransfer = { types: ['Files'], files: [psxc('Dropped', 'dragged')] }
    await act(async () => {
      window.dispatchEvent(e)
    })
    await waitFor(() => expect(layerRows()).toEqual(['dragged']))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('reports files that are not projects and keeps the current project', async () => {
    render(<App />)
    await insertImages(PNG())
    await waitFor(() => expect(layerRows()).toEqual(['brick']))
    await openThroughInput(makeFile('bad.psxc', '', 'not json'))
    expect(await screen.findByRole('alert')).toHaveTextContent('bad.psxc')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(layerRows()).toEqual(['brick'])
  })

  it('File → New Project asks before discarding unsaved changes, and not when nothing changed', async () => {
    render(<App />)
    await menu('File', /New Project/)
    expect(screen.queryByRole('dialog', { name: 'Discard unsaved changes?' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await insertImages(PNG())
    await waitFor(() => expect(layerRows()).toEqual(['brick']))
    await menu('File', /New Project/)
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(layerRows()).toEqual(['brick'])
    expect(screen.queryByRole('heading', { name: 'New Project' })).toBeNull()
  })

  it('⌘S and ⌘O are ignored while typing in a field', async () => {
    const { picker } = stubSavePicker()
    render(<App />)
    await insertImages(PNG())
    await waitFor(() => expect(layerRows()).toEqual(['brick']))
    await userEvent.click(screen.getAllByRole('listitem')[0])
    const field = document.querySelector('input[type=text], input:not([type])') as HTMLInputElement
    field.focus()
    fireEvent.keyDown(field, { key: 's', metaKey: true })
    fireEvent.keyDown(field, { key: 'o', metaKey: true })
    expect(picker).not.toHaveBeenCalled()
  })
})

describe('Toolbox and pencil', () => {
  it('Insert → Drawing activates the pencil', async () => {
    render(<App />)
    await menu('Insert', /^Drawing/)
    expect(screen.getByRole('combobox', { name: 'Tool' })).toHaveValue('pencil')
    expect(viewport()).toHaveClass('pencil-tool')
  })

  const size = (n: 'W' | 'H') => screen.getByRole('textbox', { name: n }) as HTMLInputElement
  const pick = (tool: string) => userEvent.selectOptions(screen.getByRole('combobox', { name: 'Tool' }), tool)
  const scribble = (from: [number, number], to: [number, number]) => {
    fireEvent.pointerDown(viewport(), { button: 0, clientX: from[0], clientY: from[1] })
    fireEvent.pointerMove(viewport(), { clientX: to[0], clientY: to[1] })
    fireEvent.pointerUp(viewport())
  }

  it('shows a toolbox with the Select tool by default and no pencil section', () => {
    render(<App />)
    expect(screen.getByRole('group', { name: 'Toolbox' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Tool' })).toHaveValue('select')
    expect(screen.queryByRole('region', { name: 'Pencil' })).toBeNull()
    expect(viewport()).not.toHaveClass('pencil-tool')
  })

  it('choosing Pencil adds its section and the pencil cursor; Select removes them', async () => {
    render(<App />)
    await pick('pencil')
    expect(screen.getByRole('region', { name: 'Pencil' })).toBeInTheDocument()
    expect(viewport()).toHaveClass('pencil-tool')
    await pick('select')
    expect(screen.queryByRole('region', { name: 'Pencil' })).toBeNull()
    expect(viewport()).not.toHaveClass('pencil-tool')
  })

  it('the first stroke creates a selected "Drawing" layer, and undo removes it', async () => {
    render(<App />)
    await pick('pencil')
    scribble([10, 10], [40, 10])
    expect(layerRows()).toEqual(['Drawing'])
    expect(document.querySelector('.layer.selected')).not.toBeNull()
    await userEvent.keyboard('{Meta>}z{/Meta}')
    expect(layerRows()).toEqual([])
  })

  it('another stroke extends the selected drawing instead of adding a layer; each stroke undoes separately', async () => {
    render(<App />)
    await pick('pencil')
    scribble([10, 10], [40, 10])
    scribble([10, 30], [40, 30])
    expect(layerRows()).toEqual(['Drawing'])
    await userEvent.keyboard('{Meta>}z{/Meta}')
    expect(layerRows()).toEqual(['Drawing'])
    await userEvent.keyboard('{Meta>}z{/Meta}')
    expect(layerRows()).toEqual([])
  })

  it('painting over pixels that already look that way leaves no undo step', async () => {
    render(<App />)
    await pick('pencil')
    scribble([10, 10], [40, 10])
    scribble([20, 10], [30, 10]) // inside the drawing's box; the canvas mock reads every bitmap as identical
    await userEvent.keyboard('{Meta>}z{/Meta}')
    expect(layerRows()).toEqual([]) // one undo removes the drawing: the second stroke added no step
  })

  it('drawing with nothing selected, or a non-drawing layer selected, makes a new layer', async () => {
    render(<App />)
    await pick('pencil')
    scribble([10, 10], [40, 10])
    fireEvent.pointerDown(document.querySelector('.project-label')!, { button: 0 }) // deselect
    expect(document.querySelector('.layer.selected')).toBeNull()
    scribble([10, 30], [40, 30])
    expect(layerRows()).toEqual(['Drawing', 'Drawing'])

    await insertImages(PNG())
    await waitFor(() => expect(layerRows()).toHaveLength(3))
    scribble([10, 50], [40, 50]) // an image layer is selected
    expect(layerRows()).toHaveLength(4)
    expect(layerRows()[0]).toBe('Drawing')
  })

  it('a locked drawing is not drawn on', async () => {
    render(<App />)
    await pick('pencil')
    scribble([10, 10], [40, 10])
    await userEvent.keyboard('{Escape}') // back to Select
    await menu('Arrange', /Lock layer/)
    await pick('pencil')
    scribble([10, 30], [40, 30])
    expect(layerRows()).toEqual(['Drawing', 'Drawing'])
  })

  it('2 picks the pencil, 1 and Escape go back to Select', async () => {
    render(<App />)
    await userEvent.keyboard('2')
    expect(screen.getByRole('combobox', { name: 'Tool' })).toHaveValue('pencil')
    await userEvent.keyboard('1')
    expect(screen.getByRole('combobox', { name: 'Tool' })).toHaveValue('select')
    await userEvent.keyboard('2')
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('combobox', { name: 'Tool' })).toHaveValue('select')
  })

  it('4 picks the eraser: its section, size outline cursor, and Escape returns to Select', async () => {
    render(<App />)
    await userEvent.keyboard('4')
    expect(screen.getByRole('combobox', { name: 'Tool' })).toHaveValue('eraser')
    expect(screen.getByRole('region', { name: 'Eraser' })).toBeInTheDocument()
    expect(within(screen.getByTitle('Size')).getByRole('textbox')).toHaveValue('1')
    expect(viewport()).toHaveClass('eraser-tool')
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('combobox', { name: 'Tool' })).toHaveValue('select')
  })

  it('the eraser works on the selected drawing and never creates a layer', async () => {
    render(<App />)
    await userEvent.keyboard('4')
    scribble([10, 10], [40, 10]) // no drawing yet: nothing happens
    expect(layerRows()).toEqual([])
    await userEvent.keyboard('2')
    scribble([10, 10], [40, 10])
    await userEvent.keyboard('4')
    scribble([20, 10], [30, 10])
    expect(layerRows()).toEqual(['Drawing'])
    expect(document.querySelector('.layer.selected')).not.toBeNull()
  })

  it('holding the right button with the pencil erases, then returns to the pencil', async () => {
    render(<App />)
    await userEvent.keyboard('2')
    scribble([10, 10], [40, 10])
    fireEvent.pointerDown(viewport(), { button: 2, clientX: 20, clientY: 10 })
    expect(viewport()).toHaveClass('eraser-tool')
    expect(screen.getByRole('combobox', { name: 'Tool' })).toHaveValue('pencil')
    fireEvent.pointerMove(viewport(), { clientX: 30, clientY: 10 })
    fireEvent.pointerUp(viewport())
    expect(viewport()).toHaveClass('pencil-tool')
    expect(layerRows()).toEqual(['Drawing']) // erased on the drawing, no new layer
    scribble([10, 30], [40, 30]) // the pencil is back
    expect(layerRows()).toEqual(['Drawing'])
  })

  it('erasing the whole drawing removes its layer; undo brings it back', async () => {
    render(<App />)
    await userEvent.keyboard('2')
    scribble([10, 10], [40, 10])
    // Bitmaps read as opaque until something is erased on them.
    const erased = new WeakSet<object>()
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: [string]) {
      const ctx = getContext.apply(this, args) as CanvasRenderingContext2D
      ctx.clearRect = () => void erased.add(this)
      ctx.getImageData = (_x: number, _y: number, w: number, h: number) => {
        const data = new Uint8ClampedArray(w * h * 4)
        if (!erased.has(this)) data.fill(255)
        return { data } as ImageData
      }
      return ctx
    } as never
    try {
      await userEvent.keyboard('4')
      scribble([20, 10], [30, 10])
      expect(layerRows()).toEqual([])
      await userEvent.keyboard('{Meta>}z{/Meta}')
      expect(layerRows()).toEqual(['Drawing'])
    } finally {
      HTMLCanvasElement.prototype.getContext = getContext
    }
  })

  it('holding Shift while dragging draws one straight line from where the stroke began', async () => {
    render(<App />)
    await userEvent.keyboard('2')
    fireEvent.pointerDown(viewport(), { button: 0, clientX: 10, clientY: 10, shiftKey: true })
    fireEvent.pointerMove(viewport(), { clientX: 40, clientY: 30, shiftKey: true })
    expect(size('W').value).toBe('31')
    expect(size('H').value).toBe('21')
    // the line follows the pointer instead of piling up: it is redrawn from the start point
    fireEvent.pointerMove(viewport(), { clientX: 20, clientY: 10, shiftKey: true })
    expect(size('W').value).toBe('11')
    expect(size('H').value).toBe('1')
    fireEvent.pointerUp(viewport())
    expect(layerRows()).toEqual(['Drawing'])
    await userEvent.keyboard('{Meta>}z{/Meta}')
    expect(layerRows()).toEqual([]) // one gesture, one undo step
  })

  it('Shift+click continues with a line from where the last stroke ended', async () => {
    render(<App />)
    await userEvent.keyboard('2')
    scribble([10, 10], [20, 10])
    fireEvent.pointerDown(viewport(), { button: 0, clientX: 20, clientY: 40, shiftKey: true })
    fireEvent.pointerUp(viewport())
    expect(layerRows()).toEqual(['Drawing'])
    expect(size('W').value).toBe('11')
    expect(size('H').value).toBe('31') // from (20,10) down to (20,40)
  })

  const withPixels = () => {
    const getContext = HTMLCanvasElement.prototype.getContext
    const buffers = new WeakMap<HTMLCanvasElement, Uint8ClampedArray>()
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: [string]) {
      const ctx = getContext.apply(this, args) as CanvasRenderingContext2D
      const buf = () => buffers.get(this) ?? buffers.set(this, new Uint8ClampedArray(this.width * this.height * 4)).get(this)!
      ctx.getImageData = () => ({ data: buf() }) as ImageData
      ctx.putImageData = ((img: ImageData) => void buf().set(img.data)) as never
      return ctx
    } as never
    return () => {
      HTMLCanvasElement.prototype.getContext = getContext
    }
  }

  it('3 picks the fill bucket and shows its colour', async () => {
    render(<App />)
    await userEvent.keyboard('3')
    expect(screen.getByRole('combobox', { name: 'Tool' })).toHaveValue('bucket')
    expect(screen.getByRole('region', { name: 'Fill' })).toBeInTheDocument()
    expect(viewport()).toHaveClass('bucket-tool')
  })

  it('with no drawing selected the bucket fills the canvas on a new selected Drawing layer; undo removes it', async () => {
    render(<App />)
    const restore = withPixels()
    try {
      await userEvent.keyboard('3')
      fireEvent.pointerDown(viewport(), { button: 0, clientX: 20, clientY: 20 })
      expect(layerRows()).toEqual(['Drawing'])
      expect(document.querySelector('.layer.selected')).not.toBeNull()
      expect(size('W').value).toBe('512')
      expect(size('H').value).toBe('512')
      await userEvent.keyboard('{Meta>}z{/Meta}')
      expect(layerRows()).toEqual([])
    } finally {
      restore()
    }
  })

  it('a non-drawing layer selected also gets a new Drawing layer', async () => {
    render(<App />)
    await insertImages(PNG())
    await waitFor(() => expect(layerRows()).toHaveLength(1))
    const restore = withPixels()
    try {
      await userEvent.keyboard('3')
      fireEvent.pointerDown(viewport(), { button: 0, clientX: 20, clientY: 20 })
      expect(layerRows()).toHaveLength(2)
      expect(layerRows()[0]).toBe('Drawing')
    } finally {
      restore()
    }
  })

  it('the bucket fills the selected drawing as one undo step', async () => {
    render(<App />)
    await userEvent.keyboard('2')
    scribble([10, 10], [40, 10])
    const getContext = HTMLCanvasElement.prototype.getContext
    const buffers = new WeakMap<HTMLCanvasElement, Uint8ClampedArray>()
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: [string]) {
      const ctx = getContext.apply(this, args) as CanvasRenderingContext2D
      const buf = () => buffers.get(this) ?? buffers.set(this, new Uint8ClampedArray(this.width * this.height * 4)).get(this)!
      ctx.getImageData = () => ({ data: buf() }) as ImageData
      ctx.putImageData = ((img: ImageData) => void buf().set(img.data)) as never
      return ctx
    } as never
    try {
      await userEvent.keyboard('3')
      fireEvent.pointerDown(viewport(), { button: 0, clientX: 20, clientY: 20 })
      expect(layerRows()).toEqual(['Drawing'])
      expect(size('W').value).toBe('512') // grew to cover the (default 512×512) canvas
      await userEvent.keyboard('{Meta>}z{/Meta}')
      expect(size('W').value).toBe('31')
    } finally {
      HTMLCanvasElement.prototype.getContext = getContext
    }
  })

  it('right-click erase with nothing drawn does nothing', async () => {
    render(<App />)
    await userEvent.keyboard('2')
    fireEvent.pointerDown(viewport(), { button: 2, clientX: 20, clientY: 10 })
    fireEvent.pointerUp(viewport())
    expect(layerRows()).toEqual([])
  })

  it('text and shape insert modes take over from the pencil', async () => {
    render(<App />)
    await userEvent.keyboard('2')
    await userEvent.keyboard('t')
    expect(screen.getByRole('combobox', { name: 'Tool' })).toHaveValue('select')
    expect(viewport()).toHaveClass('text-tool')
    expect(viewport()).not.toHaveClass('pencil-tool')
    await userEvent.keyboard('2')
    expect(viewport()).not.toHaveClass('text-tool')
    await userEvent.keyboard('r')
    expect(screen.getByRole('combobox', { name: 'Tool' })).toHaveValue('select')
    expect(viewport()).toHaveClass('shape-tool')
  })

  it('tool hotkeys are ignored while typing in a field', async () => {
    render(<App />)
    await pick('pencil')
    await userEvent.click(within(screen.getByTitle('Width')).getByRole('textbox'))
    await userEvent.keyboard('1')
    expect(screen.getByRole('combobox', { name: 'Tool' })).toHaveValue('pencil')
  })
})


describe('Skew mode', () => {
  const overlay = () => screen.queryByTestId('skew-overlay')
  const skewButton = () => screen.getByRole('button', { name: 'Skew' })
  const skewEffect = () => screen.queryByRole('group', { name: 'Skew' })
  const field = (label: string) => Number((screen.getByText(label).closest('label')!.querySelector('input') as HTMLInputElement).value)
  const size = () => ({ w: field('W'), h: field('H') })

  /** Effects → + → Skew. */
  async function addSkew() {
    await userEvent.click(screen.getByRole('button', { name: 'Add effect' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Skew' }))
  }

  /** Drags the top-middle handle sideways. */
  function dragTop() {
    const x = field('X')
    const y = field('Y')
    const h = screen.getByTestId('skew-handle-0,-1')
    fireEvent.pointerDown(h, { button: 0, clientX: x + size().w / 2, clientY: y, pointerId: 1 })
    fireEvent.pointerMove(h, { clientX: x + size().w / 2 + 8, clientY: y, pointerId: 1 })
    fireEvent.pointerUp(h, { pointerId: 1 })
  }

  async function withImage() {
    render(<App />)
    await insertImages(PNG('pic.png'))
    await waitFor(() => expect(layerRows()).toEqual(['pic']))
  }

  it('adding the Skew effect starts skew mode on the canvas', async () => {
    await withImage()
    await addSkew()
    expect(overlay()).toBeInTheDocument()
    expect(skewEffect()).toBeInTheDocument()
    expect(skewButton()).toHaveAttribute('aria-pressed', 'true')
  })

  it('keeping the skew makes the layer box follow the sheared picture, as one undo step', async () => {
    await withImage()
    const before = size()
    await addSkew()
    dragTop()
    expect((screen.getByTestId('skew-bounds') as HTMLElement).style.width).not.toBe(`${before.w}px`)
    await userEvent.click(skewButton())
    expect(overlay()).toBeNull()
    expect(size().w).toBeGreaterThan(before.w)
    expect(size().h).toBe(before.h)
    expect(skewEffect()).toBeInTheDocument() // still an effect: nothing is baked in
    await userEvent.keyboard('{Control>}z{/Control}') // the skew angles
    expect(skewEffect()).toBeInTheDocument()
    expect(size()).toEqual(before)
    await userEvent.keyboard('{Control>}z{/Control}') // adding the effect
    expect(skewEffect()).toBeNull()
  })

  it('leaving skew mode without skewing removes the just-added effect', async () => {
    await withImage()
    const before = size()
    await addSkew()
    await userEvent.click(skewButton()) // leave flat: the effect is removed again
    expect(skewEffect()).toBeNull()
    expect(size()).toEqual(before)
  })

  it('Escape drops the skew and a just-added effect; Enter keeps it', async () => {
    await withImage()
    const before = size()
    await addSkew()
    dragTop()
    await userEvent.keyboard('{Escape}')
    expect(overlay()).toBeNull()
    expect(skewEffect()).toBeNull()
    expect(size()).toEqual(before)
    await addSkew()
    dragTop()
    await userEvent.keyboard('{Enter}')
    expect(overlay()).toBeNull()
    expect(size().w).toBeGreaterThan(before.w)
  })

  it('Escape while re-editing keeps the old skew; Apply/Cancel buttons end the mode', async () => {
    await withImage()
    await addSkew()
    dragTop()
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }))
    const kept = size()
    await userEvent.click(skewButton())
    expect(overlay()).toBeInTheDocument()
    dragTop()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(size()).toEqual(kept)
  })

  it('a press outside the handles keeps the skew and leaves skew mode', async () => {
    await withImage()
    const before = size()
    await addSkew()
    dragTop()
    fireEvent.pointerDown(viewport(), { button: 0, clientX: 790, clientY: 590, pointerId: 2 })
    expect(overlay()).toBeNull()
    expect(size().w).toBeGreaterThan(before.w)
  })

  it('combines with a crop: both stay editable and the box follows both', async () => {
    await withImage()
    const full = size()
    await addSkew()
    dragTop()
    await userEvent.keyboard('{Enter}')
    const skewed = size()
    expect(skewed.w).toBeGreaterThan(full.w)
    // Add a crop on top and cut the picture to its top-left half.
    await userEvent.click(screen.getByRole('button', { name: 'Add effect' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Crop' }))
    expect(screen.getByTestId('crop-overlay')).toBeInTheDocument()
    const x = field('X')
    const y = field('Y')
    const hnd = screen.getByTestId('crop-handle-1,1')
    fireEvent.pointerDown(hnd, { button: 0, clientX: x + 32, clientY: y + 16, pointerId: 7 })
    fireEvent.pointerMove(hnd, { clientX: x + 16, clientY: y + 8, pointerId: 7 })
    fireEvent.pointerUp(hnd, { pointerId: 7 })
    await userEvent.click(screen.getByRole('button', { name: 'Crop' }))
    expect(screen.getByRole('group', { name: 'Crop' })).toBeInTheDocument()
    expect(skewEffect()).toBeInTheDocument()
    expect(size().w).toBeLessThan(skewed.w)
    // The skew can still be edited with the crop in place.
    await userEvent.click(skewButton())
    expect(overlay()).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(skewEffect()).toBeInTheDocument()
  })

  it('works on text layers too, and the box follows', async () => {
    render(<App />)
    await userEvent.keyboard('t')
    fireEvent.pointerDown(viewport(), { button: 0, clientX: 40, clientY: 50 })
    const ta = await waitFor(() => editor()!)
    await userEvent.type(ta, 'Hello')
    fireEvent.blur(ta)
    await waitFor(() => expect(editor()).toBeNull())
    const before = size()
    await addSkew()
    dragTop()
    await userEvent.keyboard('{Enter}')
    expect(skewEffect()).toBeInTheDocument()
    expect(size().w).toBeGreaterThan(before.w)
  })
})

describe('Crop mode', () => {
  const cropButton = () => screen.getByRole('button', { name: 'Crop' })
  const overlay = () => screen.queryByTestId('crop-overlay')
  const keptWidth = () => (screen.getByTestId('crop-rect') as HTMLElement).style.width
  const cropEffect = () => screen.queryByRole('group', { name: 'Crop' })
  const pos = () => ({
    x: Number((screen.getByText('X').closest('label')!.querySelector('input') as HTMLInputElement).value),
    y: Number((screen.getByText('Y').closest('label')!.querySelector('input') as HTMLInputElement).value),
  })

  /** Effects → + → Crop. */
  async function addCrop() {
    await userEvent.click(screen.getByRole('button', { name: 'Add effect' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Crop' }))
  }

  /** Drags the bottom-right crop handle to the middle of the picture. */
  function dragHalf() {
    const { x, y } = pos()
    const h = screen.getByTestId('crop-handle-1,1')
    fireEvent.pointerDown(h, { button: 0, clientX: x + 32, clientY: y + 16, pointerId: 1 })
    fireEvent.pointerMove(h, { clientX: x + 16, clientY: y + 8, pointerId: 1 })
    fireEvent.pointerUp(h, { pointerId: 1 })
  }

  async function withImage() {
    render(<App />)
    await insertImages(PNG('pic.png'))
    await waitFor(() => expect(layerRows()).toEqual(['pic']))
  }

  it('Crop cannot be added to a UV layout', async () => {
    render(<App />)
    await insertUV(PNG('uv.png'))
    await waitFor(() => expect(layerRows()).toEqual(['uv']))
    await userEvent.click(screen.getByRole('listitem'))
    await userEvent.click(screen.getByRole('button', { name: 'Add effect' }))
    expect(screen.getByRole('menuitem', { name: 'Crop' })).toBeDisabled()
  })

  it('adding the Crop effect starts crop mode; clicking its Crop button keeps the crop (undoable)', async () => {
    await withImage()
    await addCrop()
    expect(overlay()).toBeInTheDocument()
    expect(cropEffect()).toBeInTheDocument()
    expect(keptWidth()).toBe('100%')
    dragHalf()
    expect(keptWidth()).toBe('50%')
    await userEvent.click(cropButton())
    expect(overlay()).toBeNull()
    expect(cropEffect()).toBeInTheDocument()
    await userEvent.keyboard('{Control>}z{/Control}') // the crop area
    expect(cropEffect()).toBeInTheDocument()
    await userEvent.keyboard('{Control>}z{/Control}') // adding the effect
    expect(cropEffect()).toBeNull()
  })

  it('re-entering crop mode shows the previous crop area over the whole picture', async () => {
    await withImage()
    await addCrop()
    dragHalf()
    await userEvent.click(cropButton())
    await userEvent.click(cropButton())
    expect(keptWidth()).toBe('50%')
  })

  it('Escape cancels: a just-added crop effect is removed again', async () => {
    await withImage()
    await addCrop()
    dragHalf()
    await userEvent.keyboard('{Escape}')
    expect(overlay()).toBeNull()
    expect(cropEffect()).toBeNull()
    expect(screen.getByLabelText('Layer properties')).toBeInTheDocument()
  })

  it('Escape while re-editing an existing crop keeps the old crop', async () => {
    await withImage()
    await addCrop()
    dragHalf()
    await userEvent.click(cropButton())
    await userEvent.click(cropButton())
    const { x, y } = pos()
    const h = screen.getByTestId('crop-handle-1,1')
    fireEvent.pointerDown(h, { button: 0, clientX: x + 16, clientY: y + 8, pointerId: 4 })
    fireEvent.pointerMove(h, { clientX: x + 8, clientY: y + 4, pointerId: 4 })
    await userEvent.keyboard('{Escape}')
    expect(cropEffect()).toBeInTheDocument()
    await userEvent.click(cropButton())
    expect(keptWidth()).toBe('50%')
  })

  it('a press outside the crop area keeps the crop and leaves crop mode', async () => {
    await withImage()
    await addCrop()
    dragHalf()
    fireEvent.pointerDown(viewport(), { button: 0, clientX: 790, clientY: 590, pointerId: 2 })
    expect(overlay()).toBeNull()
    expect(cropEffect()).toBeInTheDocument()
  })

  it('leaving crop mode with the whole picture removes the effect', async () => {
    await withImage()
    await addCrop()
    await userEvent.click(cropButton())
    expect(cropEffect()).toBeNull()
  })

  it('the move handle moves the crop area inside the picture', async () => {
    await withImage()
    await addCrop()
    dragHalf()
    const { x, y } = pos()
    const m = screen.getByTestId('crop-move')
    fireEvent.pointerDown(m, { button: 0, clientX: x + 8, clientY: y + 4, pointerId: 3 })
    fireEvent.pointerMove(m, { clientX: x + 40, clientY: y + 4, pointerId: 3 })
    expect((screen.getByTestId('crop-rect') as HTMLElement).style.left).toBe('50%') // clamped at the right edge
    expect(keptWidth()).toBe('50%')
  })
})

describe('Distort mode', () => {
  const overlay = () => screen.queryByTestId('distort-overlay')
  const button = () => screen.getByRole('button', { name: 'Distort' })
  const effect = () => screen.queryByRole('group', { name: 'Distort' })
  const outline = () => screen.getByTestId('distort-outline').getAttribute('points')
  const field = (label: string) => Number((screen.getByText(label).closest('label')!.querySelector('input') as HTMLInputElement).value)
  const FULL = '0,0 100,0 100,100 0,100'

  async function addEffect(name: string) {
    await userEvent.click(screen.getByRole('button', { name: 'Add effect' }))
    await userEvent.click(screen.getByRole('menuitem', { name }))
  }

  async function withDistort() {
    render(<App />)
    await insertImages(PNG('pic.png'))
    await waitFor(() => expect(layerRows()).toEqual(['pic']))
    await addEffect('Distort')
  }

  /** Drags the top-left corner a quarter of the width to the right. */
  function dragCorner() {
    const x = field('X')
    const y = field('Y')
    const h = screen.getByTestId('distort-handle--1,-1')
    fireEvent.pointerDown(h, { button: 0, clientX: x, clientY: y, pointerId: 1 })
    fireEvent.pointerMove(h, { clientX: x + field('W') / 4, clientY: y, pointerId: 1 })
    fireEvent.pointerUp(h, { pointerId: 1 })
  }

  it('keeps the dragged corners as one undo step, without changing the layer size', async () => {
    await withDistort()
    expect(overlay()).toBeInTheDocument()
    expect(button()).toHaveAttribute('aria-pressed', 'true')
    const size = [field('W'), field('H')]
    dragCorner()
    expect(outline()).not.toBe(FULL)
    const dragged = outline()
    await userEvent.click(button())
    expect(overlay()).toBeNull()
    expect([field('W'), field('H')]).toEqual(size)
    await userEvent.click(button())
    expect(outline()).toBe(dragged)
    await userEvent.click(button())
    await userEvent.keyboard('{Control>}z{/Control}') // the corners
    await userEvent.click(button())
    expect(outline()).toBe(FULL)
    await userEvent.keyboard('{Control>}z{/Control}') // the effect itself (the mode ends with it)
    expect(effect()).toBeNull()
  })

  it('Escape drops a just-added distort and Enter keeps it', async () => {
    await withDistort()
    dragCorner()
    ;(document.activeElement as HTMLElement).blur()
    await userEvent.keyboard('{Escape}')
    expect(overlay()).toBeNull()
    expect(effect()).toBeNull()
    await addEffect('Distort')
    dragCorner()
    ;(document.activeElement as HTMLElement).blur()
    await userEvent.keyboard('{Enter}')
    expect(overlay()).toBeNull()
    expect(effect()).toBeInTheDocument()
  })

  it('leaving without moving a corner removes the effect; Reset returns the corners', async () => {
    await withDistort()
    dragCorner()
    await userEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(outline()).toBe(FULL)
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(effect()).toBeNull()
  })

  it('only one of distort, skew and crop mode is on at a time', async () => {
    await withDistort()
    dragCorner()
    await addEffect('Skew')
    expect(overlay()).toBeNull()
    expect(screen.getByTestId('skew-overlay')).toBeInTheDocument()
    expect(effect()).toBeInTheDocument()
    await userEvent.click(button())
    expect(screen.queryByTestId('skew-overlay')).toBeNull()
    expect(overlay()).toBeInTheDocument()
  })
})

describe('page zoom', () => {
  it('cancels a pinch over the sidebar so the page does not scale', () => {
    render(<App />)
    const pinch = new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: 4 })
    expect(document.querySelector('.sidebar')!.dispatchEvent(pinch)).toBe(false)
  })
})

describe('Replace image', () => {
  const picker = () => screen.getByTestId('replace-image-input') as HTMLInputElement
  const button = () => screen.getByRole('button', { name: /Replace image|Drop to replace/ })
  const field = (label: string) => screen.getByText(label, { selector: '.props label *' }).closest('label')!.querySelector('input')!

  /** The size of the bitmap last painted into a 32×16 layer box. */
  function paintedSource() {
    const draw = vi.spyOn(CanvasRenderingContext2D.prototype, 'drawImage')
    return () => {
      const call = draw.mock.calls.findLast((c) => (c as unknown[])[3] === 32 && (c as unknown[])[4] === 16)
      const source = call?.[0] as HTMLCanvasElement
      return [source.width, source.height]
    }
  }

  const nextBitmap = (w: number, h: number) => vi.stubGlobal('createImageBitmap', async () => fakeBitmap(w, h))

  async function pick(file: File) {
    await act(async () => {
      fireEvent.change(picker(), { target: { files: [file] } })
    })
  }

  it('swaps the picture and keeps the name, box, flip and effects; undo restores it', async () => {
    const painted = paintedSource()
    render(<App />)
    await insertImages(PNG('brick.png'))
    await waitFor(() => expect(layerRows()).toEqual(['brick']))
    await userEvent.click(screen.getByTitle('Mirror horizontally'))
    const before = [field('X').value, field('Y').value, field('W').value, field('H').value]
    expect(painted()).toEqual([32, 16])

    nextBitmap(8, 8)
    await pick(PNG('stone.png'))
    await waitFor(() => expect(painted()).toEqual([8, 8]))
    expect(layerRows()).toEqual(['brick'])
    expect([field('X').value, field('Y').value, field('W').value, field('H').value]).toEqual(before)
    expect(screen.getByTitle('Mirror horizontally')).toHaveAttribute('aria-pressed', 'true')

    await userEvent.keyboard('{Control>}z{/Control}')
    await waitFor(() => expect(painted()).toEqual([32, 16]))
    expect(screen.getByTitle('Mirror horizontally')).toHaveAttribute('aria-pressed', 'true')
  })

  it('works on a locked UV layer, which stays locked', async () => {
    const draw = vi.spyOn(CanvasRenderingContext2D.prototype, 'drawImage')
    nextBitmap(512, 256)
    render(<App />)
    await insertUV(PNG('map.png'))
    await waitFor(() => expect(layerRows()).toEqual(['map']))
    await userEvent.click(screen.getByText('map', { selector: '.sidebar *' }))
    draw.mockClear()

    nextBitmap(64, 64)
    await pick(PNG('other.png'))
    // Fitted to the texture like an import, then drawn into the old 512×256 box.
    await waitFor(() => expect(draw.mock.calls.some((c) => (c[0] as HTMLCanvasElement).width === 512 && (c as unknown[])[4] === 256)).toBe(true))
    expect(screen.getByRole('button', { name: 'Unlock layer' })).toBeInTheDocument()
  })

  it('a file dropped on the button replaces the image instead of opening the import dialog', async () => {
    const painted = paintedSource()
    render(<App />)
    await insertImages(PNG('brick.png'))
    await waitFor(() => expect(layerRows()).toEqual(['brick']))
    const dataTransfer = { types: ['Files'], files: [PNG('stone.png')] }

    fireEvent.dragEnter(viewport(), { dataTransfer })
    expect(screen.getByText('Drop files to import')).toBeInTheDocument()
    fireEvent.dragEnter(button(), { dataTransfer })
    fireEvent.dragLeave(viewport(), { dataTransfer })
    expect(screen.queryByText('Drop files to import')).toBeNull()
    expect(button()).toHaveTextContent('Drop to replace')

    nextBitmap(8, 8)
    await act(async () => {
      fireEvent.drop(button(), { dataTransfer })
    })
    await waitFor(() => expect(painted()).toEqual([8, 8]))
    expect(screen.queryByText('Select import action')).toBeNull()
    expect(layerRows()).toEqual(['brick'])
    expect(button()).toHaveTextContent('Replace image')
  })

  it('reports a file that cannot be loaded and leaves the layer alone', async () => {
    render(<App />)
    await insertImages(PNG('brick.png'))
    await waitFor(() => expect(layerRows()).toEqual(['brick']))
    await pick(makeFile('notes.txt', 'text/plain'))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Couldn't load "notes\.txt"/)
    expect(layerRows()).toEqual(['brick'])
  })
})
