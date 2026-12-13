import { useCallback, useState } from 'react'

const LIMIT = 200

interface History<T> {
  past: T[]
  present: T
  future: T[]
}

/**
 * Snapshot-based undo/redo. State must be treated as immutable: every change
 * produces a new object, which is what makes keeping old snapshots cheap.
 */
export function useHistory<T>(init: () => T) {
  const [h, setH] = useState<History<T>>(() => ({ past: [], present: init(), future: [] }))

  /** Applies a change and records it as an undoable step (no-op if the state is returned unchanged). */
  const commit = useCallback((fn: (prev: T) => T) => {
    setH((s) => {
      const next = fn(s.present)
      if (next === s.present) return s
      return { past: [...s.past, s.present].slice(-LIMIT), present: next, future: [] }
    })
  }, [])

  /** Changes the state without recording history; pair with `record` once a gesture (e.g. a drag) ends. */
  const preview = useCallback((fn: (prev: T) => T) => setH((s) => ({ ...s, present: fn(s.present) })), [])

  /** Records `prev` as an undoable step behind the current state. */
  const record = useCallback(
    (prev: T) => setH((s) => ({ past: [...s.past, prev].slice(-LIMIT), present: s.present, future: [] })),
    [],
  )

  /** Replaces the state and forgets all history. */
  const reset = useCallback((next: T) => setH({ past: [], present: next, future: [] }), [])

  const undo = useCallback(
    () =>
      setH((s) =>
        s.past.length
          ? { past: s.past.slice(0, -1), present: s.past[s.past.length - 1], future: [s.present, ...s.future] }
          : s,
      ),
    [],
  )

  const redo = useCallback(
    () =>
      setH((s) =>
        s.future.length
          ? { past: [...s.past, s.present], present: s.future[0], future: s.future.slice(1) }
          : s,
      ),
    [],
  )

  return { state: h.present, canUndo: h.past.length > 0, canRedo: h.future.length > 0, commit, preview, record, reset, undo, redo }
}
