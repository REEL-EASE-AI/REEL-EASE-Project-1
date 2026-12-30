import { act, cleanup, render } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLEAR_AFTER_MS, DRAW_AT, DRAW_MS, DRAW_TOTAL_MS, LineChart, drawn } from '../../src/features/productivity/LineChart'
import { sampleDays } from '../../src/features/landing/productArt'

const NOW = new Date('2026-12-24T12:00:00Z')
const days = sampleDays(NOW, 3).slice(-14)

/** A clock that is moved by hand: what runs at the next frame runs when `frame(ms)` says so. */
let queue: Array<{ id: number; f: FrameRequestCallback }> = []
let nextId = 1
const canceled: number[] = []
function frame(ms: number) { const now = queue; queue = []; act(() => { for (const q of now) q.f(ms) }) }

beforeEach(() => {
  queue = []; nextId = 1; canceled.length = 0
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => { const id = nextId++; queue.push({ id, f }); return id })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { canceled.push(id); queue = queue.filter((q) => q.id !== id) })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers() })

const chart = (draw?: boolean) => <LineChart days={days} label="Sample" now={NOW} draw={draw} />
const lines = (c: HTMLElement) => [...c.querySelectorAll<SVGPathElement>('svg path[style*="stroke"]')]
const area = (c: HTMLElement) => c.querySelector('svg path[fill^="url("]')
const pieces = (d: string) => (d.match(/C/g) ?? []).length
const end = (d: string) => d.trim().split(/[ C]+/).slice(-2).map(Number) as [number, number]
const lastDot = (c: HTMLElement, id: string) => c.querySelector<HTMLElement>(`li:last-child [data-dot="${id}"]`)!

describe('how far each line has come', () => {
  it('has them come out one after the other, each starting while the one before is still finishing, so the pen never stops between them', () => {
    expect(drawn(0)).toEqual([0, 0, 0])
    expect(drawn(DRAW_MS[0] / 2)[0]).toBeCloseTo(0.5, 5)
    expect(drawn(DRAW_MS[0] / 2).slice(1)).toEqual([0, 0]) // the others have not started
    expect(DRAW_AT[1]).toBeGreaterThan(DRAW_MS[0] / 2) // the second starts after the first is half way...
    expect(DRAW_AT[1]).toBeLessThan(DRAW_MS[0]) // ...and before it is done
    expect(DRAW_AT[2]).toBeGreaterThan(DRAW_AT[1])
    expect(DRAW_AT[2]).toBeLessThan(DRAW_AT[1] + DRAW_MS[1])
    expect(drawn(DRAW_AT[1] + DRAW_MS[1] / 2)[1]).toBeCloseTo(0.5, 5)
    const first = drawn(DRAW_MS[0])
    expect(first[0]).toBe(1)
    expect(first[1]).toBeGreaterThan(0) // the second is on its way when the first arrives
    expect(first[2]).toBe(0)
    expect(drawn(DRAW_TOTAL_MS)).toEqual([1, 1, 1])
    expect(drawn(DRAW_TOTAL_MS + 5000)).toEqual([1, 1, 1])
    expect(DRAW_MS.map((len, i) => DRAW_AT[i]! + len).every((end, i, all) => i === 0 || end > all[i - 1]!)).toBe(true) // they finish in order too
  })

  it('takes under two and a half seconds from the first line starting to the last one ending', () => {
    expect(DRAW_TOTAL_MS).toBeLessThanOrEqual(2500)
  })

  it('moves smoothly: never goes back, starts and ends gently, and goes quickest in the middle', () => {
    let last = 0
    const steps = Array.from({ length: 131 }, (_, i) => drawn((i / 130) * DRAW_MS[0])[0]!)
    for (const v of steps) { expect(v).toBeGreaterThanOrEqual(last); last = v }
    expect(steps[1]! - steps[0]!).toBeLessThan(steps[66]! - steps[65]!) // slow at the start
    expect(steps[130]! - steps[129]!).toBeLessThan(steps[66]! - steps[65]!) // and at the end
  })
})

describe('the chart that is not told to draw', () => {
  it('is whole at once, with its end dots, as on the Productivity page', () => {
    const { container } = render(chart())
    expect(lines(container)).toHaveLength(3)
    for (const l of lines(container)) expect(pieces(l.getAttribute('d')!)).toBe(days.length - 1)
    expect(area(container)).toBeTruthy()
    for (const id of ['added', 'completed', 'deleted']) expect(lastDot(container, id)).toHaveClass('opacity-100')
    expect(queue).toHaveLength(0) // nothing is animated
  })

  it('is whole at once when told to draw from the start (the still picture), in development too', () => {
    const { container } = render(<StrictMode>{chart(true)}</StrictMode>)
    for (const l of lines(container)) expect(pieces(l.getAttribute('d')!)).toBe(days.length - 1)
    expect(queue).toHaveLength(0)
  })
})

describe('the chart that draws', () => {
  it('has no lines, no fill and no end dots while it is told not to', () => {
    const { container } = render(chart(false))
    expect(lines(container)).toHaveLength(3) // the three are there, with nothing drawn yet
    for (const l of lines(container)) expect(pieces(l.getAttribute('d')!)).toBe(0)
    expect(area(container)).toBeNull()
    for (const id of ['added', 'completed', 'deleted']) expect(lastDot(container, id)).not.toHaveClass('opacity-100')
    expect(container.querySelectorAll('svg line').length).toBeGreaterThan(0) // the grid is there
  })

  it('draws Added from the left first, then Completed with its fill, then Deleted, and each end dot comes in when its line is done', () => {
    const full = render(chart()).container.querySelectorAll<SVGPathElement>('svg path[style*="stroke"]')
    const whole = [...full].map((p) => p.getAttribute('d')!)
    cleanup()
    const r = render(chart(false))
    r.rerender(chart(true))
    expect(queue).toHaveLength(1)
    frame(1000) // the first frame: time starts here
    let c = r.container
    for (const l of lines(c)) expect(pieces(l.getAttribute('d')!)).toBe(0)
    frame(1000 + DRAW_MS[0] / 2) // half way through the first line
    c = r.container
    const [a0, c0, d0] = lines(c).map((l) => l.getAttribute('d')!) as [string, string, string]
    expect(pieces(a0)).toBeGreaterThan(0)
    expect(pieces(a0)).toBeLessThan(days.length - 1 + 1)
    expect(pieces(c0)).toBe(0) // the second has not started
    expect(pieces(d0)).toBe(0)
    expect(area(c)).toBeNull()
    expect(end(a0)[0]).toBeGreaterThan(3)
    expect(end(a0)[0]).toBeLessThan(96)
    frame(1000 + DRAW_MS[0] + 1) // the first is done
    c = r.container
    expect(lines(c)[0]!.getAttribute('d')).toBe(whole[0])
    expect(lastDot(c, 'added')).toHaveClass('opacity-100')
    expect(lastDot(c, 'completed')).not.toHaveClass('opacity-100')
    frame(1000 + DRAW_AT[1] + DRAW_MS[1] / 2) // half way through the second (the third has not started)
    c = r.container
    expect(pieces(lines(c)[1]!.getAttribute('d')!)).toBeGreaterThan(0)
    expect(pieces(lines(c)[1]!.getAttribute('d')!)).toBeLessThan(days.length - 1)
    expect(pieces(lines(c)[2]!.getAttribute('d')!)).toBe(0)
    const fill = area(c)!.getAttribute('d')!
    expect(fill.startsWith(lines(c)[1]!.getAttribute('d')!)).toBe(true) // the fill is under the line as far as it has come
    expect(fill).toMatch(new RegExp(`L${end(lines(c)[1]!.getAttribute('d')!)[0].toFixed(2)} 100 L`)) // down to the floor from where the line has come to
    expect(fill.endsWith(' Z')).toBe(true)
    frame(1000 + DRAW_TOTAL_MS) // all done
    c = r.container
    expect(lines(c).map((l) => l.getAttribute('d'))).toEqual(whole)
    for (const id of ['added', 'completed', 'deleted']) expect(lastDot(c, id)).toHaveClass('opacity-100')
    expect(queue).toHaveLength(0) // and it stops asking for frames
  })

  it('cuts the curve exactly: what has been drawn is the first part of the whole curve, and its end is on the way across at the right place', () => {
    const whole = [...render(chart()).container.querySelectorAll<SVGPathElement>('svg path[style*="stroke"]')].map((p) => p.getAttribute('d')!)[0]!
    cleanup()
    const r2 = render(chart(false))
    r2.rerender(chart(true))
    frame(0)
    frame(DRAW_MS[0] * 0.5) // the clock is eased, so half the time is half the way
    const d = lines(r2.container)[0]!.getAttribute('d')!
    const whole7 = whole.split(' C').slice(0, 7).join(' C') // six whole pieces: the seventh is cut
    expect(d.startsWith(whole7)).toBe(true)
    // The first day is at 100 * 0.5 / 14 and the last at 100 * 13.5 / 14; half way between them, across the page, is the middle.
    expect(end(d)[0]).toBeCloseTo(50, 1)
  })

  it('clears the lines a moment after it is told to stop, so a chart that is fading out keeps them, and starts again from nothing', () => {
    vi.useFakeTimers()
    const r = render(chart(true))
    r.rerender(chart(false))
    expect(pieces(lines(r.container)[0]!.getAttribute('d')!)).toBe(days.length - 1) // still there
    act(() => { vi.advanceTimersByTime(CLEAR_AFTER_MS - 10) })
    expect(pieces(lines(r.container)[0]!.getAttribute('d')!)).toBe(days.length - 1)
    act(() => { vi.advanceTimersByTime(20) })
    for (const l of lines(r.container)) expect(pieces(l.getAttribute('d')!)).toBe(0)
    r.rerender(chart(true))
    frame(0)
    for (const l of lines(r.container)) expect(pieces(l.getAttribute('d')!)).toBe(0)
  })

  it('stops asking for frames, and keeps no timer, when the chart goes away', () => {
    vi.useFakeTimers()
    const r = render(chart(false))
    r.rerender(chart(true))
    frame(0)
    expect(queue).toHaveLength(1)
    r.unmount()
    expect(queue).toHaveLength(0)
    expect(canceled.length).toBeGreaterThan(0)
    expect(vi.getTimerCount()).toBe(0)
  })
})
