import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DotWave, FPS, INK, SPACING, dotLook, gridFor } from '../../src/components/ui/DotWave'

/** A drawing surface that only counts what is drawn on it. */
function stubCanvas() {
  const calls = { arcs: 0, clears: 0, fills: [] as string[], transform: [] as number[] }
  const ctx = {
    clearRect: () => { calls.clears++ },
    beginPath: () => undefined,
    arc: () => { calls.arcs++ },
    fill: () => undefined,
    setTransform: (...n: number[]) => { calls.transform = n },
    set fillStyle(v: string) { calls.fills.push(v) },
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
  return calls
}
function reduced(on: boolean) {
  window.matchMedia = ((q: string) => ({ matches: on && /reduce/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia
}

describe('the live dots behind the public pages', () => {
  const originalMatchMedia = window.matchMedia
  beforeEach(() => { vi.useFakeTimers(); reduced(false) })
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); window.matchMedia = originalMatchMedia; document.documentElement.classList.remove('dark') })

  it('has its dots 1.4 times further apart than the home page’s old still ones (26 pixels), and covers a screen with one row and one column more than fits', () => {
    expect(SPACING).toBeCloseTo(26 * 1.4, 9)
    expect(gridFor(1300, 780)).toEqual({ cols: Math.ceil(1300 / SPACING) + 1, rows: Math.ceil(780 / SPACING) + 1 })
    expect(gridFor(1300, 780)).toEqual({ cols: 37, rows: 23 })
    expect(gridFor(390, 844)).toEqual({ cols: 12, rows: 25 })
  })

  it('moves the dots in a wave: a dot is not in the same place a moment later, and the same moment always gives the same picture', () => {
    const a = dotLook(10, 6, 1, false)
    const b = dotLook(10, 6, 1.6, false)
    expect(b.dy).not.toBeCloseTo(a.dy, 1)
    expect(dotLook(10, 6, 1, false)).toEqual(a)
    for (let s = 0; s < 20; s += 0.37) {
      const d = dotLook(3, 9, s, true)
      expect(Math.abs(d.dy)).toBeLessThanOrEqual(6.5) // a ripple, not a jump
      expect(Math.abs(d.dx)).toBeLessThanOrEqual(1.2 + 1e-9)
    }
  })

  it('has a wave that travels: the crest reaches the dot beside it a little later', () => {
    const crestAt = (col: number) => { let best = -1, at = 0; for (let s = 0; s < 6; s += 0.01) { const r = dotLook(col, 6, s, false).radius; if (r > best) { best = r; at = s } } return at }
    expect(crestAt(11)).toBeGreaterThan(crestAt(10)) // moving to the right
    expect(crestAt(11) - crestAt(10)).toBeLessThan(0.6) // a step, not a jump
  })

  it('draws the dots in the page’s own ink, very faint and fine: light on a dark page, dark on a light one, 3% to 11% opaque (60% more see-through than the 7% to 27% they were), at most 1.45 pixels across the middle, never blue', () => {
    for (const dark of [false, true]) {
      const ink = dark ? [236, 239, 246] : [16, 20, 36]
      expect(INK[dark ? 'dark' : 'light']).toEqual(ink)
      let top = 0
      let bottom = 1
      for (let s = 0; s < 12; s += 0.13) for (const [c, r] of [[0, 0], [12, 5], [30, 20], [49, 29]] as const) {
        const d = dotLook(c, r, s, dark)
        expect(d.rgb).toEqual(ink)
        expect(d.alpha).toBeLessThanOrEqual(0.4 * 0.27 + 1e-9)
        expect(d.alpha).toBeGreaterThanOrEqual(0.4 * 0.07 - 1e-9)
        expect(d.radius).toBeGreaterThanOrEqual(0.9 - 1e-9)
        expect(d.radius).toBeLessThanOrEqual(1.45 + 1e-9)
        top = Math.max(top, d.alpha)
        bottom = Math.min(bottom, d.alpha)
      }
      expect(top).toBeGreaterThan(0.4 * 0.26) // the crest brightens them, so the wave still shows
      expect(bottom).toBeLessThan(0.4 * 0.08)
    }
  })

  it('is a canvas behind the page, decoration only: fixed, behind the words, hidden from screen readers, taking no touches', () => {
    stubCanvas()
    const { container } = render(<DotWave />)
    const canvas = container.querySelector('canvas[data-dotwave]') as HTMLCanvasElement
    expect(canvas).toBeTruthy()
    expect(canvas).toHaveAttribute('aria-hidden', 'true')
    expect(canvas).toHaveClass('fixed', 'inset-0', '-z-10', 'pointer-events-none')
  })

  it('draws the dots, and keeps drawing them while the page is open, about 30 times a second', () => {
    const calls = stubCanvas()
    let clock = 100_000 // the time the frames are told, moving on 16ms at a time like a screen at 60 frames a second
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => window.setTimeout(() => { clock += 16; cb(clock) }, 16) as unknown as number)
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => window.clearTimeout(id))
    render(<DotWave />)
    const first = calls.clears
    expect(first).toBeGreaterThanOrEqual(1)
    expect(calls.arcs).toBeGreaterThan(100) // a grid of dots
    vi.advanceTimersByTime(1000)
    const drawn = calls.clears - first
    expect(drawn).toBeGreaterThan(FPS * 0.5) // it moves
    expect(drawn).toBeLessThanOrEqual(FPS + 2) // and not faster than that
    expect(calls.fills.every((f) => /^rgba\(\d+, \d+, \d+, [\d.]+\)$/.test(f))).toBe(true)
  })

  it('is behind the whole window on every page, with nothing fading it out', () => {
    stubCanvas()
    const { container } = render(<DotWave />)
    const c = container.querySelector('canvas[data-dotwave]') as HTMLCanvasElement
    expect(c).toHaveClass('fixed', 'inset-0', '-z-10', 'pointer-events-none')
    expect(c.getAttribute('style') ?? '').not.toMatch(/mask/)
    expect(c).not.toHaveAttribute('data-tone') // one look, not a blue one and a plain one
  })

  it('draws the dots in light ink when the page is dark and dark ink when it is light', () => {
    const light = stubCanvas()
    render(<DotWave />)
    const lightReds = light.fills.map((f) => Number(/rgba\((\d+)/.exec(f)![1]))
    cleanup()
    document.documentElement.classList.add('dark')
    const dark = stubCanvas()
    render(<DotWave />)
    const darkReds = dark.fills.map((f) => Number(/rgba\((\d+)/.exec(f)![1]))
    expect(Math.max(...lightReds)).toBeLessThan(100)
    expect(Math.min(...darkReds)).toBeGreaterThan(200)
  })

  it('draws once and stays still for a person who asked for less motion, and stops when it is taken away', () => {
    const calls = stubCanvas()
    reduced(true)
    const raf = vi.spyOn(window, 'requestAnimationFrame')
    const { unmount } = render(<DotWave />)
    const after = calls.clears
    expect(after).toBe(1)
    vi.advanceTimersByTime(3000)
    expect(calls.clears).toBe(after)
    expect(raf).not.toHaveBeenCalled()
    unmount()
  })

  it('cancels its frame when it is taken away', () => {
    stubCanvas()
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 77)
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined)
    const { unmount } = render(<DotWave />)
    unmount()
    expect(cancel).toHaveBeenCalledWith(77)
  })

  it('does nothing, and does not fail, where there is no drawing surface', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    expect(() => render(<DotWave />)).not.toThrow()
  })
})
