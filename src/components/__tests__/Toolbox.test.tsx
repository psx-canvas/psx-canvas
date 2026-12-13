import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_ERASER, DEFAULT_PENCIL } from '../../lib/drawing'
import { Toolbox } from '../Toolbox'

const setup = (tool: 'select' | 'pencil' | 'eraser' | 'bucket' = 'select') => {
  const onToolChange = vi.fn()
  const onPencilChange = vi.fn()
  const onEraserChange = vi.fn()
  render(<Toolbox tool={tool} onToolChange={onToolChange} pencil={DEFAULT_PENCIL} onPencilChange={onPencilChange} eraser={DEFAULT_ERASER} onEraserChange={onEraserChange} />)
  return { onToolChange, onPencilChange, onEraserChange }
}

describe('Toolbox', () => {
  it('offers Select and Pencil in a dropdown', () => {
    setup()
    const select = screen.getByRole('combobox', { name: 'Tool' })
    expect(select).toHaveValue('select')
    expect([...select.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['Select ¹', 'Pencil ²', 'Fill ³', 'Eraser ⁴'])
  })

  it('reports the chosen tool', async () => {
    const { onToolChange } = setup()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Tool' }), 'pencil')
    expect(onToolChange).toHaveBeenCalledWith('pencil')
    // so shortcuts such as undo keep working afterwards
    expect(screen.getByRole('combobox', { name: 'Tool' })).not.toHaveFocus()
  })

  it('Select adds no extra sections', () => {
    setup('select')
    expect(screen.queryByRole('region', { name: 'Pencil' })).toBeNull()
  })

  it('Pencil adds a section with a colour (#979797) and a width (1)', () => {
    setup('pencil')
    expect(screen.getByRole('region', { name: 'Pencil' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pencil color' })).toBeInTheDocument()
    expect(within(screen.getByTitle('Width')).getByRole('textbox')).toHaveValue('1')
  })

  it('Eraser adds a section with a size of 1 that can be changed', () => {
    const { onEraserChange } = setup('eraser')
    expect(screen.getByRole('region', { name: 'Eraser' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Pencil' })).toBeNull()
    const input = within(screen.getByTitle('Size')).getByRole('textbox')
    expect(input).toHaveValue('1')
    fireEvent.change(input, { target: { value: '5' } })
    fireEvent.blur(input)
    expect(onEraserChange).toHaveBeenCalledWith({ size: 5 })
  })

  it('Fill adds a section with the shared colour', () => {
    setup('bucket')
    expect(screen.getByRole('region', { name: 'Fill' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Fill color' })).toBeInTheDocument()
  })

  it('changing the width reports it', () => {
    const { onPencilChange } = setup('pencil')
    const input = within(screen.getByTitle('Width')).getByRole('textbox')
    fireEvent.change(input, { target: { value: '3' } })
    fireEvent.blur(input)
    expect(onPencilChange).toHaveBeenCalledWith({ width: 3 })
  })

  it('starts top-left with a small gap and can be moved by its grab handle', () => {
    setup()
    const box = screen.getByRole('group', { name: 'Toolbox' })
    expect(box).toHaveStyle({ left: '8px', top: '8px' })
    const grip = screen.getByRole('separator', { name: 'Move toolbox' })
    fireEvent.pointerDown(grip, { button: 0, clientX: 20, clientY: 20, pointerId: 1 })
    fireEvent.pointerMove(grip, { clientX: 70, clientY: 50, pointerId: 1 })
    expect(box).toHaveStyle({ left: '58px', top: '38px' })
    fireEvent.pointerUp(grip, { pointerId: 1 })
    fireEvent.pointerMove(grip, { clientX: 300, clientY: 300, pointerId: 1 })
    expect(box).toHaveStyle({ left: '58px', top: '38px' })
  })

  it('cannot be dragged off the top-left', () => {
    setup()
    const grip = screen.getByRole('separator', { name: 'Move toolbox' })
    fireEvent.pointerDown(grip, { button: 0, clientX: 20, clientY: 20, pointerId: 1 })
    fireEvent.pointerMove(grip, { clientX: -200, clientY: -200, pointerId: 1 })
    expect(screen.getByRole('group', { name: 'Toolbox' })).toHaveStyle({ left: '0px', top: '0px' })
  })
})
