import { useCallback, useState } from 'react'

const key = (id: string) => `psx-section-${id}`

function load(id: string): boolean {
  try {
    return localStorage.getItem(key(id)) !== 'closed'
  } catch {
    return true
  }
}

/** Whether a properties section (identified by e.g. its layer kind) is expanded; remembered across sessions. Defaults to open. */
export function useSectionOpen(id: string): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(() => load(id))
  const set = useCallback(
    (next: boolean) => {
      setOpen(next)
      try {
        localStorage.setItem(key(id), next ? 'open' : 'closed')
      } catch {
        /* storage unavailable */
      }
    },
    [id],
  )
  return [open, set]
}
