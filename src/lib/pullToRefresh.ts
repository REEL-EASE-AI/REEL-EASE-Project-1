/**
 * Pull down to refresh, on a touch screen. Dragging the page down from the very top stretches it like a rubber band: it follows the
 * finger, harder and harder the further it goes, and a small round mark shows in the gap above it (an arrow that turns over once the
 * pull is far enough). Let go before that and the page springs back; let go after it and the page rests a moment with a spinning ring
 * while it is loaded again.
 *
 * It only starts when the page, and every scrolling area under the finger, is at its top, so scrolling a list back up is never taken for
 * a pull. It leaves alone: a second finger, a swipe sideways or up, a page that is pinched in, a field being touched, anything that
 * takes its own drags (`touch-action: none`, or `data-no-pull`), and any page with a dialog open. With "reduce motion" on it is not
 * installed at all, so the browser's own pull to refresh stays as it was.
 */

/** The furthest the page can be pulled, in pixels. The pull gets harder the nearer it comes, and never reaches it. */
export const LIMIT = 260
/** How far down the page must be when the finger lets go for it to load again. */
export const TRIGGER = 64
/** Where the page rests, in pixels from the top, while it loads again. */
export const HOLD = 56
/** How far the finger moves before it is decided whether this is a pull (down, mostly up and down) or something else. */
export const START = 8
/** How long the page takes to spring back, and to settle at HOLD. */
export const SPRING_MS = 300
/** How long the page stays at HOLD, with the ring turning, before it is loaded again. */
export const LOAD_MS = 260

const ROOT_CLASS = 'ptr-on'

/** The rubber band: how far the page has moved for a finger that has moved `finger` pixels. Slows down the further it goes, towards LIMIT. */
export function rubber(finger: number): number {
  if (!(finger > 0)) return 0
  return (1 - 1 / ((finger * 0.55) / LIMIT + 1)) * LIMIT
}

export interface PullOptions {
  /** Loads the page again. */
  reload?: () => void
  /** The page's own element, the one that is moved. */
  target?: () => HTMLElement | null
}

type Phase = 'idle' | 'watch' | 'pull' | 'skip' | 'loading'

function scrolledDown(doc: Document): boolean {
  const top = Math.max(doc.scrollingElement?.scrollTop ?? 0, doc.documentElement.scrollTop, doc.body?.scrollTop ?? 0, window.scrollY || 0)
  return top > 0
}

/** Whether a dialog is on the screen now. The app keeps some shut ones in the page (the assistant's chat), and those do not count. */
function dialogOpen(doc: Document): boolean {
  for (const el of doc.querySelectorAll('[role="dialog"], [aria-modal="true"]')) {
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden') continue
    if (el.closest('[hidden], [aria-hidden="true"]')) continue
    return true
  }
  return false
}

/** Whether a touch that starts on `from` may not begin a pull. */
function blocked(from: EventTarget | null, doc: Document): boolean {
  if (dialogOpen(doc)) return true
  if ((window.visualViewport?.scale ?? 1) > 1.01) return true
  if (scrolledDown(doc)) return true
  let el = from instanceof Element ? from : null
  while (el && el !== doc.body && el !== doc.documentElement) {
    if (el.hasAttribute('data-no-pull')) return true
    if (el.matches('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return true
    const cs = getComputedStyle(el)
    const action = cs.touchAction ?? ''
    if (/\bnone\b|\bpan-x\b/.test(action)) return true // it takes its own drags
    if (/(auto|scroll|overlay)/.test(cs.overflowY ?? '') && el.scrollHeight > el.clientHeight + 1 && el.scrollTop > 0) return true // a list that is not at its top
    el = el.parentElement
  }
  return false
}

/** The round mark in the gap above the page. It is outside the page's own element, so it stays put while the page moves. */
function makeBadge(doc: Document): HTMLElement {
  const badge = doc.createElement('div')
  badge.className = 'ptr-badge'
  badge.setAttribute('aria-hidden', 'true')
  badge.innerHTML =
    '<span class="ptr-arrow"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v10M3.5 8.5 8 13l4.5-4.5"/></svg></span><span class="ptr-ring"></span>'
  doc.body.appendChild(badge)
  return badge
}

/** Turns pull to refresh on. Returns a function that turns it off again. */
export function installPullToRefresh(options: PullOptions = {}): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {}
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return () => {}
  const doc = document
  const reload = options.reload ?? (() => window.location.reload())
  const page = options.target ?? (() => doc.getElementById('root'))
  doc.documentElement.classList.add(ROOT_CLASS) // the browser's own pull to refresh and bounce are off (index.css)

  let phase: Phase = 'idle'
  let x0 = 0
  let y0 = 0
  let ready = false
  let badge: HTMLElement | null = null
  let settle = 0
  let load = 0

  const place = (offset: number, spring: boolean) => {
    const el = page()
    if (!el) return
    el.style.transition = spring ? `transform ${SPRING_MS}ms cubic-bezier(0.2, 0.8, 0.2, 1)` : 'none'
    el.style.transform = `translate3d(0, ${offset}px, 0)`
    if (!badge) badge = makeBadge(doc)
    badge.style.transition = spring ? `opacity ${SPRING_MS}ms ease, transform ${SPRING_MS}ms cubic-bezier(0.2, 0.8, 0.2, 1)` : 'none'
    badge.style.opacity = String(Math.max(0, Math.min(1, (offset - 6) / 30)))
    badge.style.transform = `translate3d(0, ${Math.max(0, offset / 2 - 16)}px, 0)`
  }
  /** Takes the page's own transform off, so nothing is left that would hold a fixed element to the page (a transform does that, even a zero one). */
  const clear = () => {
    const el = page()
    if (el) { el.style.transform = ''; el.style.transition = '' }
    if (badge) { badge.style.opacity = '0'; badge.style.transition = ''; badge.classList.remove('ptr-ready', 'ptr-loading') }
    phase = 'idle'
  }
  const springBack = () => {
    place(0, true)
    window.clearTimeout(settle)
    settle = window.setTimeout(clear, SPRING_MS + 40)
  }

  const start = (e: TouchEvent) => {
    if (phase !== 'idle') return
    if (e.touches.length !== 1) return
    if (blocked(e.target, doc)) { phase = 'skip'; return }
    window.clearTimeout(settle)
    x0 = e.touches[0].clientX
    y0 = e.touches[0].clientY
    ready = false
    phase = 'watch'
  }
  const move = (e: TouchEvent) => {
    if (phase !== 'watch' && phase !== 'pull') return
    if (e.touches.length !== 1) { if (phase === 'pull') { phase = 'skip'; springBack() } else phase = 'skip'; return }
    const dy = e.touches[0].clientY - y0
    const dx = e.touches[0].clientX - x0
    if (phase === 'watch') {
      if (Math.abs(dy) < START && Math.abs(dx) < START) return
      if (dy <= 0 || Math.abs(dx) > dy) { phase = 'skip'; return } // up, or sideways: not a pull
      phase = 'pull'
    }
    if (scrolledDown(doc)) { phase = 'skip'; springBack(); return }
    if (e.cancelable) e.preventDefault() // the browser has nothing of its own to do with this drag
    const offset = rubber(dy - START)
    place(offset, false)
    ready = offset >= TRIGGER
    badge?.classList.toggle('ptr-ready', ready)
  }
  const end = (e: TouchEvent) => {
    if (phase === 'pull') {
      if (ready && e.type === 'touchend') {
        phase = 'loading'
        place(HOLD, true)
        badge?.classList.remove('ptr-ready')
        badge?.classList.add('ptr-loading')
        load = window.setTimeout(reload, LOAD_MS)
      } else springBack()
      return
    }
    if (phase !== 'loading') phase = 'idle'
  }

  doc.addEventListener('touchstart', start, { passive: true })
  doc.addEventListener('touchmove', move, { passive: false })
  doc.addEventListener('touchend', end, { passive: true })
  doc.addEventListener('touchcancel', end, { passive: true })
  return () => {
    doc.removeEventListener('touchstart', start)
    doc.removeEventListener('touchmove', move)
    doc.removeEventListener('touchend', end)
    doc.removeEventListener('touchcancel', end)
    window.clearTimeout(settle)
    window.clearTimeout(load)
    clear()
    badge?.remove()
    badge = null
    doc.documentElement.classList.remove(ROOT_CLASS)
  }
}
