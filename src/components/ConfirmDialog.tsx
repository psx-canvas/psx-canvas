import { useEffect, useRef } from 'react'

interface Props {
  title: string
  message: string
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
}

/** A modal yes/no question. Cancel (button, Escape) is the default. */
export function ConfirmDialog({ title, message, confirmLabel, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  // Confirming closes the dialog too, which must not also count as cancelling.
  const confirmed = useRef(false)

  useEffect(() => {
    ref.current?.showModal()
  }, [])

  return (
    <dialog ref={ref} className="dialog" aria-label={title} onClose={() => !confirmed.current && onCancel()}>
      <h2>{title}</h2>
      <p className="dialog-message">{message}</p>
      <div className="actions">
        <button autoFocus onClick={() => ref.current?.close()}>
          Cancel
        </button>
        <button
          className="primary"
          onClick={() => {
            confirmed.current = true
            ref.current?.close()
            onConfirm()
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
