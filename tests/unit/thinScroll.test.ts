import { HANDLE, IDLE_MS, installThinScroll } from '../../src/lib/thinScroll'

/**
 * The thin scroll bar: a line the length of the scrolling area with a short handle on it. jsdom has no layout, so the sizes of the
 * area are given to it, the way a browser would measure them. What is checked is where the line and the handle go and what dragging
 * does, not how it looks (that is in the real-browser checks).
 */

interface Sizes { clientHeight: number; scrollHeight: number; clientWidth?: number; offsetTop?: number; offsetLeft?: number }

/** Gives an element sizes and a working scrollTop, and lets the test say it scrolled. */
function measure(el: HTMLElement, s: Sizes) {
  const state = { ...s, scrollTop: 0 }
  const def = (k: string, get: () => number, set?: (v: number) => void) => Object.defineProperty(el, k, { configurable: true, get, set })
  def('clientHeight', () => state.clientHeight)
  def('scrollHeight', () => state.scrollHeight)
  def('clientWidth', () => state.clientWidth ?? 300)
  def('clientLeft', () => 0)
  def('clientTop', () => 0)
  def('offsetTop', () => state.offsetTop ?? 40)
  def('offsetLeft', () => state.offsetLeft ?? 10)
  def('scrollTop', () => state.scrollTop, (v) => { state.scrollTop = Math.max(0, Math.min(v, state.scrollHeight - state.clientHeight)) })
  return state
}

let parent: HTMLElement
let area: HTMLElement
let off: () => void

const bar = () => parent.querySelector<HTMLElement>('.rail')
const handle = () => parent.querySelector<HTMLElement>('.rail-handle')
const flush = () => new Promise((r) => setTimeout(r, 0)) // lets the page's change watcher run
const at = (h: HTMLElement) => Number(/translateY\((-?\d+)px\)/.exec(h.style.transform)?.[1])

function build(sizes: Sizes = { clientHeight: 400, scrollHeight: 1600 }) {
  parent = document.createElement('div')
  area = document.createElement('div')
  area.className = 'rail-scroll'
  area.style.overflowY = 'auto'
  area.appendChild(document.createElement('p'))
  parent.appendChild(area)
  document.body.appendChild(parent)
  const state = measure(area, sizes)
  off = installThinScroll(document)
  return state
}

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { cb(0); return 0 })
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  window.scrollTo = vi.fn()
  document.body.innerHTML = ''
})
afterEach(() => {
  off?.()
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('the thin scroll bar', () => {
  it('is awake (rail-active) while the area is being scrolled, and goes back to sleep IDLE_MS after the last scroll, for the phone styles to hide it', () => {
    vi.useFakeTimers()
    try {
      const s = build()
      expect(bar()!.classList.contains('rail-active')).toBe(false) // not scrolled: not showing
      s.scrollTop = 100
      area.dispatchEvent(new Event('scroll'))
      expect(bar()!.classList.contains('rail-active')).toBe(true)
      vi.advanceTimersByTime(IDLE_MS - 1)
      s.scrollTop = 200
      area.dispatchEvent(new Event('scroll')) // scrolled again: the wait starts over
      vi.advanceTimersByTime(IDLE_MS - 1)
      expect(bar()!.classList.contains('rail-active')).toBe(true)
      vi.advanceTimersByTime(1)
      expect(bar()!.classList.contains('rail-active')).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not wake the bar when the area only changes size or content (nothing was scrolled)', async () => {
    const s = build()
    s.scrollHeight = 2400
    area.appendChild(document.createElement('p'))
    await flush()
    expect(bar()!.classList.contains('rail-active')).toBe(false)
  })

  it('forgets its wait when it is switched off', () => {
    vi.useFakeTimers()
    try {
      build()
      area.dispatchEvent(new Event('scroll'))
      const b = bar()!
      off()
      vi.advanceTimersByTime(IDLE_MS * 2) // nothing is left to change the removed bar
      expect(b.classList.contains('rail-active')).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('adds a line beside a scrolling area, hidden from assistive technology, and has the browser’s own bar step aside', () => {
    build()
    expect(bar()).not.toBeNull()
    expect(bar()!.getAttribute('aria-hidden')).toBe('true')
    expect(area.hasAttribute('data-rail')).toBe(true) // the CSS hides the native bar on this attribute
    expect(area.nextElementSibling).toBe(bar())
  })

  it('makes the line as long as the area, at the area’s top and right edge', () => {
    build({ clientHeight: 412, scrollHeight: 2000, clientWidth: 330, offsetTop: 56, offsetLeft: 8 })
    expect(bar()!.style.height).toBe('412px')
    expect(bar()!.style.top).toBe('56px')
    // the line's width is set by the stylesheet, which jsdom does not read; what is set here is where its left edge goes
    expect(bar()!.style.left).toBe(`${8 + 330 - bar()!.offsetWidth}px`)
  })

  it('keeps the handle short, whatever there is to scroll', () => {
    build({ clientHeight: 400, scrollHeight: 450 })
    expect(handle()!.style.height).toBe(`${HANDLE}px`)
    off(); document.body.innerHTML = ''
    build({ clientHeight: 400, scrollHeight: 90_000 })
    expect(handle()!.style.height).toBe(`${HANDLE}px`)
    expect(HANDLE).toBe(128) // twice the 64 it was, which was twice the 32 before
    expect(HANDLE).toBeLessThan(400) // still short next to the line it slides along
  })

  it('is never longer than half the line, so a very short area still has room to move it', () => {
    build({ clientHeight: 40, scrollHeight: 400 })
    expect(handle()!.style.height).toBe('20px')
  })

  it('moves the handle along the line as the area scrolls: top, middle, bottom', () => {
    const s = build({ clientHeight: 400, scrollHeight: 1600 }) // 1200 to scroll, the line less the handle to move along
    expect(at(handle()!)).toBe(0)
    s.scrollTop = 600
    area.dispatchEvent(new Event('scroll'))
    expect(at(handle()!)).toBe((400 - HANDLE) / 2)
    s.scrollTop = 1200
    area.dispatchEvent(new Event('scroll'))
    expect(at(handle()!)).toBe(400 - HANDLE)
  })

  it('shows no line while there is nothing to scroll, and shows it once there is', async () => {
    const s = build({ clientHeight: 400, scrollHeight: 400 })
    expect(bar()!.style.display).toBe('none')
    s.scrollHeight = 900
    area.dispatchEvent(new Event('scroll')) // any change the area reports is looked at again
    expect(bar()!.style.display).toBe('')
  })

  it('has none for an area that does not scroll up and down, even with too much in it', () => {
    build()
    off(); document.body.innerHTML = ''
    build()
    area.style.overflowY = 'hidden'
    area.dispatchEvent(new Event('scroll'))
    expect(bar()!.style.display).toBe('none')
  })

  it('scrolls the area when the handle is dragged, in proportion to how far along the line it goes', () => {
    const s = build({ clientHeight: 400, scrollHeight: 1600 })
    const h = handle()!
    h.dispatchEvent(new MouseEvent('pointerdown', { clientY: 100, button: 0, bubbles: true }))
    h.dispatchEvent(new MouseEvent('pointermove', { clientY: 100 + (400 - HANDLE) / 2, bubbles: true })) // halfway along what it can move
    expect(s.scrollTop).toBe(600)
    h.dispatchEvent(new MouseEvent('pointermove', { clientY: 100 + 5000, bubbles: true })) // past the end stops at the end
    expect(s.scrollTop).toBe(1200)
    h.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
    h.dispatchEvent(new MouseEvent('pointermove', { clientY: 100, bubbles: true })) // let go: it no longer follows
    expect(s.scrollTop).toBe(1200)
  })

  it('passes the mouse wheel on to the area when the pointer is over the handle', () => {
    const s = build()
    const wheel = new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true })
    handle()!.dispatchEvent(wheel)
    expect(s.scrollTop).toBe(120)
    expect(wheel.defaultPrevented).toBe(true)
  })

  it('gives one to an area that appears later, and takes it away when the area goes', async () => {
    build()
    const second = document.createElement('div')
    second.className = 'rail-scroll'
    second.style.overflowY = 'auto'
    parent.appendChild(second)
    measure(second, { clientHeight: 200, scrollHeight: 800 })
    await flush()
    expect(parent.querySelectorAll('.rail')).toHaveLength(2)
    second.remove()
    await flush()
    expect(parent.querySelectorAll('.rail')).toHaveLength(1) // the one for the area that is gone is gone with it
    area.remove()
    await flush()
    expect(parent.querySelectorAll('.rail')).toHaveLength(0)
  })

  it('makes a parent that is not positioned into something the line can be placed against', () => {
    parent = document.createElement('div')
    parent.style.position = 'static' // what a browser reports for an ordinary block
    area = document.createElement('div')
    area.className = 'rail-scroll'
    area.style.overflowY = 'auto'
    parent.appendChild(area)
    document.body.appendChild(parent)
    measure(area, { clientHeight: 400, scrollHeight: 1600 })
    off = installThinScroll(document)
    expect(parent.style.position).toBe('relative')
  })

  it('removes every bar and mark when it is switched off', () => {
    build()
    off()
    expect(document.querySelectorAll('.rail')).toHaveLength(0)
    expect(area.hasAttribute('data-rail')).toBe(false)
    expect(document.documentElement.hasAttribute('data-rail-page')).toBe(false)
  })
})

describe('the bar for a page that scrolls the whole window', () => {
  const page = (scrollHeight: number, viewport = 600) => {
    const root = document.documentElement
    let y = 0
    Object.defineProperty(root, 'scrollHeight', { configurable: true, get: () => scrollHeight })
    Object.defineProperty(root, 'clientHeight', { configurable: true, get: () => viewport })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: viewport })
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => y })
    window.scrollTo = vi.fn((o: ScrollToOptions | number) => { y = typeof o === 'number' ? o : (o.top ?? 0) }) as unknown as typeof window.scrollTo
    off = installThinScroll(document)
    return { scrollTo: (v: number) => { y = v; window.dispatchEvent(new Event('scroll')) } }
  }
  const pageBar = () => document.querySelector<HTMLElement>('.rail-page')

  it('puts the line at the window’s edge, the height of the window, with the same short handle', () => {
    page(3000)
    expect(pageBar()!.style.height).toBe('600px')
    expect(pageBar()!.style.display).toBe('')
    expect(document.querySelector<HTMLElement>('.rail-page .rail-handle')!.style.height).toBe(`${HANDLE}px`)
    expect(document.documentElement.hasAttribute('data-rail-page')).toBe(true)
  })

  it('follows the window as it scrolls, and can be dragged', () => {
    const w = page(1800) // 1200 to scroll, the line less the handle to move along
    const h = document.querySelector<HTMLElement>('.rail-page .rail-handle')!
    w.scrollTo(600)
    expect(at(h)).toBe((600 - HANDLE) / 2)
    h.dispatchEvent(new MouseEvent('pointerdown', { clientY: 0, button: 0, bubbles: true }))
    h.dispatchEvent(new MouseEvent('pointermove', { clientY: (600 - HANDLE) / 2, bubbles: true })) // half of the way again, from the middle
    expect(window.scrollY).toBe(1200)
  })

  it('wakes while the window scrolls, and sleeps again after IDLE_MS', () => {
    vi.useFakeTimers()
    try {
      const w = page(3000)
      expect(pageBar()!.classList.contains('rail-active')).toBe(false)
      w.scrollTo(400)
      expect(pageBar()!.classList.contains('rail-active')).toBe(true)
      vi.advanceTimersByTime(IDLE_MS)
      expect(pageBar()!.classList.contains('rail-active')).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('is not shown on a page that fits the window', () => {
    page(600)
    expect(pageBar()!.style.display).toBe('none')
  })
})
