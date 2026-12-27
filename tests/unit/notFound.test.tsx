import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/app/App'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { AppShell } from '../../src/components/layout/AppShell'
import { AssistantMark, MARK_COLS, MARK_EYE_DOTS, MARK_FRAME_DOTS, MARK_PITCH, MARK_ROWS } from '../../src/components/ui/AssistantMark'
import { FOUR, FOUR_DOT_COUNT, NotFoundArt, SMALL_FOUR } from '../../src/components/ui/NotFoundArt'
import { NOTICE_PX } from '../../src/lib/lookAtPointer'
import { NotFoundInApp, NotFoundPage, PageUnavailable } from '../../src/features/notfound/NotFoundPage'
import { backend, ServiceError } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'

vi.mock('../../src/features/ai-assistant/AssistantProvider', async (original) => ({ ...(await original<object>()), useAssistantUi: () => ({ open: vi.fn(), close: vi.fn(), isOpen: false }) }))

// Read from disk: the test runner hands back an empty string for a stylesheet imported as text (see glow.test.ts).
let css = ''
beforeAll(async () => {
  const fs = await import(/* @vite-ignore */ 'node:' + 'fs')
  const here = (import.meta as unknown as { dirname: string }).dirname
  css = (fs.readFileSync(`${here}/../../src/styles/index.css`, 'utf8') as string).replace(/\r\n/g, '\n')
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

/** How many round dots a path has: each one is drawn as a move and two half-turns. */
const dotsIn = (d: string | null) => (d?.match(/M/g) ?? []).length

describe('the 404 picture', () => {
  it('reads 404 to a screen reader, and is three figures: a 4, the assistant’s mark as the 0, and a 4', () => {
    render(<NotFoundArt />)
    const art = screen.getByRole('img', { name: '404' })
    expect(Array.from(art.querySelectorAll('[data-glyph]')).map((p) => p.getAttribute('data-glyph'))).toEqual(['4', '0', '4'])
    expect(Array.from(art.querySelectorAll('[data-face]')).map((p) => p.getAttribute('data-face'))).toEqual(['idle', 'happy', 'watching']) // the face inside the 0, the same three as the mark's
  })
  it('draws the 4 in the same round dots as the mark: two dots thick, a stem, a bar and a slanting stroke', () => {
    expect(FOUR).toHaveLength(10) // as tall as the mark
    expect(new Set(FOUR.map((r) => r.length)).size).toBe(1)
    expect(FOUR_DOT_COUNT).toBe(47)
    expect(FOUR[6]).toBe('##########') // the bar
    expect(FOUR[9]).toBe('......##..') // the stem goes on below it
    expect(FOUR[0]!.indexOf('#')).toBeGreaterThan(FOUR[5]!.indexOf('#')) // and the stroke slants down to the left
    render(<NotFoundArt />)
    const art = screen.getByRole('img', { name: '404' })
    const dots = (sel: string) => dotsIn(art.querySelector(sel)!.getAttribute('d'))
    expect(Array.from(art.querySelectorAll('[data-glyph="4"]')).map((p) => dotsIn(p.getAttribute('d')))).toEqual([47, 47])
    expect(dots('[data-glyph="0"]')).toBe(MARK_FRAME_DOTS.length)
    expect(dots('[data-face="idle"]')).toBe(MARK_EYE_DOTS.length)
    expect(MARK_FRAME_DOTS.length + MARK_EYE_DOTS.length).toBe(64) // the whole of the mark
  })
  it('makes the 4s smaller than the 0, 0.6 of its size, and puts them level with the middle of it, the same space above and below', () => {
    expect(SMALL_FOUR).toBe(0.6)
    render(<NotFoundArt />)
    const art = screen.getByRole('img', { name: '404' })
    const [, , width, height] = art.getAttribute('viewBox')!.split(' ').map(Number) as [number, number, number, number]
    const place = (el: Element) => {
      const m = /translate\(([\d.]+) ([\d.]+)\) scale\(([\d.]+)\)/.exec(el.getAttribute('transform') ?? '')!
      return { x: Number(m[1]), y: Number(m[2]), scale: Number(m[3]) }
    }
    const [first, last] = Array.from(art.querySelectorAll('[data-glyph="4"]')).map(place) as [ReturnType<typeof place>, ReturnType<typeof place>]
    const four = { w: FOUR[0]!.length * MARK_PITCH * SMALL_FOUR, h: FOUR.length * MARK_PITCH * SMALL_FOUR }
    expect(first.scale).toBe(SMALL_FOUR)
    expect(last.scale).toBe(SMALL_FOUR)
    expect(four.h).toBeLessThan(MARK_ROWS * MARK_PITCH) // smaller than the 0
    expect(first.y).toBeCloseTo(height - (first.y + four.h), 6) // centred up and down against the 0
    expect(last.y).toBe(first.y)
    const zeroX = Number(/translate\(([\d.]+) 0\)/.exec(art.querySelector('[data-glyph="0"]')!.parentElement!.getAttribute('transform')!)![1])
    expect(zeroX - (first.x + four.w)).toBeCloseTo(last.x - (zeroX + MARK_COLS * MARK_PITCH), 6) // and the same gap on both sides of the 0
    expect(first.x).toBe(0)
    expect(last.x + four.w).toBeCloseTo(width, 6) // with nothing spare at the ends, so the whole picture sits in the middle of its box
  })
  it('is white in the dark theme and the brand blue in the light theme, all in one colour', () => {
    render(<NotFoundArt />)
    const art = screen.getByRole('img', { name: '404' })
    expect(art).toHaveClass('text-accent', 'dark:text-white')
    expect(art).toHaveAttribute('fill', 'currentColor')
    expect(art.querySelectorAll('[fill]:not(svg)')).toHaveLength(0)
  })
  it('blinks the eyes of the 0, and keeps them open when the person has asked for less motion', () => {
    render(<NotFoundArt />)
    expect(screen.getByRole('img', { name: '404' }).querySelector('[data-face="idle"]')).toHaveClass('mark-eyes')
    expect(css).toMatch(/@keyframes eyes-blink \{[^}]*scaleY\(1\)[^}]*\}[^}]*scaleY\(0\.08\)/)
    expect(css).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{\s*\.mark-eyes \{[^}]*animation: eyes-blink/)
    expect(css.replace(/@media \(prefers-reduced-motion: no-preference\) \{\s*\.mark-eyes[^}]*\}\s*\}/, '')).not.toMatch(/\.mark-eyes[^{]*\{[^}]*animation/) // and only there
  })
})

describe('the eyes of the 0 following the pointer, as the assistant’s button does', () => {
  // jsdom lays nothing out: give the frame of the 0 a box, whose middle is (200, 300) in the window.
  const where = () => {
    render(<NotFoundArt />)
    const art = screen.getByRole('img', { name: '404' })
    vi.spyOn(art.querySelector('[data-glyph="0"]')!, 'getBoundingClientRect').mockReturnValue({ left: 100, top: 220, width: 200, height: 160, right: 300, bottom: 380, x: 100, y: 220, toJSON() {} })
    return {
      idle: art.querySelector('[data-face="idle"]') as SVGElement,
      watching: art.querySelector('[data-face="watching"]') as SVGElement,
    }
  }
  const mouse = (x: number, y: number) => {
    const e = new MouseEvent('pointermove', { clientX: x, clientY: y, bubbles: true })
    Object.defineProperty(e, 'pointerType', { value: 'mouse' })
    window.dispatchEvent(e)
  }

  it('shows the blinking bars until a mouse comes, and swaps them for round eyes that look at it when one is within four inches of the 0', async () => {
    const { idle, watching } = where()
    expect(idle).toHaveStyle({ opacity: '1' })
    expect(watching).toHaveStyle({ opacity: '0' })
    mouse(200 + 100, 300) // 100 px to the right of the middle
    await waitFor(() => expect(watching).toHaveStyle({ opacity: '1' }))
    expect(idle).toHaveStyle({ opacity: '0' })
    expect(watching.style.transform).toBe('translate(60px, 0px)') // turned all the way to the right, as far as the mark's eyes go
    expect(watching.querySelectorAll('circle')).toHaveLength(2)
    mouse(200 - 30, 300) // 30 px to the left: half way to a full turn
    await waitFor(() => expect(watching.style.transform).toBe('translate(-30px, 0px)'))
  })
  it('notices the mouse from four inches beyond the edge of the 0, no further', async () => {
    expect(NOTICE_PX).toBe(384) // 4 CSS inches
    const { idle, watching } = where()
    mouse(200 + 100 + NOTICE_PX, 300) // exactly at the limit, to the right: the 0 is 200 wide
    await waitFor(() => expect(watching).toHaveStyle({ opacity: '1' }))
    mouse(200 + 100 + NOTICE_PX + 1, 300) // one pixel further
    await waitFor(() => expect(idle).toHaveStyle({ opacity: '1' }))
    expect(watching).toHaveStyle({ opacity: '0' })
  })
  it('is not petted: a mouse over the 0 does not make it happy or make it wiggle, as it does on the assistant’s button', () => {
    where()
    const art = screen.getByRole('img', { name: '404' })
    expect(art.querySelector('[data-glyph="pet"]')).toBeNull() // no area that takes the mouse
    expect(art.querySelector('.nuzzle')).toBeNull()
    expect(art.querySelector('[data-face="happy"]')).toHaveStyle({ opacity: '0' })
    const zero = art.querySelector('[data-glyph="0"]')!
    const e = new MouseEvent('pointerover', { bubbles: true, relatedTarget: null })
    Object.defineProperty(e, 'pointerType', { value: 'mouse' })
    act(() => { zero.dispatchEvent(e) })
    expect(art.querySelector('[data-face="happy"]')).toHaveStyle({ opacity: '0' })
    expect(art.querySelector('.nuzzle')).toBeNull()
  })
  it('draws the round eyes exactly as the assistant’s own mark does while it watches', () => {
    const { watching } = where()
    const mark = render(<AssistantMark mood="watching" look={{ x: 1, y: 0 }} />)
    const theirs = mark.container.querySelector('[data-face="watching"]') as SVGElement
    expect(theirs.querySelectorAll('circle')).toHaveLength(2)
    expect(Array.from(watching.querySelectorAll('circle')).map((c) => c.outerHTML.replace(/ style="[^"]*"/, ''))).toEqual(Array.from(theirs.querySelectorAll('circle')).map((c) => c.outerHTML.replace(/ style="[^"]*"/, '')))
    expect(mark.container.querySelector('[data-face="idle"]')!.getAttribute('d')).toBe(watching.parentElement!.querySelector('[data-face="idle"]')!.getAttribute('d'))
  })
})

describe('an address that is not a page', () => {
  it('shows the 404 under the public header, with one way back, and says so in a heading for a screen reader', () => {
    render(<MemoryRouter><AuthProvider><NotFoundPage /></AuthProvider></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'Page not found' })).toHaveClass('sr-only')
    expect(screen.getByRole('img', { name: '404' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('banner')).toBeInTheDocument()
  })
  it('is what the real app routes show for an address nobody made, in place of sending the person to the home page', async () => {
    window.history.pushState({}, '', '/no-such-page')
    render(<App />)
    expect(await screen.findByRole('img', { name: '404' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/no-such-page') // the address is left as it was
    window.history.pushState({}, '', '/')
  })
  it('is shown inside the app for an address under /app that is not a page, with the way back to the dashboard', () => {
    render(<MemoryRouter><NotFoundInApp /></MemoryRouter>)
    expect(screen.getByRole('img', { name: '404' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to dashboard' })).toHaveAttribute('href', '/app')
  })
  it('covers the whole screen, the top bar and the sidebar included (above them at 35, below the assistant button at 40), with the picture in the middle', () => {
    const { container } = render(<MemoryRouter><NotFoundInApp /></MemoryRouter>)
    expect(container.firstElementChild).toHaveClass('fixed', 'inset-0', 'z-[35]', 'bg-page', 'grid', 'content-center', 'justify-items-center')
    const loose = render(<PageUnavailable reason='x' onRetry={() => {}} />)
    expect(loose.container.firstElementChild).toHaveClass('fixed', 'inset-0', 'z-[35]', 'bg-page', 'grid', 'content-center', 'justify-items-center')
  })
})

describe('a page whose data could not be loaded', () => {
  it('shows the 404 picture and a Try again button, and reads the reason to a screen reader without drawing it', async () => {
    const retry = vi.fn()
    render(<PageUnavailable reason="Network problem. Check your connection and try again" onRetry={retry} />)
    expect(screen.getByRole('img', { name: '404' })).toBeInTheDocument()
    const reason = screen.getByRole('alert')
    expect(reason).toHaveTextContent('Network problem. Check your connection and try again')
    expect(reason).toHaveClass('sr-only')
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('is what the app shows in place of the red notice when the connection is down, and tries to load again when asked', async () => {
    localStorage.clear()
    window.matchMedia = ((q: string) => ({ media: q, matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
    const me = await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    const real = backend.data.bind(backend)
    const load = vi.fn().mockRejectedValue(new ServiceError('Network problem. Check your connection and try again'))
    vi.spyOn(backend, 'data').mockImplementation((id: string) => Object.assign(Object.create(real(id)), { load }))
    render(
      <MemoryRouter initialEntries={['/app/tasks']}>
        <AuthProvider><DataProvider><Routes><Route path="/app" element={<AppShell />}><Route path="tasks" element={<p>the tasks</p>} /></Route></Routes></DataProvider></AuthProvider>
      </MemoryRouter>,
    )
    const art = await screen.findByRole('img', { name: '404' })
    expect(art).toBeInTheDocument()
    expect(screen.queryByText('the tasks')).not.toBeInTheDocument()
    expect(within(screen.getByRole('alert')).getByText(/Network problem/)).toBeInTheDocument()
    const calls = load.mock.calls.length
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(load.mock.calls.length).toBeGreaterThan(calls))
    expect(me.email).toBe(DEMO_EMAIL)
  })
})
