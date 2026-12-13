import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TEXT_FONTS } from '../../lib/fonts'
import { FontPicker } from '../FontPicker'

const setup = (value = 'Helvetica') => {
  const onChange = vi.fn()
  render(<FontPicker value={value} onChange={onChange} />)
  return onChange
}
const open = () => userEvent.click(screen.getByRole('button', { name: 'Font' }))

describe('FontPicker', () => {
  it('shows the current font in its own typeface and lists every font in its own typeface', async () => {
    setup('Georgia')
    const trigger = screen.getByRole('button', { name: 'Font' })
    expect(trigger).toHaveTextContent('Georgia')
    expect(trigger.querySelector('span')).toHaveStyle({ fontFamily: '"Georgia", serif' })
    await open()
    expect(screen.getAllByRole('option')).toHaveLength(TEXT_FONTS.length)
    expect(screen.getByRole('option', { name: 'Courier New' })).toHaveStyle({ fontFamily: '"Courier New", monospace' })
    expect(screen.getByRole('option', { name: 'Georgia' })).toHaveAttribute('aria-selected', 'true')
  })

  it('search filters the list (case-insensitive) and shows an empty state', async () => {
    setup()
    await open()
    expect(screen.getByLabelText('Search fonts')).toHaveFocus()
    await userEvent.type(screen.getByLabelText('Search fonts'), 'COUR')
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Courier', 'Courier New'])
    await userEvent.clear(screen.getByLabelText('Search fonts'))
    await userEvent.type(screen.getByLabelText('Search fonts'), 'zzzz')
    expect(screen.queryAllByRole('option')).toHaveLength(0)
    expect(screen.getByText('No matching fonts')).toBeInTheDocument()
  })

  it('clicking a font selects it and closes', async () => {
    const onChange = setup()
    await open()
    await userEvent.click(screen.getByRole('option', { name: 'Verdana' }))
    expect(onChange).toHaveBeenCalledWith('Verdana')
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('keyboard: type to search, arrows to move, Enter to choose', async () => {
    const onChange = setup()
    await open()
    await userEvent.type(screen.getByLabelText('Search fonts'), 'courier{ArrowDown}{Enter}')
    expect(onChange).toHaveBeenCalledWith('Courier New')
  })

  it('Escape and outside clicks close without changing; choosing the current font is a no-op', async () => {
    const onChange = setup()
    await open()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).toBeNull()
    await open()
    await userEvent.click(document.body)
    expect(screen.queryByRole('listbox')).toBeNull()
    await open()
    await userEvent.click(screen.getByRole('option', { name: 'Helvetica' }))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('lists a font that is not in the catalogue so the current value is never lost', async () => {
    setup('Mystery Font')
    await open()
    expect(screen.getByRole('option', { name: 'Mystery Font' })).toHaveAttribute('aria-selected', 'true')
  })

  it('is disabled when asked', () => {
    render(<FontPicker value="Arial" disabled onChange={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Font' })).toBeDisabled()
  })
})
