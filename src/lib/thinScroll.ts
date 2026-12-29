/**
 * The scroll bar used everywhere in the app: a thin line the whole length of the area that scrolls, with a short handle on it that
 * you drag. Browsers cannot make the handle a fixed short length (its length follows how much there is to scroll), so this draws
 * its own and leaves the real scrolling alone: wheel, touch, keyboard, find-in-page and "scroll into view" all work as before.
 *
 * An element opts in with the class `rail-scroll`. The bar is added next to it and is hidden from assistive technology (it only
 * repeats what the scrolling area already says). The page itself, when it is what scrolls, gets the same bar at the window's edge.
 * Elements that are not scrollable at the moment have no bar, and it follows size and content changes by itself.
 */

/** How long the handle (the scroll bar's thumb) is, in pixels, whatever the length of what is being scrolled. */
export const HANDLE = 128
/**
 * On a phone (or any touch screen) the bar is only there while the page is being scrolled, and fades this long after the last scroll
 * (index.css has the look of it). The bar is told it is awake with the class `rail-active`.
 */
export const IDLE_MS = 900
const ACTIVE = 'rail-active'
const MARK = 'rail-scroll'
const SELECTOR = `.${MARK}`

interface Rail {
  el: HTMLElement
  stop: () => void
}

/** Whether an element's own content scrolls up and down right now, and how far. */
function range(el: Element): number {
  const room = el.scrollHeight - el.clientHeight
  return room > 1 && el.clientHeight > 0 ? room : 0
}

function frame(run: () => void): () => void {
  let queued = false
  return () => {
    if (queued) return
    queued = true
    requestAnimationFrame(() => { queued = false; run() })
  }
}

/** The handle: its position follows the scroll position along the line, and it can be dragged. */
function makeParts(doc: Document) {
  const box = doc.createElement('div')
  box.className = 'rail'
  box.setAttribute('aria-hidden', 'true')
  const handle = doc.createElement('div')
  handle.className = 'rail-handle'
  box.appendChild(handle)
  return { box, handle }
}

/** Lets the handle be dragged, and the wheel work while the pointer is over it. `scroller` is what really scrolls. */
function drag(handle: HTMLElement, box: HTMLElement, scroller: { top: () => number; set: (v: number) => void; by: (d: number) => void; room: () => number; length: () => number }) {
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    try { handle.setPointerCapture?.(e.pointerId) } catch { /* not every browser lets a pointer be captured */ }
    const y0 = e.clientY
    const top0 = scroller.top()
    const per = scroller.room() / Math.max(1, scroller.length() - Math.min(HANDLE, scroller.length() / 2)) // pixels scrolled per pixel dragged
    box.classList.add('rail-held')
    const move = (m: PointerEvent) => scroller.set(top0 + (m.clientY - y0) * per)
    const end = () => {
      box.classList.remove('rail-held')
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', end)
      handle.removeEventListener('pointercancel', end)
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', end)
    handle.addEventListener('pointercancel', end)
  }
  const wheel = (e: WheelEvent) => { e.preventDefault(); scroller.by(e.deltaY) } // the handle sits beside the area, so the wheel is passed on
  handle.addEventListener('pointerdown', down)
  handle.addEventListener('wheel', wheel, { passive: false })
  return () => { handle.removeEventListener('pointerdown', down); handle.removeEventListener('wheel', wheel) }
}

/** Marks the bar as awake whenever the area is scrolled, and lets it go back to sleep IDLE_MS after the last scroll. */
function wakes(box: HTMLElement) {
  let timer = 0
  return {
    wake: () => {
      box.classList.add(ACTIVE)
      clearTimeout(timer)
      timer = window.setTimeout(() => box.classList.remove(ACTIVE), IDLE_MS)
    },
    stop: () => { clearTimeout(timer); box.classList.remove(ACTIVE) },
  }
}

function place(box: HTMLElement, handle: HTMLElement, length: number, at: number, scrolled: number, room: number) {
  const h = Math.min(HANDLE, Math.floor(length / 2))
  handle.style.height = `${h}px`
  handle.style.transform = `translateY(${Math.round((Math.min(Math.max(scrolled, 0), room) / room) * (length - h))}px)`
  box.style.height = `${length}px`
  box.style.top = `${at}px`
}

function attach(el: HTMLElement): Rail | null {
  const parent = el.parentElement
  const doc = el.ownerDocument
  const view = doc.defaultView
  if (!parent || !view) return null
  // The bar is positioned against the parent, so the parent must be something to position against.
  if (view.getComputedStyle(parent).position === 'static') parent.style.position = 'relative'
  const { box, handle } = makeParts(doc)
  parent.insertBefore(box, el.nextSibling)
  el.setAttribute('data-rail', '')

  const update = () => {
    const cs = view.getComputedStyle(el)
    const room = cs.display !== 'none' && (cs.overflowY === 'auto' || cs.overflowY === 'scroll') ? range(el) : 0
    box.style.display = room ? '' : 'none'
    if (!room) return
    box.style.left = `${el.offsetLeft + el.clientLeft + el.clientWidth - box.offsetWidth}px`
    place(box, handle, el.clientHeight, el.offsetTop + el.clientTop, el.scrollTop, room)
  }
  const later = frame(update)
  const awake = wakes(box)
  const onScroll = () => { awake.wake(); later() }

  const stopDrag = drag(handle, box, {
    top: () => el.scrollTop, set: (v) => { el.scrollTop = v }, by: (d) => { el.scrollTop += d }, room: () => range(el), length: () => el.clientHeight,
  })
  el.addEventListener('scroll', onScroll, { passive: true })
  const sizes = new ResizeObserver(later)
  const watchKids = () => { sizes.disconnect(); sizes.observe(el); for (const k of Array.from(el.children)) sizes.observe(k) }
  watchKids()
  const kids = new MutationObserver(() => { watchKids(); later() })
  kids.observe(el, { childList: true })
  view.addEventListener('resize', later)
  update()

  return {
    el,
    stop: () => {
      stopDrag()
      awake.stop()
      el.removeEventListener('scroll', onScroll)
      sizes.disconnect()
      kids.disconnect()
      view.removeEventListener('resize', later)
      el.removeAttribute('data-rail')
      box.remove()
    },
  }
}

/** The bar for the page itself, for the pages that scroll the whole window. */
function attachPage(doc: Document): Rail | null {
  const view = doc.defaultView
  const root = doc.documentElement
  if (!view) return null
  const { box, handle } = makeParts(doc)
  box.classList.add('rail-page')
  doc.body.appendChild(box)
  root.setAttribute('data-rail-page', '')

  const update = () => {
    const room = range(root)
    box.style.display = room ? '' : 'none'
    if (!room) return
    place(box, handle, view.innerHeight, 0, view.scrollY, room)
  }
  const later = frame(update)
  const awake = wakes(box)
  const onScroll = () => { awake.wake(); later() }
  const stopDrag = drag(handle, box, {
    top: () => view.scrollY, set: (v) => view.scrollTo({ top: v }), by: (d) => view.scrollBy({ top: d }), room: () => range(root), length: () => view.innerHeight,
  })
  view.addEventListener('scroll', onScroll, { passive: true })
  view.addEventListener('resize', later)
  const sizes = new ResizeObserver(later)
  sizes.observe(doc.body)
  update()
  return {
    el: root,
    stop: () => {
      stopDrag()
      awake.stop()
      view.removeEventListener('scroll', onScroll)
      view.removeEventListener('resize', later)
      sizes.disconnect()
      root.removeAttribute('data-rail-page')
      box.remove()
    },
  }
}

/**
 * Starts giving every `rail-scroll` element, and the page, the bar. It looks again whenever the page's elements change, so a panel
 * that opens later has it too, and a panel that closes leaves nothing behind. Returns a function that removes it all.
 */
export function installThinScroll(doc: Document = document): () => void {
  const view = doc.defaultView
  if (!view || typeof ResizeObserver === 'undefined' || typeof requestAnimationFrame === 'undefined') return () => {}
  const rails = new Map<Element, Rail>()
  let page: Rail | null = null

  const scan = () => {
    for (const [el, rail] of rails) {
      if (!el.isConnected) { rail.stop(); rails.delete(el) }
    }
    for (const el of Array.from(doc.querySelectorAll<HTMLElement>(`${SELECTOR}:not([data-rail])`))) {
      const rail = attach(el)
      if (rail) rails.set(el, rail)
    }
    if (!page && doc.body) page = attachPage(doc)
  }
  const later = frame(scan)
  scan()
  const watch = new MutationObserver(later)
  watch.observe(doc.body, { childList: true, subtree: true })

  return () => {
    watch.disconnect()
    for (const rail of rails.values()) rail.stop()
    rails.clear()
    page?.stop()
    page = null
  }
}
