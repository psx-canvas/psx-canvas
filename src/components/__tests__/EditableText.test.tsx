import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { EditableText } from '../EditableText'

describe('EditableText', () => {
  it('click trigger: click starts editing, Enter commits the trimmed value', async () => {
    const onCommit = vi.fn()
    render(<EditableText value="Old" trigger="click" onCommit={onCommit} />)
    await userEvent.click(screen.getByText('Old'))
    const input = screen.getByRole('textbox')
    await userEvent.clear(input)
    await userEvent.type(input, '  New  {Enter}')
    expect(onCommit).toHaveBeenCalledWith('New')
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('dblclick trigger: single click does nothing, double click edits', async () => {
    render(<EditableText value="Name" trigger="dblclick" onCommit={() => {}} />)
    await userEvent.click(screen.getByText('Name'))
    expect(screen.queryByRole('textbox')).toBeNull()
    await userEvent.dblClick(screen.getByText('Name'))
    expect(screen.getByRole('textbox')).toHaveValue('Name')
  })

  it('Escape cancels without committing', async () => {
    const onCommit = vi.fn()
    render(<EditableText value="Keep" trigger="click" onCommit={onCommit} />)
    await userEvent.click(screen.getByText('Keep'))
    await userEvent.type(screen.getByRole('textbox'), 'xyz{Escape}')
    expect(onCommit).not.toHaveBeenCalled()
    expect(screen.getByText('Keep')).toBeInTheDocument()
  })

  it('blur commits; empty or unchanged values do not', async () => {
    const onCommit = vi.fn()
    render(<EditableText value="Same" trigger="click" onCommit={onCommit} />)
    await userEvent.click(screen.getByText('Same'))
    await userEvent.tab() // blur, unchanged
    expect(onCommit).not.toHaveBeenCalled()
    await userEvent.click(screen.getByText('Same'))
    await userEvent.clear(screen.getByRole('textbox'))
    await userEvent.tab() // blur, empty
    expect(onCommit).not.toHaveBeenCalled()
    await userEvent.click(screen.getByText('Same'))
    await userEvent.type(screen.getByRole('textbox'), '2')
    await userEvent.tab()
    expect(onCommit).toHaveBeenCalledWith('Same2')
  })
})
