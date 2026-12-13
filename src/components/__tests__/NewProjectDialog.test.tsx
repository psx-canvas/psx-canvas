import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { NewProjectDialog } from '../NewProjectDialog'

const setup = () => {
  const onCreate = vi.fn()
  const onCancel = vi.fn()
  render(<NewProjectDialog onCreate={onCreate} onCancel={onCancel} />)
  return { onCreate, onCancel }
}

describe('NewProjectDialog', () => {
  it('defaults to 512×512 and creates it', async () => {
    const { onCreate } = setup()
    expect(screen.getByLabelText('Width')).toHaveValue('512')
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(onCreate).toHaveBeenCalledWith(512, 512)
  })

  it('presets fill both fields and highlight', async () => {
    const { onCreate } = setup()
    await userEvent.click(screen.getByRole('button', { name: '64×64' }))
    expect(screen.getByLabelText('Width')).toHaveValue('64')
    expect(screen.getByLabelText('Height')).toHaveValue('64')
    expect(screen.getByRole('button', { name: '64×64' })).toHaveClass('selected')
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(onCreate).toHaveBeenCalledWith(64, 64)
  })

  it('accepts custom non-square sizes', async () => {
    const { onCreate } = setup()
    const w = screen.getByLabelText('Width')
    const h = screen.getByLabelText('Height')
    await userEvent.clear(w)
    await userEvent.type(w, '128')
    await userEvent.clear(h)
    await userEvent.type(h, '32{Enter}')
    expect(onCreate).toHaveBeenCalledWith(128, 32)
  })

  it('disables Create and flags invalid input', async () => {
    const { onCreate } = setup()
    const w = screen.getByLabelText('Width')
    await userEvent.clear(w)
    await userEvent.type(w, '99999{Enter}')
    expect(w).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled()
    expect(onCreate).not.toHaveBeenCalled()
  })

  it('Cancel closes the dialog', async () => {
    const { onCancel } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalled()
  })
})
