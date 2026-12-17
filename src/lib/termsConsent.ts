import { useSyncExternalStore } from 'react'
import { TERMS_VERSION } from './terms'

/**
 * "I have read and agree to the Terms", shared between the sign-up form and the Terms page. The Terms open in a new tab,
 * so the tick is kept in localStorage and the other tab hears about it. It only counts for this version of the Terms and
 * for two hours, so a box ticked long ago is not still ticked tomorrow.
 */
const KEY = 'taskflow.terms.agreed'
const LIFETIME_MS = 2 * 60 * 60 * 1000

function read(): boolean {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return false
    const v = JSON.parse(raw) as { version?: string; at?: number }
    return v.version === TERMS_VERSION && typeof v.at === 'number' && Date.now() - v.at < LIFETIME_MS
  } catch {
    return false
  }
}

const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

// The browser tells every other tab when one tab changes localStorage.
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) emit() })

export function setTermsAgreed(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, JSON.stringify({ version: TERMS_VERSION, at: Date.now() }))
    else localStorage.removeItem(KEY)
  } catch { /* private mode: the tick just stays in this tab */ }
  emit()
}

const subscribe = (cb: () => void) => { listeners.add(cb); return () => void listeners.delete(cb) }

export function useTermsAgreed() {
  const agreed = useSyncExternalStore(subscribe, read)
  return [agreed, setTermsAgreed] as const
}
