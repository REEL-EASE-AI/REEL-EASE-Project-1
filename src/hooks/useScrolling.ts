import { useEffect, useState } from 'react'

/**
 * True while the page itself is being scrolled, and for `settle` ms after the last movement; false again once it has stopped. A shift of a pixel
 * or two (the page bouncing at its end) is not scrolling, and neither is a side-to-side scroll inside a box on the page. Only the page's own
 * scroll counts, and only while `enabled`.
 */
export function useScrolling(enabled: boolean, settle = 250): boolean {
  const [scrolling, setScrolling] = useState(false)
  useEffect(() => {
    if (!enabled) { setScrolling(false); return }
    let last = window.scrollY
    let timer = 0
    const onScroll = () => {
      const y = window.scrollY
      if (Math.abs(y - last) < 2) return
      last = y
      setScrolling(true)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setScrolling(false), settle)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); window.clearTimeout(timer) }
  }, [enabled, settle])
  return scrolling
}
