import { useState } from 'react'

interface Props {
  value: string
  onCommit: (value: string) => void
  /** Which mouse gesture starts editing. */
  trigger: 'click' | 'dblclick'
  className?: string
}

/** Text that turns into an input on click/double-click. Enter or blur commits, Escape cancels. */
export function EditableText({ value, onCommit, trigger, className }: Props) {
  const [draft, setDraft] = useState<string | null>(null)

  const finish = (save: boolean) => {
    const next = draft?.trim()
    setDraft(null)
    if (save && next && next !== value) onCommit(next)
  }

  if (draft === null) {
    const start = () => setDraft(value)
    return (
      <span
        className={className}
        onClick={trigger === 'click' ? start : undefined}
        onDoubleClick={trigger === 'dblclick' ? start : undefined}
      >
        {value}
      </span>
    )
  }

  return (
    <input
      className="inline-edit"
      value={draft}
      autoFocus
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => finish(true)}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(true)
        else if (e.key === 'Escape') finish(false)
      }}
    />
  )
}
