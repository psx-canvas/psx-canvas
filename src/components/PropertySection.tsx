import { IconChevronDown } from '@tabler/icons-react'
import { useState, type ReactNode } from 'react'
import { useSectionOpen } from '../lib/sectionState'

interface Props {
  /** Storage id: the open/closed state is shared by every layer using the same id (e.g. the layer kind). */
  id: string
  title: string
  children: ReactNode
  /** Extra control shown at the right of the header (e.g. an add button). */
  action?: ReactNode
  className?: string
  /** Changing this value expands the section (e.g. when something points the user at it). */
  revealKey?: number
  /** Right-click on the header row. */
  onHeaderContextMenu?: (e: React.MouseEvent) => void
}

/** A collapsible group of properties that only applies to some layer kinds. */
export function PropertySection({ id, title, children, action, className, revealKey = 0, onHeaderContextMenu }: Props) {
  const [open, setOpen] = useSectionOpen(id)
  const [seenKey, setSeenKey] = useState(revealKey)
  if (seenKey !== revealKey) {
    setSeenKey(revealKey)
    if (revealKey && !open) setOpen(true)
  }
  return (
    <section className={className ? `props-section ${className}` : 'props-section'} aria-label={title}>
      <div className="props-section-header" onContextMenu={onHeaderContextMenu}>
      <button
        type="button"
        className="props-section-head"
        aria-expanded={open}
        aria-label={`${title} section`}
        onClick={() => setOpen(!open)}
      >
        <span>{title}</span>
        <IconChevronDown size={14} className={open ? 'chev' : 'chev closed'} />
      </button>
      {action}
      </div>
      {open && <div className="props-section-body">{children}</div>}
    </section>
  )
}
