import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Toolbar, type MenuDef } from '../Toolbar'

const make = (): { menus: MenuDef[]; fns: Record<string, ReturnType<typeof vi.fn>> } => {
  const fns = { open: vi.fn(), toggle: vi.fn(), off: vi.fn(), paste: vi.fn() }
  return {
    fns,
    menus: [
      { label: 'File', items: [{ label: 'Open', onSelect: fns.open, shortcut: 'O' }, { label: 'Off', disabled: true, onSelect: fns.off, separator: true }] },
      { label: 'View', items: [{ label: 'Rulers', checked: true, onSelect: fns.toggle }, { label: 'Grid', checked: false, onSelect: fns.paste }] },
    ],
  }
}

describe('Toolbar', () => {
  it('renders brand and menu buttons, with menus closed initially', () => {
    render(<Toolbar menus={make().menus} />)
    expect(screen.getByRole('button', { name: 'About PSX Canvas' }).querySelector('img')).toHaveAttribute('src', expect.stringContaining('logo.png'))
    expect(screen.getByRole('menuitem', { name: 'File' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('opens a menu on click and runs an item, closing afterwards', async () => {
    const { menus, fns } = make()
    render(<Toolbar menus={menus} />)
    await userEvent.click(screen.getByRole('menuitem', { name: 'File' }))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(screen.getByText('O')).toBeInTheDocument() // shortcut hint
    await userEvent.click(screen.getByRole('menuitem', { name: /Open/ }))
    expect(fns.open).toHaveBeenCalled()
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('disabled items do not fire', async () => {
    const { menus, fns } = make()
    render(<Toolbar menus={menus} />)
    await userEvent.click(screen.getByRole('menuitem', { name: 'File' }))
    expect(screen.getByRole('menuitem', { name: /Off/ })).toBeDisabled()
    await userEvent.click(screen.getByRole('menuitem', { name: /Off/ }))
    expect(fns.off).not.toHaveBeenCalled()
  })

  it('renders checked items as checkboxes', async () => {
    render(<Toolbar menus={make().menus} />)
    await userEvent.click(screen.getByRole('menuitem', { name: 'View' }))
    expect(screen.getByRole('menuitemcheckbox', { name: /Rulers/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('menuitemcheckbox', { name: /Grid/ })).toHaveAttribute('aria-checked', 'false')
  })

  it('hovering another menu switches while one is open', async () => {
    render(<Toolbar menus={make().menus} />)
    await userEvent.click(screen.getByRole('menuitem', { name: 'File' }))
    await userEvent.hover(screen.getByRole('menuitem', { name: 'View' }))
    expect(screen.getByRole('menuitem', { name: 'View' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('closes on Escape and on outside pointer down; clicking the button again toggles', async () => {
    render(<Toolbar menus={make().menus} />)
    const file = screen.getByRole('menuitem', { name: 'File' })
    await userEvent.click(file)
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    await userEvent.click(file)
    await userEvent.pointer({ target: document.body, keys: '[MouseLeft]' })
    expect(screen.queryByRole('menu')).toBeNull()
    await userEvent.click(file)
    await userEvent.click(file)
    expect(screen.queryByRole('menu')).toBeNull()
  })
})

describe('Toolbar status', () => {
  it('shows a status message at the end of the bar, and nothing without one', () => {
    const { rerender } = render(<Toolbar menus={make().menus} />)
    expect(screen.queryByRole('status')).toBeNull()
    rerender(<Toolbar menus={make().menus} status="Autosaved" />)
    expect(screen.getByRole('status')).toHaveTextContent('Autosaved')
  })
})

describe('Toolbar submenus', () => {
  const menus = (onPick: () => void): MenuDef[] => [
    { label: 'Insert', items: [{ label: 'Shapes', submenu: [{ label: 'Oval', shortcut: 'O', onSelect: onPick }, { label: 'Star', disabled: true }] }] },
  ]

  it('opens a nested menu on hover or click and runs its items, closing everything', async () => {
    const onPick = vi.fn()
    render(<Toolbar menus={menus(onPick)} />)
    await userEvent.click(screen.getByRole('menuitem', { name: 'Insert' }))
    expect(screen.queryByRole('menu', { name: 'Shapes' })).toBeNull()
    await userEvent.hover(screen.getByRole('menuitem', { name: /Shapes/ }))
    const sub = screen.getByRole('menu', { name: 'Shapes' })
    expect(screen.getByText('O')).toBeInTheDocument()
    expect(within(sub).getByRole('menuitem', { name: /Star/ })).toBeDisabled()
    await userEvent.click(within(sub).getByRole('menuitem', { name: /Oval/ }))
    expect(onPick).toHaveBeenCalled()
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('a submenu parent does nothing by itself and keeps the menu open', async () => {
    const onPick = vi.fn()
    render(<Toolbar menus={menus(onPick)} />)
    await userEvent.click(screen.getByRole('menuitem', { name: 'Insert' }))
    await userEvent.click(screen.getByRole('menuitem', { name: /Shapes/ }))
    expect(screen.getByRole('menu', { name: 'Shapes' })).toBeInTheDocument()
    expect(onPick).not.toHaveBeenCalled()
  })
})
