import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { makeFile } from '../../test/helpers'
import { ImportDialog } from '../ImportDialog'

const setup = (files: File[]) => {
  const onChoose = vi.fn()
  const onCancel = vi.fn()
  render(<ImportDialog files={files} onChoose={onChoose} onCancel={onCancel} />)
  return { onChoose, onCancel }
}

describe('ImportDialog', () => {
  it('shows the file name, or a count for several files', () => {
    setup([makeFile('a.png', 'image/png')])
    expect(screen.getByText('a.png')).toBeInTheDocument()
  })

  it('shows a count for multiple files', () => {
    setup([makeFile('a.png', 'image/png'), makeFile('b.png', 'image/png')])
    expect(screen.getByText('2 files')).toBeInTheDocument()
  })

  it('clicking an option chooses it', async () => {
    const { onChoose } = setup([makeFile('a.png', 'image/png')])
    await userEvent.click(screen.getByRole('button', { name: /Add UV Layout/ }))
    expect(onChoose).toHaveBeenCalledWith('uv')
  })

  it('number keys pick options by position', async () => {
    const { onChoose } = setup([makeFile('a.png', 'image/png')])
    await userEvent.keyboard('1')
    expect(onChoose).toHaveBeenLastCalledWith('image')
    await userEvent.keyboard('2')
    expect(onChoose).toHaveBeenLastCalledWith('uv')
  })

  it('disables options that cannot handle every file, including via keys', async () => {
    const { onChoose } = setup([makeFile('a.jpg', 'image/jpeg')])
    expect(screen.getByRole('button', { name: /Add UV Layout/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Add Image Layer/ })).toBeEnabled()
    await userEvent.keyboard('2')
    expect(onChoose).not.toHaveBeenCalled()
  })

  it('Cancel calls onCancel', async () => {
    const { onCancel } = setup([makeFile('a.png', 'image/png')])
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalled()
  })
})
