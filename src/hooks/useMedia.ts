import { useEffect, useState } from 'react'

/** Whether a CSS media query currently matches, and it follows the window as it is resized. False where the browser cannot say. */
export function useMedia(query: string): boolean {
  const supported = typeof window.matchMedia === 'function'
  const [on, setOn] = useState(() => supported && window.matchMedia(query).matches)
  useEffect(() => {
    if (!supported) return
    const m = window.matchMedia(query)
    const f = () => setOn(m.matches)
    f()
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [query, supported])
  return on
}
