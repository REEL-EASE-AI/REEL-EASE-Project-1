import { useCallback, useSyncExternalStore } from 'react'

/** 'system' follows the computer's own light or dark setting, and changes with it. */
export type Theme = 'system' | 'light' | 'dark'
const KEY = 'taskflow.theme'
const QUERY = '(prefers-color-scheme: dark)'

/** What was chosen last time. Nothing chosen yet means light. */
export function readTheme(): Theme {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'dark' || v === 'system' ? v : 'light'
  } catch {
    return 'light'
  }
}

const media = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null)
export const resolveTheme = (t: Theme): 'light' | 'dark' => (t === 'system' ? (media()?.matches ? 'dark' : 'light') : t)

/** The colour of the browser's own bar on a phone (the page colour of each theme). */
export const BROWSER_BAR = { light: '#f7f8fb', dark: '#0f1219' } as const

export function applyTheme(t: Theme) {
  const dark = resolveTheme(t) === 'dark'
  document.documentElement.classList.toggle('dark', dark)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? BROWSER_BAR.dark : BROWSER_BAR.light)
}

// One value shared by everything that shows the theme (the sidebar switch and the settings list), so they never disagree.
let current: Theme = readTheme()
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

let watching = false
function followSystem() {
  const m = media()
  if (watching || !m) return
  watching = true
  m.addEventListener?.('change', () => {
    if (current !== 'system') return
    applyTheme(current)
    emit()
  })
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  followSystem()
  return () => void listeners.delete(cb)
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, () => current)
  const resolved = useSyncExternalStore(subscribe, () => resolveTheme(current))
  const setTheme = useCallback((t: Theme) => {
    current = t
    try { localStorage.setItem(KEY, t) } catch { /* private mode: the choice just will not be remembered */ }
    applyTheme(t)
    emit()
  }, [])
  return { theme, resolved, setTheme }
}
