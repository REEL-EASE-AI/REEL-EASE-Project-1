import { useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

/** How long a page is held at its top after it opens (about half a second of frames), and what counts as the person taking over. */
const HOLD_FRAMES = 30
const TAKEN_OVER = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const

/**
 * Every page opens at its top. The window keeps its scroll position from one page to the next, so a page reached from one that had
 * been scrolled (logging in from a form that was scrolled down, then landing on the home page) used to open part-way down. Going
 * back or forward is left to the browser, which puts a page back where it was. A link to a place on the same page changes only the
 * address after the #, not the page, so it does not come here, and a link that names a place (#something) is left to scroll there.
 *
 * It does not stop at the moment the page opens: for about half a second it puts the page back at the top if anything moves it
 * (the browser bringing a control into view, a position it restores, the layout settling), and lets go the moment the person
 * scrolls, clicks or types for themselves.
 */
export function ScrollToTop() {
  const { pathname, hash } = useLocation()
  const how = useNavigationType()
  const named = useRef(hash)
  named.current = hash // read when a page opens, not a reason to run again when only the # changes
  useLayoutEffect(() => {
    if (how === 'POP' || named.current) return
    let stopped = false
    let frame = 0
    let count = 0
    const top = () => { if (window.scrollY > 0) window.scrollTo(0, 0) }
    const stop = () => {
      stopped = true
      cancelAnimationFrame(frame)
      for (const e of TAKEN_OVER) window.removeEventListener(e, stop)
    }
    const hold = () => {
      if (stopped) return
      top()
      if (++count >= HOLD_FRAMES) stop()
      else frame = requestAnimationFrame(hold)
    }
    top()
    for (const e of TAKEN_OVER) window.addEventListener(e, stop, { passive: true })
    frame = requestAnimationFrame(hold)
    return stop
  }, [pathname, how])
  return null
}
