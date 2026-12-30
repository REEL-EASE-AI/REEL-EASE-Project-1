import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOLD, LIMIT, LOAD_MS, SPRING_MS, TRIGGER, installPullToRefresh, rubber } from '../../src/lib/pullToRefresh'

/** A touch event the way the page sees it: only the finger's place and how many fingers there are. */
function touch(type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel', y: number, from: Element = document.body, x = 100, fingers = 1) {
  const e = new Event(type, { bubbles: true, cancelable: true })
  const list = type === 'touchend' || type === 'touchcancel' ? [] : Array.from({ length: fingers }, (_, i) => ({ clientX: x + i * 40, clientY: y }))
  Object.defineProperty(e, 'touches', { value: list })
  from.dispatchEvent(e)
  return e
}
function pull(to: number, from: Element = document.body, x = 100) {
  touch('touchstart', 100, from, x)
  const move = touch('touchmove', 100 + to, from, x)
  return move
}
const offsetOf = (el: HTMLElement) => Number(/translate3d\(0(?:px)?, ([\d.]+)px/.exec(el.style.transform)?.[1] ?? 'NaN')

describe('pull down to refresh with a rubber band', () => {
  let page: HTMLElement
  let reload: () => void
  let stop: () => void

  beforeEach(() => {
    vi.useFakeTimers()
    document.body.innerHTML = '<div id="root"><main id="main"><p id="text">Page</p></main></div>'
    page = document.getElementById('root')!
    reload = vi.fn()
    stop = installPullToRefresh({ reload })
  })
  afterEach(() => {
    stop()
    vi.useRealTimers()
    document.documentElement.scrollTop = 0
    document.body.innerHTML = ''
  })

  it('has a pull that gets harder and harder and never reaches its limit', () => {
    expect(rubber(0)).toBe(0)
    expect(rubber(-30)).toBe(0)
    let last = 0
    for (const finger of [20, 60, 120, 240, 480, 960, 5000]) {
      const now = rubber(finger)
      expect(now).toBeGreaterThan(last)
      expect(now).toBeLessThan(LIMIT)
      last = now
    }
    expect(rubber(200) - rubber(100)).toBeLessThan(rubber(100) - rubber(0)) // the second hundred pixels of finger move the page less than the first
    expect(rubber(5000)).toBeGreaterThan(LIMIT * 0.9)
  })

  it('turns the browser’s own pull to refresh off while it is on, and back on when it is turned off', () => {
    expect(document.documentElement).toHaveClass('ptr-on')
    stop()
    expect(document.documentElement).not.toHaveClass('ptr-on')
    stop = installPullToRefresh({ reload })
  })

  it('stretches the page down after the finger, with a mark above it, and takes the browser’s own handling of the drag away', () => {
    const move = pull(120)
    expect(move.defaultPrevented).toBe(true)
    const at = offsetOf(page)
    expect(at).toBeGreaterThan(10)
    expect(at).toBeLessThan(120) // it follows the finger only part of the way
    expect(page.style.transition).toBe('none') // and with no delay while the finger is down
    const badge = document.querySelector('.ptr-badge') as HTMLElement
    expect(badge).not.toBeNull()
    expect(badge).toHaveAttribute('aria-hidden', 'true')
    expect(Number(badge.style.opacity)).toBeGreaterThan(0)
    touch('touchmove', 100 + 260)
    expect(offsetOf(page)).toBeGreaterThan(at) // further down is further, though less each time
    expect(offsetOf(page)).toBeLessThan(LIMIT)
  })

  it('shows the arrow turned over only once the pull is far enough to refresh', () => {
    pull(60)
    const badge = document.querySelector('.ptr-badge') as HTMLElement
    expect(offsetOf(page)).toBeLessThan(TRIGGER)
    expect(badge).not.toHaveClass('ptr-ready')
    touch('touchmove', 100 + 300)
    expect(offsetOf(page)).toBeGreaterThanOrEqual(TRIGGER)
    expect(badge).toHaveClass('ptr-ready')
    touch('touchmove', 100 + 70) // back up, short of it again
    expect(badge).not.toHaveClass('ptr-ready')
  })

  it('springs back, and loads nothing, when it is let go short of the distance', () => {
    pull(70)
    touch('touchend', 0)
    expect(offsetOf(page)).toBe(0)
    expect(page.style.transition).toContain(`${SPRING_MS}ms`)
    vi.advanceTimersByTime(SPRING_MS + 100)
    expect(page.style.transform).toBe('') // nothing is left on the page, not even a zero move, which would hold fixed things to it
    expect(page.style.transition).toBe('')
    vi.advanceTimersByTime(5_000)
    expect(reload).not.toHaveBeenCalled()
  })

  it('rests with a spinning ring, then loads the page again, when it is let go far enough', () => {
    pull(300)
    touch('touchend', 0)
    const badge = document.querySelector('.ptr-badge') as HTMLElement
    expect(offsetOf(page)).toBe(HOLD)
    expect(badge).toHaveClass('ptr-loading')
    expect(reload).not.toHaveBeenCalled()
    vi.advanceTimersByTime(LOAD_MS - 10)
    expect(reload).not.toHaveBeenCalled()
    vi.advanceTimersByTime(20)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('springs back and does not load when the touch is cancelled by the browser', () => {
    pull(300)
    touch('touchcancel', 0)
    expect(offsetOf(page)).toBe(0)
    vi.advanceTimersByTime(5_000)
    expect(reload).not.toHaveBeenCalled()
  })

  it('does nothing for a swipe up, a swipe sideways, or a tap', () => {
    for (const [dy, dx] of [[-80, 0], [30, 120], [2, 2]] as const) {
      touch('touchstart', 200, document.body, 100)
      const move = new Event('touchmove', { bubbles: true, cancelable: true })
      Object.defineProperty(move, 'touches', { value: [{ clientX: 100 + dx, clientY: 200 + dy }] })
      document.body.dispatchEvent(move)
      expect(move.defaultPrevented).toBe(false)
      touch('touchend', 0)
      expect(page.style.transform).toBe('')
    }
    expect(reload).not.toHaveBeenCalled()
  })

  it('does nothing when the page is not at its top', () => {
    document.documentElement.scrollTop = 40
    const move = pull(200)
    expect(move.defaultPrevented).toBe(false)
    expect(page.style.transform).toBe('')
  })

  it('does nothing when the finger is on a list that is not at its top, but works from one that is', () => {
    const list = document.createElement('div')
    list.style.overflowY = 'auto'
    Object.defineProperty(list, 'scrollHeight', { value: 800, configurable: true })
    Object.defineProperty(list, 'clientHeight', { value: 300, configurable: true })
    document.getElementById('main')!.appendChild(list)
    list.scrollTop = 120
    expect(pull(200, list).defaultPrevented).toBe(false)
    touch('touchend', 0)
    list.scrollTop = 0
    expect(pull(200, list).defaultPrevented).toBe(true)
  })

  it('does nothing while a dialog is open, on a field, or on something that takes its own drags', () => {
    const field = document.createElement('input')
    const own = document.createElement('div')
    own.setAttribute('data-no-pull', '')
    document.getElementById('main')!.append(field, own)
    expect(pull(200, field).defaultPrevented).toBe(false)
    touch('touchend', 0)
    expect(pull(200, own).defaultPrevented).toBe(false)
    touch('touchend', 0)
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    document.body.appendChild(dialog)
    expect(pull(200).defaultPrevented).toBe(false)
    touch('touchend', 0)
    dialog.remove()
    expect(pull(200).defaultPrevented).toBe(true)
  })

  it('is not stopped by a dialog that is in the page but shut (the assistant’s chat is kept there, hidden)', () => {
    touch('touchend', 0)
    const shut = document.createElement('section')
    shut.setAttribute('role', 'dialog')
    shut.style.display = 'none'
    const hidden = document.createElement('section')
    hidden.setAttribute('role', 'dialog')
    hidden.setAttribute('hidden', '')
    document.body.append(shut, hidden)
    expect(pull(200).defaultPrevented).toBe(true)
    touch('touchend', 0)
    shut.style.display = 'block' // opened: now it is in the way
    expect(pull(200).defaultPrevented).toBe(false)
  })

  it('lets go of the pull when a second finger comes down', () => {
    pull(150)
    touch('touchmove', 260, document.body, 100, 2)
    expect(offsetOf(page)).toBe(0)
    touch('touchend', 0)
    vi.advanceTimersByTime(5_000)
    expect(reload).not.toHaveBeenCalled()
  })

  it('is not turned on at all when the person has asked for less motion', () => {
    stop()
    const original = window.matchMedia
    window.matchMedia = ((q: string) => ({ matches: /reduce/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia
    try {
      stop = installPullToRefresh({ reload })
      expect(document.documentElement).not.toHaveClass('ptr-on') // the browser's own pull to refresh is left as it was
      expect(pull(200).defaultPrevented).toBe(false)
    } finally {
      window.matchMedia = original
    }
  })

  it('takes everything away when it is turned off: the page, the mark and the listeners', () => {
    pull(150)
    stop()
    expect(page.style.transform).toBe('')
    expect(document.querySelector('.ptr-badge')).toBeNull()
    expect(pull(200).defaultPrevented).toBe(false)
    stop = installPullToRefresh({ reload })
  })
})
