import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AboutDialog } from '../AboutDialog'
import { Toolbar } from '../Toolbar'

describe('AboutDialog', () => {
  it('shows the app name and links to the author on GitHub', () => {
    render(<AboutDialog onClose={() => {}} />)
    expect(screen.getByRole('dialog', { name: 'About PSX Canvas' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'PSX Canvas' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '@musa11971' })).toHaveAttribute('href', 'https://github.com/musa11971')
  })

  it('links to the repository on GitHub with an icon', () => {
    render(<AboutDialog onClose={() => {}} />)
    const link = screen.getByRole('link', { name: 'PSX Canvas on GitHub' })
    expect(link).toHaveAttribute('href', 'https://github.com/psx-canvas/psx-canvas')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link.querySelector('svg')).toBeInTheDocument()
  })

  it('reports closing', () => {
    const onClose = vi.fn()
    render(<AboutDialog onClose={onClose} />)
    screen.getByRole('dialog', { name: 'About PSX Canvas' }).dispatchEvent(new Event('close'))
    expect(onClose).toHaveBeenCalled()
  })
})

describe('Toolbar logo', () => {
  it('opens the About dialog when clicked', async () => {
    render(<Toolbar menus={[]} />)
    expect(screen.queryByRole('dialog', { name: 'About PSX Canvas' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'About PSX Canvas' }))
    expect(screen.getByRole('dialog', { name: 'About PSX Canvas' })).toBeInTheDocument()
  })
})
