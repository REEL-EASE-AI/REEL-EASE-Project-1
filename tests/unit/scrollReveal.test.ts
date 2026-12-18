import { installScrollReveal } from '../../src/lib/scrollReveal'

/**
 * The landing page's scroll animation: a block waits off the edge it will come from, comes in when it scrolls into view (from below
 * when scrolling down, from above when scrolling back up), and waits again once it has left, so it plays every time.
 */

type Entry = Partial<IntersectionObserverEntry> & { target: Element }
let callback: (entries: Entry[]) => void
let observed: Element[]
let disconnected: boolean

class FakeObserver {
  constructor(cb: (entries: Entry[]) => void) { callback = cb; observed = []; disconnected = false }
  observe(el: Element) { observed.push(el) }
  disconnect() { disconnected = true }
  unobserve() {}
  takeRecords() { return [] }
}

function block(id: string) {
  const el = document.createElement('div')
  el.id = id
  el.setAttribute('data-reveal', '')
  document.body.appendChild(el)
  return el
}
const see = (target: Element, how: { in: boolean; ratio?: number; top?: number; height?: number }) =>
  callback([{
    target, isIntersecting: how.in, intersectionRatio: how.ratio ?? (how.in ? 0.5 : 0),
    boundingClientRect: { top: how.top ?? 0 } as DOMRectReadOnly, intersectionRect: { height: how.height ?? 200 } as DOMRectReadOnly,
  }])
const state = (el: Element) => [el.getAttribute('data-reveal'), el.getAttribute('data-from')]

let stop: () => void
beforeEach(() => {
  document.body.innerHTML = ''
  window.IntersectionObserver = FakeObserver as unknown as typeof IntersectionObserver
  window.matchMedia = ((q: string) => ({ media: q, matches: false, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
})
afterEach(() => { stop?.(); delete (window as { IntersectionObserver?: unknown }).IntersectionObserver })

describe('the scroll animation', () => {
  it('has every marked block wait below until it is looked at, and watches each of them', () => {
    const a = block('a'); const b = block('b')
    stop = installScrollReveal()
    expect(observed).toEqual([a, b])
    expect(state(a)).toEqual(['out', 'below'])
    expect(state(b)).toEqual(['out', 'below'])
  })

  it('brings a block in when it scrolls into view, and has it wait again, on the side it left by, when it has gone', () => {
    const a = block('a')
    stop = installScrollReveal()
    see(a, { in: true, ratio: 0.4 })
    expect(state(a)[0]).toBe('in')
    see(a, { in: false, top: -500 }) // scrolled down past it: it left through the top
    expect(state(a)).toEqual(['out', 'above'])
    see(a, { in: true, ratio: 0.3 }) // scrolling back up: it comes in again, from above
    expect(state(a)[0]).toBe('in')
    see(a, { in: false, top: 900 }) // scrolled up past it: it left through the bottom
    expect(state(a)).toEqual(['out', 'below'])
  })

  it('waits until a tenth of a block is on the screen, or a third of the screen is taken up by a very tall one', () => {
    const a = block('a'); const tall = block('tall')
    stop = installScrollReveal()
    see(a, { in: true, ratio: 0.02, height: 8 })
    expect(state(a)[0]).toBe('out') // only its first edge so far
    see(a, { in: true, ratio: 0.12 })
    expect(state(a)[0]).toBe('in')
    see(a, { in: true, ratio: 0.03, height: 10 }) // it is leaving, and stays until it has gone
    expect(state(a)[0]).toBe('in')
    see(tall, { in: true, ratio: 0.02, height: window.innerHeight / 2 })
    expect(state(tall)[0]).toBe('in')
  })

  it('puts everything back as it was when it is stopped', () => {
    const a = block('a')
    stop = installScrollReveal()
    see(a, { in: false, top: -10 })
    stop()
    expect(disconnected).toBe(true)
    expect(a.getAttribute('data-reveal')).toBe('') // visible: not hidden, not moved
    expect(a.hasAttribute('data-from')).toBe(false)
  })

  it('does nothing without an IntersectionObserver, or when less motion is asked for', () => {
    const a = block('a')
    delete (window as { IntersectionObserver?: unknown }).IntersectionObserver
    stop = installScrollReveal()
    expect(a.getAttribute('data-reveal')).toBe('')
    window.IntersectionObserver = FakeObserver as unknown as typeof IntersectionObserver
    window.matchMedia = ((q: string) => ({ media: q, matches: q.includes('prefers-reduced-motion'), addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
    stop = installScrollReveal()
    expect(a.getAttribute('data-reveal')).toBe('')
  })
})
