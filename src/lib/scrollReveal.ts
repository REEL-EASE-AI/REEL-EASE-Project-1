/**
 * The scroll animation on the landing page. An element marked `data-reveal` waits just off the edge of the screen it will come from,
 * and eases into place when it scrolls into view: from below when the person scrolls down, and from above when they scroll back up
 * (it goes back to waiting once it has left the screen, so it plays again each time). Nothing here moves anything that is already on
 * the screen, and the styles are in `index.css`.
 *
 * Where there is no `IntersectionObserver`, or the person asks their system for less motion, nothing is hidden or moved at all.
 */

const ATTR = 'data-reveal'
const FROM = 'data-from'
/** How much of an element must be on the screen before it comes in: a tenth of it, or a third of the screen if it is very tall. */
const SHARE = 0.1

export function installScrollReveal(doc: Document = document): () => void {
  const view = doc.defaultView
  if (!view || typeof view.IntersectionObserver === 'undefined') return () => {}
  if (view.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return () => {}

  const els = Array.from(doc.querySelectorAll<HTMLElement>(`[${ATTR}]`))
  const wait = (el: HTMLElement, from: 'below' | 'above') => { el.setAttribute(ATTR, 'out'); el.setAttribute(FROM, from) }
  const show = (el: HTMLElement) => el.setAttribute(ATTR, 'in')

  // Until the first look, everything waits below. The first look puts what is on the screen in, and what is above it, above.
  for (const el of els) wait(el, 'below')

  const seen = new view.IntersectionObserver((entries) => {
    for (const e of entries) {
      const el = e.target as HTMLElement
      if (!e.isIntersecting) { wait(el, e.boundingClientRect.top > 0 ? 'below' : 'above'); continue }
      const enough = e.intersectionRatio >= SHARE || e.intersectionRect.height >= view.innerHeight / 3
      if (enough || el.getAttribute(ATTR) === 'in') show(el)
    }
  }, { threshold: [0, SHARE] })
  els.forEach((el) => seen.observe(el))

  return () => {
    seen.disconnect()
    for (const el of els) { el.setAttribute(ATTR, ''); el.removeAttribute(FROM) }
  }
}
