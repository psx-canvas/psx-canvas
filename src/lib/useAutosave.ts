import { useEffect, useRef, useState } from 'react'
import { clearAutosave, writeAutosave } from './autosaveStore'
import { projectToJson } from './projectFile'
import type { Project } from './project'

export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'failed'

/** Changes are coalesced for this long, so drags and typing don't write on every frame. */
export const AUTOSAVE_DELAY = 400

interface Options {
  /** A brand-new project nobody has touched: not worth keeping (and clears any older autosave). */
  untouched: boolean
  /** Differs from what was last saved to a file; stored so it is still unsaved after a restore. */
  dirty: boolean
  /** Off until the previous session has been restored, so startup can't overwrite it. */
  enabled: boolean
}

/**
 * Keeps a fallback copy of the project in IndexedDB as it changes. This is purely for crash/close recovery:
 * it never counts as saving the project.
 */
export function useAutosave(project: Project, { untouched, dirty, enabled }: Options): AutosaveStatus {
  // What the last finished write was for; anything else being current means a write is still due.
  const [done, setDone] = useState<{ project: Project; dirty: boolean; ok: boolean } | null>(null)
  // The pending write, so closing the page can run it at once instead of waiting out the delay.
  const pending = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (!enabled) return
    if (untouched) {
      pending.current = null
      void clearAutosave().catch(() => {})
      return
    }
    let live = true
    const write = () => {
      pending.current = null
      writeAutosave({ json: projectToJson(project), dirty }).then(
        () => live && setDone({ project, dirty, ok: true }),
        () => live && setDone({ project, dirty, ok: false }),
      )
    }
    pending.current = write
    const timer = setTimeout(write, AUTOSAVE_DELAY)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [project, untouched, dirty, enabled])

  useEffect(() => {
    const flush = () => pending.current?.()
    window.addEventListener('pagehide', flush)
    return () => window.removeEventListener('pagehide', flush)
  }, [])

  if (untouched) return 'idle'
  if (done?.project !== project || done.dirty !== dirty) return 'saving'
  return done.ok ? 'saved' : 'failed'
}
