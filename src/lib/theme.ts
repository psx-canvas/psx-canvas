import { useCallback, useEffect, useState } from 'react'

export type ThemePref = 'auto' | 'light' | 'dark'
const KEY = 'psx-theme'

function load(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'light' || v === 'dark' || v === 'auto') return v
  } catch {
    /* storage unavailable */
  }
  return 'auto'
}

/** Theme preference (auto follows the OS) plus the resolved light/dark value. */
export function useTheme() {
  const [pref, setPref] = useState<ThemePref>(load)
  const [systemLight, setSystemLight] = useState(
    () => matchMedia('(prefers-color-scheme: light)').matches,
  )

  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: light)')
    const onChange = () => setSystemLight(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const resolved: 'light' | 'dark' = pref === 'auto' ? (systemLight ? 'light' : 'dark') : pref

  useEffect(() => {
    document.documentElement.dataset.theme = resolved
  }, [resolved])

  const set = useCallback((next: ThemePref) => {
    setPref(next)
    try {
      localStorage.setItem(KEY, next)
    } catch {
      /* storage unavailable */
    }
  }, [])

  return { pref, resolved, set }
}
