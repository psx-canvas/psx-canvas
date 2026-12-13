import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { createProject, type Project } from '../../lib/project'
import * as exporter from '../../lib/exportProject'
import { ProjectPanel } from '../ProjectPanel'

const setup = (patch: Partial<Project> = {}, linked = true) => {
  const project = { ...createProject(100, 50, 'Tex'), ...patch }
  const props = { onLinkedChange: vi.fn(), onChange: vi.fn(), onPreview: vi.fn(), onGestureStart: vi.fn(), onGestureEnd: vi.fn() }
  render(<ProjectPanel project={project} linked={linked} {...props} />)
  return props
}

const type = async (label: string, text: string) => {
  const input = screen.getByRole('textbox', { name: label })
  await userEvent.clear(input)
  await userEvent.type(input, `${text}{Enter}`)
}

describe('ProjectPanel', () => {
  it('shows the project name and size', () => {
    setup()
    expect(screen.getByText('Tex')).toBeInTheDocument()
    expect((screen.getByRole('textbox', { name: 'W' }) as HTMLInputElement).value).toBe('100')
    expect((screen.getByRole('textbox', { name: 'H' }) as HTMLInputElement).value).toBe('50')
  })

  it('keeps proportions when linked', async () => {
    const { onChange } = setup()
    await type('W', '200')
    expect(onChange).toHaveBeenCalledWith({ width: 200, height: 100 })
    cleanup()
    const again = setup()
    await type('H', '10')
    expect(again.onChange).toHaveBeenCalledWith({ height: 10, width: 20 })
  })

  it('resizes one dimension when not linked', async () => {
    const { onChange } = setup({}, false)
    await type('W', '200')
    expect(onChange).toHaveBeenCalledWith({ width: 200 })
  })

  it('caps the linked dimension at the maximum size', async () => {
    const { onChange } = setup()
    await type('W', '4096')
    expect(onChange).toHaveBeenCalledWith({ width: 4096, height: 2048 })
    cleanup()
    const again = setup({ width: 100, height: 50 })
    await type('H', '4096')
    expect(again.onChange).toHaveBeenCalledWith({ height: 4096, width: 4096 })
  })

  it('toggles keep proportions', async () => {
    const { onLinkedChange } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Keep proportions' }))
    expect(onLinkedChange).toHaveBeenCalledWith(false)
  })

  it('has a background checkbox that is off by default and hides the colour', async () => {
    const { onChange } = setup()
    const box = screen.getByRole('checkbox', { name: 'Background color' })
    expect(box).not.toBeChecked()
    expect(screen.queryByRole('button', { name: 'Background color' })).toBeNull()
    await userEvent.click(box)
    expect(onChange).toHaveBeenCalledWith({ background: { enabled: true, color: '#ffffff' } })
  })

  it('shows the colour swatch when enabled, and disabling keeps the colour', async () => {
    const { onChange } = setup({ background: { enabled: true, color: '#ff0000' } })
    expect(screen.getByRole('button', { name: 'Background color' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Background color' }))
    expect(onChange).toHaveBeenCalledWith({ background: { enabled: false, color: '#ff0000' } })
  })

  it('exports with the chosen size and format', async () => {
    const spy = vi.spyOn(exporter, 'exportProject').mockResolvedValue(true)
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Size presets' }))
    await userEvent.click(screen.getByRole('option', { name: '4x' }))
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Format' }), 'jpg')
    await userEvent.click(screen.getByRole('button', { name: 'Export' }))
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ name: 'Tex' }), 4, 'jpg')
    spy.mockRestore()
  })

  it('accepts a custom size multiplier and clamps it', async () => {
    const spy = vi.spyOn(exporter, 'exportProject').mockResolvedValue(true)
    setup()
    const size = screen.getByRole('textbox', { name: 'Size' })
    await userEvent.clear(size)
    await userEvent.type(size, '3x{Enter}')
    await userEvent.click(screen.getByRole('button', { name: 'Export' }))
    expect(spy).toHaveBeenLastCalledWith(expect.anything(), 3, 'png')
    await userEvent.clear(size)
    await userEvent.type(size, '999{Enter}')
    expect((size as HTMLInputElement).value).toBe('16x')
    await userEvent.clear(size)
    await userEvent.type(size, 'abc{Enter}')
    await userEvent.tab()
    expect((size as HTMLInputElement).value).toBe('16x')
    spy.mockRestore()
  })

  it('offers PDF and SVG formats', () => {
    setup()
    const options = within(screen.getByRole('combobox', { name: 'Format' })).getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['PNG', 'JPG', 'WebP', 'SVG', 'PDF'])
  })

  it('shows an export preview', () => {
    setup()
    expect(screen.getByLabelText('Export preview')).toBeInTheDocument()
  })

  it('flashes the export section when asked', () => {
    const project = createProject(10, 10)
    const props = { onLinkedChange: vi.fn(), onChange: vi.fn(), onPreview: vi.fn(), onGestureStart: vi.fn(), onGestureEnd: vi.fn() }
    const { rerender } = render(<ProjectPanel project={project} linked {...props} />)
    expect(screen.getByRole('region', { name: 'Export' })).not.toHaveClass('flash')
    rerender(<ProjectPanel project={project} linked exportFlash={1} {...props} />)
    expect(screen.getByRole('region', { name: 'Export' })).toHaveClass('flash')
  })
})
