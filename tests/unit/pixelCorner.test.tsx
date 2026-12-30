import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COLS, GLOW_QUERY, GLOW_RADIUS, PixelCorner, ROWS, TAIL, TAIL_HIGH, TAIL_LOW, TAIL_THIN, cornerCells, glitterAt, glowCentre, pictureCells, seeded, tailCells } from '../../src/features/landing/PixelCorner'

const original = window.matchMedia
function stubScreen(desktop: boolean) {
  const asked: string[] = []
  window.matchMedia = ((query: string) => { asked.push(query); return { matches: desktop && query === GLOW_QUERY, media: query, addEventListener: () => undefined, removeEventListener: () => undefined } }) as unknown as typeof window.matchMedia
  return asked
}
afterEach(() => { cleanup(); window.matchMedia = original; vi.unstubAllGlobals() })

describe('the pixel pictures in the corners of the home page', () => {
  it('gives the same picture every time for the same seed, and another for another seed', () => {
    expect(cornerCells(7)).toEqual(cornerCells(7))
    expect(cornerCells(7)).not.toEqual(cornerCells(8))
    const a = seeded(1)
    const b = seeded(1)
    expect([a(), a(), a()]).toEqual([b(), b(), b()])
    for (let i = 0; i < 200; i++) { const v = a(); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1) }
  })

  it('keeps every square inside the grid, once each, with a tone from the five', () => {
    const cells = cornerCells(7)
    const seen = new Set<string>()
    for (const { c, r, tone } of cells) {
      expect(c).toBeGreaterThanOrEqual(0); expect(c).toBeLessThan(COLS)
      expect(r).toBeGreaterThanOrEqual(0); expect(r).toBeLessThan(ROWS)
      expect([0, 1, 2, 3, 4]).toContain(tone)
      seen.add(`${c}-${r}`)
    }
    expect(seen.size).toBe(cells.length)
  })

  it('is thickest in the corner and thins out toward the middle of the screen, with the lightest tones nearest the corner', () => {
    for (const seed of [7, 23]) {
      const cells = cornerCells(seed)
      const share = (from: number, to: number) => {
        const area = Array.from({ length: COLS * ROWS }, (_, i) => ({ c: i % COLS, r: Math.floor(i / COLS) })).filter(({ c, r }) => { const t = c / COLS + r / ROWS; return t >= from && t < to })
        const filled = cells.filter(({ c, r }) => { const t = c / COLS + r / ROWS; return t >= from && t < to }).length
        return filled / area.length
      }
      expect(share(0, 0.3)).toBeGreaterThan(0.85) // nearly full in the corner
      expect(share(0.3, 0.7)).toBeGreaterThan(share(0.9, 1.3)) // then thinner
      expect(share(0.9, 1.3)).toBeLessThan(0.45) // and ragged at the far edge
      const mean = (from: number, to: number) => { const t = cells.filter(({ c, r }) => { const d = c / COLS + r / ROWS; return d >= from && d < to }); return t.reduce((n, x) => n + x.tone, 0) / t.length }
      expect(mean(0, 0.3)).toBeLessThan(mean(0.7, 1.3)) // light near the corner, deeper at the edge
    }
  })

  it('draws squares on both sides, the right one turned round from the left, from the grid, hidden from a screen reader', () => {
    const { container: l } = render(<PixelCorner side="left" />)
    const left = l.querySelector('svg')!
    expect(left).toHaveAttribute('aria-hidden', 'true')
    expect(left).toHaveAttribute('viewBox', `0 0 ${COLS} ${ROWS}`)
    expect(left.querySelectorAll('rect').length).toBe(pictureCells(true).length)
    expect(left.querySelector('circle')).toBeNull()
    const { container: r } = render(<PixelCorner side="right" />)
    const right = r.querySelector('svg')!
    expect(right).toHaveAttribute('aria-hidden', 'true')
    expect(right.querySelectorAll('rect').length).toBe(pictureCells(false).length)
    expect(right.querySelector('circle')).toBeNull()
    // On a desktop (from 1024px) both pictures are 1.1 times smaller than on a tablet (46vw, at most 560px): 41.8vw, at most 509px. Under that they are as they were.
    for (const svg of [left, right]) {
      expect(svg).toHaveClass('w-[50vw]', 'sm:w-[min(46vw,560px)]', 'lg:w-[min(41.8vw,509px)]')
      expect(41.8 * 1.1).toBeCloseTo(46, 0)
      expect(509 * 1.1).toBeCloseTo(560, 0)
    }
    // A square against the left edge in the bottom row is in the corner; on the right the picture is turned round, so it starts at the right edge.
    expect(left.querySelector('rect[x="0"][y="' + (ROWS - 1) + '"]')).toBeTruthy()
    expect(right.querySelector(`rect[x="${COLS - 1}"][y="${ROWS - 1}"]`)).toBeTruthy()
    // The foot runs on past the far edge of the picture's own box (to the left of it on the right side, to the right of it on the left side), clipped at the middle of the screen.
    expect([...left.querySelectorAll('rect')].some((x) => Number(x.getAttribute('x')) >= COLS)).toBe(true)
    expect([...right.querySelectorAll('rect')].some((x) => Number(x.getAttribute('x')) < 0)).toBe(true)
  })

  it('carries the foot of each corner on along the bottom toward the middle, 2 to 5 squares high, on the same grid, never on a square the corner already has', () => {
    const corner = cornerCells(7)
    const taken = new Set(corner.map(({ c, r }) => `${c}-${r}`))
    const tail = tailCells(311, taken)
    expect(tailCells(311, taken)).toEqual(tail) // the same every visit
    expect(tailCells(523, taken)).not.toEqual(tail)
    const seen = new Set<string>()
    for (const { c, r, tone } of tail) {
      expect(c).toBeGreaterThanOrEqual(COLS - 4); expect(c).toBeLessThan(COLS + TAIL)
      expect(r).toBeGreaterThanOrEqual(0); expect(r).toBeLessThan(TAIL_HIGH)
      expect([0, 1, 2, 3, 4]).toContain(tone)
      expect(taken.has(`${c}-${r}`)).toBe(false)
      seen.add(`${c}-${r}`)
    }
    expect(seen.size).toBe(tail.length)
    const all = pictureCells(true)
    expect(new Set(all.map(({ c, r }) => `${c}-${r}`)).size).toBe(all.length) // corner and foot together: each square once
    // Every column of the foot has its bottom row, and a column is at least TAIL_LOW high where nothing is left out: the bottom runs on without a break to the far end.
    for (let c = COLS; c < COLS + TAIL; c++) expect(all.some((x) => x.c === c && x.r === 0)).toBe(true)
    const high = (c: number) => Math.max(...all.filter((x) => x.c === c).map((x) => x.r)) + 1
    for (let c = COLS + 2; c < COLS + TAIL; c++) { expect(high(c)).toBeGreaterThanOrEqual(TAIL_LOW - 1); expect(high(c)).toBeLessThanOrEqual(TAIL_HIGH) }
    // The lightest tones are at the bottom, the deeper at the ragged top.
    const mean = (rows: number[]) => { const t = tail.filter((x) => rows.includes(x.r)); return t.reduce((n, x) => n + x.tone, 0) / t.length }
    expect(mean([0])).toBeLessThan(mean([2, 3, 4]))
  })

  it('has 1.32 times (1.1, and then 1.2 more) fewer squares in the foot than it would have at the full heights, taken off the top, with the bottom row kept', () => {
    expect(TAIL_THIN).toBeCloseTo(1.1 * 1.2, 9)
    for (const [seed, corner] of [[311, 7], [523, 23]] as const) {
      const taken = new Set(cornerCells(corner).map(({ c, r }) => `${c}-${r}`))
      const full = tailCells(seed, taken, 1)
      const thin = tailCells(seed, taken)
      expect(full.length / thin.length).toBeGreaterThan(TAIL_THIN - 0.06)
      expect(full.length / thin.length).toBeLessThan(TAIL_THIN + 0.06)
      const key = ({ c, r }: { c: number; r: number }) => `${c}-${r}`
      const fullKeys = new Set(full.map(key))
      for (const cell of thin) expect(fullKeys.has(key(cell))).toBe(true) // the same picture, with squares taken off the top
      for (let c = COLS; c < COLS + TAIL; c++) expect(thin.some((x) => x.c === c && x.r === 0)).toBe(true)
    }
  })

  it('keeps each half to its own side: a clipping box over the half of the screen next to its edge, so nothing passes the middle line', () => {
    for (const side of ['left', 'right'] as const) {
      const { container } = render(<PixelCorner side={side} />)
      const half = container.querySelector(`[data-half="${side}"]`)!
      expect(half).toHaveAttribute('aria-hidden', 'true')
      expect(half).toHaveClass('pointer-events-none', 'absolute', 'inset-y-0', 'w-1/2', 'overflow-hidden', side === 'left' ? 'left-0' : 'right-0')
      const svg = half.querySelector('svg')!
      expect(svg).toHaveClass('overflow-visible', 'absolute', 'bottom-0', '-z-10')
      cleanup()
    }
  })

  it('uses the app blue (#598bfc) among its tones, with a light and a dark theme form for the pale ones', () => {
    const { container } = render(<PixelCorner side="left" />)
    const classes = [...container.querySelectorAll('rect')].map((x) => x.getAttribute('class') ?? '').join(' ')
    expect(classes).toContain('fill-[#598bfc]')
    expect(classes).toMatch(/dark:fill-white/)
  })
})

describe('the glitter that follows the pointer over the corner pictures', () => {
  beforeEach(() => { vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => { f(0); return 1 }); vi.stubGlobal('cancelAnimationFrame', () => undefined) })

  const move = (host: Element, type: string, x: number, y: number, pointerType = 'mouse') => {
    const e = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true })
    Object.defineProperty(e, 'pointerType', { value: pointerType })
    host.dispatchEvent(e)
  }
  // The picture is 520 by 360 on the screen, at (100, 200): a square is 20 by 20 pixels.
  const BOX = { left: 100, top: 200, width: 520, height: 360 }
  const setup = () => {
    const { container } = render(<section><PixelCorner side="left" /></section>)
    const svg = container.querySelector('svg')!
    svg.getBoundingClientRect = () => ({ ...BOX, right: 620, bottom: 560, x: 100, y: 200, toJSON: () => ({}) })
    return { host: container.querySelector('section')!, svg, glow: svg.querySelector('g[data-glow]') as SVGGElement }
  }
  const cells = pictureCells(true)
  const centre = (c: number, r: number) => ({ x: c + 0.5, y: ROWS - 1 - r + 0.5 }) // the left picture: a square's middle, in squares
  const at = (p: { x: number; y: number }) => [BOX.left + (p.x / COLS) * BOX.width, BOX.top + (p.y / ROWS) * BOX.height] as const
  const lit = (glow: SVGGElement) => [...glow.children].map((r, i) => [i, Number((r as SVGElement).style.fillOpacity)] as const).filter(([, o]) => o > 0)

  it('works out where the pointer is in squares', () => {
    expect(glowCentre(BOX, 100, 200)).toEqual({ x: 0, y: 0 })
    expect(glowCentre(BOX, 620, 560)).toEqual({ x: COLS, y: ROWS })
    expect(glowCentre(BOX, 360, 380)).toEqual({ x: COLS / 2, y: ROWS / 2 })
  })

  it('lights a square in ONE flat colour of the brand gradient by how far it is from the pointer, and not at all out of reach', () => {
    const at0 = { x: 10, y: 10 }
    expect(glitterAt(10 + GLOW_RADIUS, 10, at0)).toBeNull() // just out of reach
    expect(glitterAt(10, 10 + GLOW_RADIUS + 3, at0)).toBeNull()
    const centre0 = glitterAt(10, 10, at0)!
    expect(centre0.colour).toBe('rgb(255, 213, 74)') // yellow, the ring's first colour, under the pointer
    expect(centre0.opacity).toBe(1)
    const colours = [0, 1, 2, 3, 4, 5].map((d) => glitterAt(10 + d, 10, at0)!.colour)
    expect(new Set(colours).size).toBe(colours.length) // each step out is another colour of the gradient
    expect(colours[0]).not.toBe(colours[5])
    const strengths = [0, 1, 2, 3, 4, 5].map((d) => glitterAt(10 + d, 10, at0)!.opacity)
    for (let i = 1; i < strengths.length; i++) expect(strengths[i]!).toBeLessThan(strengths[i - 1]!) // dimmer toward the edge
    expect(strengths[5]!).toBeGreaterThan(0)
    for (const { colour } of colours.map((c) => ({ colour: c }))) expect(colour).toMatch(/^rgb\(\d+, \d+, \d+\)$/) // a plain colour, not a gradient
    // A square's own nudge makes neighbours at the same distance differ.
    expect(glitterAt(13, 10, at0, 0.08)!.colour).not.toBe(glitterAt(13, 10, at0, -0.08)!.colour)
  })

  it('is only for a desktop: a wide window with a mouse that can hover, and nothing is drawn for it on a phone or a tablet', () => {
    const asked = stubScreen(false)
    const { container } = render(<PixelCorner side="left" />)
    expect(asked).toContain(GLOW_QUERY)
    expect(GLOW_QUERY).toBe('(min-width: 1024px) and (hover: hover) and (pointer: fine)')
    expect(container.querySelector('[data-glow]')).toBeNull()
    expect(container.querySelectorAll('rect').length).toBe(cells.length)
  })

  it('is a second copy of the squares on the same places, each with a twinkle of its own, unlit until the pointer comes, and no gradient or blur anywhere', () => {
    stubScreen(true)
    const { container } = render(<PixelCorner side="left" />)
    const glow = container.querySelector('g[data-glow]') as SVGGElement
    expect(glow).toBeTruthy()
    expect(glow).toHaveAttribute('data-on', '0')
    const base = [...container.querySelectorAll('svg > rect')].map((r) => [r.getAttribute('x'), r.getAttribute('y')].join(','))
    const over = [...glow.querySelectorAll('rect')]
    expect(over.map((r) => [r.getAttribute('x'), r.getAttribute('y')].join(','))).toEqual(base) // in the squares only, never in the gaps
    for (const r of over) { expect(r).toHaveClass('pixel-glitter'); expect((r as SVGElement).style.fillOpacity).toBe('0') }
    const lengths = new Set(over.map((r) => (r as SVGElement).style.animationDuration))
    const starts = new Set(over.map((r) => (r as SVGElement).style.animationDelay))
    expect(lengths.size).toBeGreaterThan(20) // every square on its own clock
    expect(starts.size).toBeGreaterThan(20)
    for (const d of lengths) { expect(parseFloat(d)).toBeGreaterThanOrEqual(0.8); expect(parseFloat(d)).toBeLessThanOrEqual(2.1) }
    for (const d of starts) expect(parseFloat(d)).toBeLessThanOrEqual(0) // already under way when it starts, so they do not all begin together
    expect(container.querySelector('radialGradient, linearGradient, filter, feGaussianBlur')).toBeNull()
  })

  it('lights the squares round the pointer, each in its own colour, and puts the others out; the gaps are not lit', () => {
    stubScreen(true)
    const { host, glow } = setup()
    const target = cells[Math.floor(cells.length / 2)]!
    const here = centre(target.c, target.r)
    move(host, 'pointermove', ...at(here))
    expect(glow).toHaveAttribute('data-on', '1')
    const inReach = cells.map((cell, i) => [i, Math.hypot(centre(cell.c, cell.r).x - here.x, centre(cell.c, cell.r).y - here.y)] as const).filter(([, d]) => d < GLOW_RADIUS).map(([i]) => i)
    expect(lit(glow).map(([i]) => i)).toEqual(inReach) // exactly the squares in reach
    expect(inReach.length).toBeGreaterThan(5)
    const index = cells.indexOf(target)
    const own = glow.children[index] as SVGElement
    expect(own.style.fillOpacity).toBe('1.00') // the one under the pointer is at full strength
    expect(own.style.fill).toMatch(/^rgb\(/)
    const colours = new Set(inReach.map((i) => (glow.children[i] as SVGElement).style.fill))
    expect(colours.size).toBeGreaterThan(5) // not one blob of one colour
    expect(glow.querySelectorAll('rect').length).toBe(cells.length) // only the squares there are
  })

  it('follows the mouse: the squares it left go out and the ones it comes to light, and all go out when it leaves', () => {
    stubScreen(true)
    const { host, glow } = setup()
    const first = cells[5]!
    const far = cells.find((c) => Math.hypot(centre(c.c, c.r).x - centre(first.c, first.r).x, centre(c.c, c.r).y - centre(first.c, first.r).y) > GLOW_RADIUS * 2.5)!
    move(host, 'pointermove', ...at(centre(first.c, first.r)))
    const before = lit(glow).map(([i]) => i)
    expect(before).toContain(5)
    move(host, 'pointermove', ...at(centre(far.c, far.r)))
    const after = lit(glow).map(([i]) => i)
    expect(after).toContain(cells.indexOf(far))
    expect(after).not.toContain(5) // the first is out of reach now
    expect(before.filter((i) => after.includes(i))).toEqual([]) // none of the first lot is still lit
    move(host, 'pointerleave', 0, 0)
    expect(lit(glow)).toEqual([])
    expect(glow).toHaveAttribute('data-on', '0')
  })

  it('stays dark when the pointer is over the first screen but away from the picture', () => {
    stubScreen(true)
    const { host, glow } = setup()
    move(host, 'pointermove', 700, 100) // beyond the right and above the picture
    expect(lit(glow)).toEqual([])
    expect(glow).toHaveAttribute('data-on', '0')
  })

  it('ignores a finger or a pen', () => {
    stubScreen(true)
    const { host, glow } = setup()
    const t = cells[5]!
    move(host, 'pointermove', ...at(centre(t.c, t.r)), 'touch')
    move(host, 'pointermove', ...at(centre(t.c, t.r)), 'pen')
    expect(lit(glow)).toEqual([])
  })

  it('stops listening when the picture goes', () => {
    stubScreen(true)
    const { host, glow } = setup()
    cleanup()
    const t = cells[5]!
    move(host, 'pointermove', ...at(centre(t.c, t.r)))
    expect(lit(glow)).toEqual([])
  })

  it('twinkles only while a square is lit, and not for a person who asked for less motion', async () => {
    const fs = await import(/* @vite-ignore */ 'node:' + 'fs')
    const here = (import.meta as unknown as { dirname: string }).dirname
    const css = fs.readFileSync(`${here}/../../src/styles/index.css`, 'utf8') as string
    expect(css).toMatch(/@keyframes pixel-glitter/)
    expect(css).toMatch(/\.pixel-glitter \{[^}]*animation-play-state: paused/) // at rest it does not run, so nothing is repainted
    expect(css).toMatch(/\[data-glow\]\[data-on='1'\] \.pixel-glitter \{ animation-play-state: running/)
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{ \.pixel-glitter \{ animation: none/)
    expect(css).toMatch(/\.pixel-glitter \{[^}]*transition: fill-opacity/)
  })
})
