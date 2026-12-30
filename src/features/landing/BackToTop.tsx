import { useEffect, useState, type RefObject } from 'react'
import { ArrowUp } from '../../components/ui/DotArrows'
import { cn } from '../../lib/cn'

/** How far down the page must have been scrolled before the arrow can show (a page that is not scrolled has nothing to go back to). */
export const SCROLLED_PX = 8

/**
 * A small round arrow at the middle of the top of the footer (it goes inside the footer's blue block, which is its positioned parent), that fades in once the foot
 * of the page has come into view and takes the visitor back to the top of the page. While it is not showing it is also hidden from screen readers and keyboards,
 * so there is never a button that cannot be seen.
 */
export function BackToTop({ foot }: { foot: RefObject<HTMLElement | null> }) {
  const [show, setShow] = useState(false)

  useEffect(() => {
    let queued = 0
    const check = () => {
      queued = 0
      const el = foot.current
      if (!el) return setShow(false)
      const reached = el.getBoundingClientRect().top < window.innerHeight - 1 // the top of the footer is on the screen
      setShow(reached && window.scrollY > SCROLLED_PX)
    }
    const soon = () => { if (!queued) queued = window.requestAnimationFrame(check) }
    check()
    window.addEventListener('scroll', soon, { passive: true })
    window.addEventListener('resize', soon)
    return () => {
      window.removeEventListener('scroll', soon)
      window.removeEventListener('resize', soon)
      if (queued) window.cancelAnimationFrame(queued)
    }
  }, [foot])

  const up = () => {
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    window.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
    ;(document.activeElement as HTMLElement | null)?.blur() // the arrow goes away as the footer leaves the screen, and focus must not stay on it
  }

  return (
    <button type="button" onClick={up} aria-label="Back to top" aria-hidden={!show || undefined} tabIndex={show ? 0 : -1} data-shown={show ? '' : undefined}
      className={cn(
        'absolute left-1/2 top-[10.91px] z-10 -ml-[18px] flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#2c64f2] shadow-float transition-[opacity,transform] duration-200 ease-calm hover:bg-white/90 focus-visible:outline-white motion-reduce:transition-none',
        show ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-2 opacity-0',
      )}>
      <ArrowUp size={18} strokeWidth={1.75} aria-hidden="true" />
    </button>
  )
}
