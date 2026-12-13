import { IconChevronRight } from '@tabler/icons-react'
import { keepInView, keepSubmenuInView } from '../lib/keepInView'
import { AboutDialog } from './AboutDialog'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'

export interface MenuItem {
  label: string
  icon?: ReactNode
  /** Draws a divider above this item. */
  separator?: boolean
  onSelect?: () => void
  /** Opens a nested menu to the side instead of acting. */
  submenu?: MenuItem[]
  shortcut?: string
  /** When defined, renders as a toggle with a check mark. */
  checked?: boolean
  disabled?: boolean
}

export interface MenuDef {
  label: string
  items: MenuItem[]
}

export function Toolbar({ menus, status }: { menus: MenuDef[]; status?: string | null }) {
  const [open, setOpen] = useState<number | null>(null)
  // The item whose submenu is showing.
  const [sub, setSub] = useState<string | null>(null)
  const [about, setAbout] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open === null) return
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(null)
    }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <header className="toolbar" ref={ref} role="menubar">
      <button className="brand-button" aria-label="About PSX Canvas" onClick={() => setAbout(true)}>
        <img className="brand" src={`${import.meta.env.BASE_URL}logo.png`} alt="" draggable={false} />
      </button>
      {about && <AboutDialog onClose={() => setAbout(false)} />}
      {menus.map((menu, i) => (
        <div className="menu" key={menu.label}>
          <button
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={open === i}
            className={open === i ? 'menu-button active' : 'menu-button'}
            onClick={() => {
              setSub(null)
              setOpen(open === i ? null : i)
            }}
            onPointerEnter={() => open !== null && setOpen(i)}
          >
            {menu.label}
          </button>
          {open === i && (
            <div className="menu-popup" role="menu" ref={keepInView}>
              {menu.items.map((item) => (
                <Fragment key={item.label}>
                  {item.separator && <div className="menu-sep" role="separator" />}
                {item.submenu ? (
                  <div className="menu-sub" onPointerEnter={() => setSub(item.label)} onPointerLeave={() => setSub(null)}>
                    <button
                      role="menuitem"
                      aria-haspopup="menu"
                      aria-expanded={sub === item.label}
                      className="menu-item"
                      disabled={item.disabled}
                      onClick={() => setSub(item.label)}
                    >
                      <span className="check">{item.icon}</span>
                      <span className="label">{item.label}</span>
                      <IconChevronRight size={12} />
                    </button>
                    {sub === item.label && (
                      <div className="menu-popup submenu" role="menu" aria-label={item.label} ref={keepSubmenuInView}>
                        {item.submenu.map((s) => (
                          <button
                            key={s.label}
                            role="menuitem"
                            className="menu-item"
                            disabled={s.disabled}
                            onClick={() => {
                              setOpen(null)
                              setSub(null)
                              s.onSelect?.()
                            }}
                          >
                            <span className="check">{s.icon}</span>
                            <span className="label">{s.label}</span>
                            {s.shortcut && <kbd>{s.shortcut}</kbd>}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                <button
                  role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
                  aria-checked={item.checked}
                  className="menu-item"
                  disabled={item.disabled}
                  onClick={() => {
                    setOpen(null)
                    item.onSelect?.()
                  }}
                >
                  <span className="check">{item.icon ?? (item.checked ? '✓' : '')}</span>
                  <span className="label">{item.label}</span>
                  {item.shortcut && <kbd>{item.shortcut}</kbd>}
                </button>
                )}
                </Fragment>
              ))}
            </div>
          )}
        </div>
      ))}
      {status && (
        <span className="autosave-status" role="status">
          {status}
        </span>
      )}
    </header>
  )
}
