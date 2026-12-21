import { act, cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { MARK_DOTS } from '../../src/components/ui/AssistantMark'
import { DotLoader, LoadingScreen } from '../../src/components/ui/DotLoader'
import { BALL_DOTS, CYCLE_MS, MARK_DOT_COUNT, MARK_DOT_RADIUS, PHASES, STILL_MARK_MS, dotsAt, gathered } from '../../src/components/ui/dotSphere'
import { RING_COLOURS } from '../../src/features/ai-assistant/ringColours'

describe('the dots of the loading picture', () => {
  it('uses the dots of the assistant’s own mark: the same cells, each one a round dot of the mark’s size next to its spacing', () => {
    expect(MARK_DOT_COUNT).toBe(MARK_DOTS.length)
    expect(MARK_DOTS.length).toBe(64) // 56 in the frame and 8 in the two bars
    expect(new Set(MARK_DOTS.map(([c, r]) => `${c},${r}`)).size).toBe(64)
    expect(MARK_DOT_RADIUS / (1.1 / 11)).toBeCloseTo(0.44, 5)
  })

  it('is a ball of many small dots that never stands still: the shape and the turn keep changing', () => {
    const a = dotsAt(1000)
    const b = dotsAt(1600)
    expect(a).toHaveLength(BALL_DOTS)
    expect(a.every((d) => Math.hypot(d.x, d.y) < 1 && d.r > 0 && d.r < 0.03 && d.a > 0 && d.a <= 1 && d.w === 0)).toBe(true)
    const moved = a.filter((d, i) => Math.hypot(d.x - b[i]!.x, d.y - b[i]!.y) > 0.01).length
    expect(moved).toBeGreaterThan(BALL_DOTS * 0.9)
    // the dots nearer the viewer are bigger and brighter than the ones behind
    const sorted = [...a].sort((p, q) => p.a - q.a)
    expect(sorted.at(-1)!.r).toBeGreaterThan(sorted[0]!.r)
  })

  it('goes round and round: the ball, the dots gathering into the mark, the mark held, and the dots letting go', () => {
    expect(PHASES.ball + PHASES.gather + PHASES.hold + PHASES.release).toBe(CYCLE_MS)
    expect(gathered(0)).toBe(0)
    expect(gathered(PHASES.ball - 1)).toBe(0)
    expect(gathered(PHASES.ball + PHASES.gather / 2)).toBeGreaterThan(0.3)
    expect(gathered(PHASES.ball + PHASES.gather / 2)).toBeLessThan(0.7)
    expect(gathered(PHASES.ball + PHASES.gather + PHASES.hold / 2)).toBe(1)
    expect(gathered(CYCLE_MS - 1)).toBeLessThan(0.05)
    expect(gathered(CYCLE_MS + 100)).toBe(gathered(100))
    expect(gathered(-5)).toBeGreaterThanOrEqual(0)
  })

  it('is exactly the mark while held: its 64 dots in their cells at full strength, and every other dot gone', () => {
    const held = dotsAt(STILL_MARK_MS)
    const shown = held.filter((d) => d.a > 0.01)
    expect(shown).toHaveLength(MARK_DOTS.length)
    expect(shown.every((d) => d.a === 1 && d.w === 1 && Math.abs(d.r - MARK_DOT_RADIUS) < 1e-9)).toBe(true)
    const cell = 1.1 / 11
    const at = new Set(shown.map((d) => `${Math.round(d.x / cell - 0.5 + 5.5)},${Math.round(d.y / cell - 0.5 + 5)}`))
    expect(at).toEqual(new Set(MARK_DOTS.map(([c, r]) => `${c},${r}`)))
  })

  it('says how much of the mark each dot has become, only for the dots that become it', () => {
    const mid = dotsAt(PHASES.ball + PHASES.gather / 2)
    const becoming = mid.filter((d) => d.w > 0)
    expect(becoming).toHaveLength(MARK_DOTS.length)
    expect(becoming.every((d) => d.w > 0.3 && d.w < 0.7)).toBe(true)
    expect(dotsAt(2000).every((d) => d.w === 0)).toBe(true)
  })

  it('reuses the list it is given, and gives the same answer for the same moment', () => {
    const list = dotsAt(2000)
    const first = list[0]
    expect(dotsAt(2500, list)).toBe(list)
    expect(list[0]).toBe(first)
    expect(dotsAt(2000)).toEqual(dotsAt(2000))
  })
})

/** A canvas that writes down what it is told to do, so the colours can be checked without a screen. */
function recorder() {
  const log = { arcs: [] as string[], gradients: [] as Array<{ kind: string; stops: Array<[number, string]> }>, composite: [] as string[], rects: 0 }
  let fill: unknown = ''
  let composite = 'source-over'
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => {
      if (k === 'fillStyle') return fill
      if (k === 'globalCompositeOperation') return composite
      if (k === 'createConicGradient' || k === 'createLinearGradient') {
        return () => { const g = { kind: k, stops: [] as Array<[number, string]> }; log.gradients.push(g); return { addColorStop: (o: number, c: string) => g.stops.push([o, c]) } }
      }
      if (k === 'fillRect') return () => { log.rects++ }
      if (k === 'arc') return () => { log.arcs.push(typeof fill === 'string' ? fill : 'gradient') }
      return k in t ? t[k] : () => {}
    },
    set: (t, k: string, v) => {
      if (k === 'fillStyle') fill = v
      else if (k === 'globalCompositeOperation') { composite = String(v); log.composite.push(composite) }
      else t[k] = v
      return true
    },
  })
  return { ctx, log }
}

// Read from disk: the test runner hands back an empty string for a stylesheet imported as text (see glow.test.ts).
let css = ''
beforeAll(async () => {
  const fs = await import(/* @vite-ignore */ 'node:' + 'fs')
  const here = (import.meta as unknown as { dirname: string }).dirname
  css = (fs.readFileSync(`${here}/../../src/styles/index.css`, 'utf8') as string).replace(/\r\n/g, '\n')
})

describe('the loading screen', () => {
  beforeEach(() => { document.documentElement.classList.remove('dark') })
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); document.documentElement.classList.remove('dark'); delete (window as unknown as { matchMedia?: unknown }).matchMedia })
  const calm = () => { window.matchMedia = ((q: string) => ({ media: q, matches: q.includes('reduce'), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia }
  /** Shows it, and gives back a way to draw a frame at a moment (milliseconds after it began). */
  const shown = (dark: boolean) => {
    if (dark) document.documentElement.classList.add('dark')
    const { ctx, log } = recorder()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never)
    vi.spyOn(performance, 'now').mockReturnValue(0)
    const queue: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { queue.push(cb); return queue.length })
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    const view = render(<DotLoader />)
    const frame = (ms: number) => { log.arcs.length = 0; log.gradients.length = 0; log.composite.length = 0; log.rects = 0; act(() => { queue.shift()!(ms) }) }
    return { log, frame, cancel, view }
  }
  const gradient = RING_COLOURS.map((c, i) => [i / (RING_COLOURS.length - 1), `rgb(${c[0]} ${c[1]} ${c[2]})`])

  it('is announced as loading, and is invisible for the first moments so a quick load shows nothing', () => {
    vi.useFakeTimers()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(recorder().ctx as never)
    render(<LoadingScreen />)
    const status = screen.getByRole('status', { name: 'Loading' })
    expect(status).toHaveClass('opacity-0')
    act(() => { vi.advanceTimersByTime(200) })
    expect(status).toHaveClass('opacity-100')
    expect(status.querySelector('canvas')).toHaveAttribute('aria-hidden', 'true')
  })

  it('is the brand blue throughout in the light theme, ball and mark: no gradient, and no white', () => {
    const { log, frame } = shown(false)
    for (const ms of [1000, PHASES.ball + PHASES.gather / 2, STILL_MARK_MS, CYCLE_MS - 300]) {
      frame(ms)
      expect(log.arcs.length).toBeGreaterThan(60)
      expect(new Set(log.arcs)).toEqual(new Set(['#2c64f2']))
      expect(log.gradients).toHaveLength(0)
      expect(log.composite.every((c) => c === 'source-over')).toBe(true)
    }
  })
  it('has the brand blue the page itself calls its accent', () => {
    expect(css).toMatch(/:root\s*\{[^}]*--accent: 44 100 242;/)
    expect(`#${[44, 100, 242].map((n) => n.toString(16).padStart(2, '0')).join('')}`).toBe('#2c64f2')
  })

  it('has the live gradient of the assistant button’s outline in the dark theme while it is a ball: its colours, laid over the dots only, turning', () => {
    const { log, frame } = shown(true)
    frame(1000)
    expect(log.gradients).toHaveLength(1)
    expect(log.gradients[0]!.kind).toBe('createConicGradient')
    expect(log.gradients[0]!.stops).toEqual(gradient)
    expect(gradient[0]![1]).toBe('rgb(255 213 74)') // yellow first, then pink, purple, blue, cyan and pale cyan: the ring's own colours
    expect(gradient.at(-1)![1]).toBe(gradient[0]![1]) // it comes back to where it began, so the turning has no seam
    expect(log.composite).toContain('source-in') // laid only where there are dots
    expect(log.composite.at(-1)).toBe('source-over')
    expect(log.rects).toBe(1)
    expect(log.arcs.every((c) => c === '#fff')).toBe(true) // the dots go down in one colour first, and the gradient is what colours them
    expect(log.arcs.length).toBeGreaterThan(300)
  })
  it('turns the gradient on from one frame to the next', () => {
    const angles: number[] = []
    document.documentElement.classList.add('dark')
    const { ctx } = recorder()
    const turned = new Proxy(ctx, { get: (t, k: string) => (k === 'createConicGradient' ? (angle: number) => { angles.push(angle); return { addColorStop() {} } } : (t as unknown as Record<string, unknown>)[k]) })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(turned as never)
    vi.spyOn(performance, 'now').mockReturnValue(0)
    const queue: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { queue.push(cb); return queue.length })
    render(<DotLoader />)
    act(() => { queue.shift()!(1000); queue.shift()!(1800) })
    expect(angles).toHaveLength(2)
    expect(angles[1]! - angles[0]!).toBeCloseTo((800 / 3200) * Math.PI * 2, 5) // once round in 3.2 seconds, like the ring round the button
  })

  it('is white in the dark theme when it has become the mark: the 64 dots of the mark, with no gradient over them', () => {
    const { log, frame } = shown(true)
    frame(STILL_MARK_MS)
    expect(log.arcs).toHaveLength(MARK_DOTS.length)
    expect(new Set(log.arcs)).toEqual(new Set(['#fff']))
    expect(log.gradients).toHaveLength(0)
  })
  it('turns the dots white as they gather: still gradient where they have not yet become the mark, white where they have', () => {
    const { log, frame } = shown(true)
    frame(PHASES.ball + PHASES.gather * 0.4)
    expect(log.gradients).toHaveLength(1) // some of the ball is still the ball
    expect(log.arcs.length).toBeGreaterThan(MARK_DOTS.length) // those, and the dots that are becoming the mark
    expect(log.composite.indexOf('source-in')).toBeGreaterThanOrEqual(0)
    // the white dots of the mark are drawn after the gradient has been laid, so the gradient never covers them
    expect(log.arcs.slice(-MARK_DOTS.length).every((c) => c === '#fff')).toBe(true)
    expect(log.rects).toBe(1)
  })
  it('goes back to the gradient ball when the mark lets go', () => {
    const { log, frame } = shown(true)
    frame(CYCLE_MS + 500)
    expect(log.gradients).toHaveLength(1)
    expect(log.arcs.length).toBeGreaterThan(300)
  })
  it('has the colours of the ring in the page’s own styles', () => {
    expect(css).toContain('conic-gradient(#ffd54a, #ff5d8f, #b14bf4, #5b4df0, #22d3ee, #a5f3fc, #ffd54a)')
    expect(RING_COLOURS.map((c) => `#${c.map((n) => n.toString(16).padStart(2, '0')).join('')}`)).toEqual(['#ffd54a', '#ff5d8f', '#b14bf4', '#5b4df0', '#22d3ee', '#a5f3fc', '#ffd54a'])
  })

  it('changes colour when the theme changes while it shows', () => {
    const { log, frame } = shown(false)
    frame(1000)
    expect(log.gradients).toHaveLength(0)
    document.documentElement.classList.add('dark')
    for (let i = 0; i < 61; i++) frame(1100 + i * 16) // it looks at the theme again every so often
    frame(1100 + 62 * 16)
    expect(log.gradients.length + log.arcs.filter((c) => c === '#fff').length).toBeGreaterThan(0)
  })

  it('draws the mark once, and no more, when motion is switched down: white in dark, blue in light', () => {
    for (const dark of [true, false]) {
      cleanup(); vi.restoreAllMocks(); document.documentElement.classList.toggle('dark', dark)
      const { ctx, log } = recorder()
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never)
      calm()
      const raf = vi.spyOn(window, 'requestAnimationFrame')
      render(<DotLoader label="Opening your notebook" />)
      expect(screen.getByRole('status', { name: 'Opening your notebook' })).toBeInTheDocument()
      expect(log.arcs).toHaveLength(MARK_DOTS.length)
      expect(new Set(log.arcs)).toEqual(new Set([dark ? '#fff' : '#2c64f2']))
      expect(raf).not.toHaveBeenCalled()
    }
  })

  it('keeps drawing frames while it shows, and stops when it goes', () => {
    const { log, frame, cancel, view } = shown(false)
    frame(100)
    frame(200)
    expect(log.arcs.length).toBeGreaterThan(300)
    view.unmount()
    expect(cancel).toHaveBeenCalled()
  })

  it('does not fall over when the browser has no canvas to give', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    render(<LoadingScreen />)
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
  })
})

describe('where it shows', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks() })
  it('is what a page that needs the person’s account shows while it finds out who they are', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    vi.doMock('../../src/app/AuthProvider', () => ({ useAuth: () => ({ user: null, loading: true, holding: false }) }))
    vi.resetModules()
    const { ProtectedRoute, PublicOnlyRoute } = await import('../../src/app/ProtectedRoute')
    for (const Guard of [ProtectedRoute, PublicOnlyRoute]) {
      const { unmount } = render(<MemoryRouter><Routes><Route element={<Guard />}><Route path="/" element={<p>private</p>} /></Route></Routes></MemoryRouter>)
      expect(screen.getByRole('status', { name: 'Loading' }).closest('div.min-h-app')).not.toBeNull()
      expect(screen.queryByText('private')).not.toBeInTheDocument()
      unmount()
    }
    vi.doUnmock('../../src/app/AuthProvider')
  })
})
