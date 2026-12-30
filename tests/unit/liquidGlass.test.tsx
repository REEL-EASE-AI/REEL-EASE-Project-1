import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

// Read from disk: the test runner hands back an empty string for a stylesheet imported as text (see glow.test.ts).
let styles = ''
beforeAll(async () => {
  const fs = await import(/* @vite-ignore */ 'node:' + 'fs')
  const here = (import.meta as unknown as { dirname: string }).dirname
  styles = (fs.readFileSync(`${here}/../../src/styles/index.css`, 'utf8') as string).replace(/\r\n/g, '\n')
})

const CHROME = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
const CHROME_ON_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.0.0 Mobile/15E148 Safari/604.1'
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'

/** A canvas that keeps what is drawn on it, so the map can be read back (jsdom has none). `draws: false` is a browser that cannot. */
function stubCanvas(draws = true) {
  const pic = { data: new Uint8ClampedArray(0), width: 0, height: 0 }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => draws ? {
    createImageData: (width: number, height: number) => { pic.width = width; pic.height = height; pic.data = new Uint8ClampedArray(width * height * 4); return { data: pic.data, width, height } },
    putImageData: () => {},
  } : null) as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,MAP')
  return pic
}
/** Red and green of the map at a point. */
const at = (pic: { data: Uint8ClampedArray; width: number }, x: number, y: number) => { const i = (y * pic.width + x) * 4; return [pic.data[i]!, pic.data[i + 1]!] }

/** The component decides once, when it loads, whether this browser can bend what is behind the glass. */
async function load(userAgent: string, size = { width: 366, height: 56 }) {
  vi.resetModules()
  Object.defineProperty(window.navigator, 'userAgent', { value: userAgent, configurable: true })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(size.width)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(size.height)
  return import('../../src/components/ui/LiquidGlass')
}
async function glassIn(userAgent: string, size?: { width: number; height: number }) {
  const { LiquidGlass } = await load(userAgent, size)
  const view = render(<LiquidGlass className="rounded-full"><button>Home</button></LiquidGlass>)
  return { ...view, pane: view.container.firstElementChild as HTMLElement }
}

afterEach(() => { vi.restoreAllMocks() })

describe('LiquidGlass', () => {
  it('holds what it is given, as a pane with the shape the caller chose', async () => {
    const { pane } = await glassIn(SAFARI)
    expect(screen.getByRole('button', { name: 'Home' })).toBeInTheDocument()
    expect(pane).toHaveClass('glass', 'rounded-full')
  })

  it('bends what is behind it in Chrome and Edge: the backdrop goes through a filter made for the pane’s size, with a map drawn for it', async () => {
    stubCanvas()
    const { pane, container } = await glassIn(CHROME)
    const filter = container.querySelector('filter')
    expect(filter).not.toBeNull()
    expect(filter!.getAttribute('width')).toBe('366')
    expect(filter!.getAttribute('height')).toBe('56')
    expect(filter!.querySelectorAll('feImage')).toHaveLength(1)
    expect(filter!.querySelector('feImage')!.getAttribute('href')).toBe('data:image/png;base64,MAP')
    expect(filter!.querySelector('feDisplacementMap')).not.toBeNull()
    expect(pane.style.backdropFilter).toContain(`url(#${filter!.id})`)
    expect(pane).toHaveAttribute('data-bends')
  })

  it('can be made gentler (the dark tab bar): less bend, less blur, less colour boost', async () => {
    stubCanvas()
    const { LiquidGlass } = await load(CHROME)
    const normal = render(<LiquidGlass className="a"><button>Home</button></LiquidGlass>)
    const normalPane = normal.container.firstElementChild as HTMLElement
    expect(normalPane.querySelector('feDisplacementMap')!.getAttribute('scale')).toBe('56') // water-like: the picture moves up to 28px at the rim
    expect(normalPane.style.backdropFilter).toContain('blur(1px) saturate(1.7)') // clear, not frosted
    normal.unmount()
    const soft = render(<LiquidGlass className="a" gentle><button>Home</button></LiquidGlass>)
    const softPane = soft.container.firstElementChild as HTMLElement
    expect(softPane.querySelector('feDisplacementMap')!.getAttribute('scale')).toBe('12')
    expect(softPane.style.backdropFilter).toContain('blur(2px) saturate(1.3)')
  })

  it('does not draw the filter on screen or offer it to a screen reader', async () => {
    stubCanvas()
    const { container } = await glassIn(CHROME)
    const svg = container.querySelector('svg')!
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg).toHaveAttribute('width', '0')
    expect(svg).toHaveClass('pointer-events-none')
  })

  it.each([['Safari', SAFARI], ['Chrome on an iPhone (which is Safari inside)', CHROME_ON_IPHONE], ['jsdom', 'Mozilla/5.0 (linux) AppleWebKit/537.36 (KHTML, like Gecko) jsdom/22.1.0']])(
    'is frosted only in %s: blurred by the stylesheet, with no filter of its own', async (_name, ua) => {
      stubCanvas()
      const { pane, container } = await glassIn(ua)
      expect(container.querySelector('filter')).toBeNull()
      expect(pane.style.backdropFilter).toBeFalsy()
      expect(pane).not.toHaveAttribute('data-bends')
    })

  it('is frosted too where the browser cannot draw the map, instead of showing nothing', async () => {
    stubCanvas(false)
    const { pane, container } = await glassIn(CHROME)
    expect(container.querySelector('filter')).toBeNull()
    expect(pane.style.backdropFilter).toBeFalsy()
  })

  it('waits until it has a size before it asks for the filter, so the page never goes blank behind it', async () => {
    stubCanvas()
    const { pane, container } = await glassIn(CHROME, { width: 0, height: 0 })
    expect(container.querySelector('filter')).toBeNull()
    expect(pane.style.backdropFilter).toBeFalsy()
  })

  it('is frosted while its size changes (the sidebar sliding open), and gets a lens drawn for the new size a moment after it stops', async () => {
    vi.useFakeTimers()
    try {
      stubCanvas()
      let notify: () => void = () => {}
      vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { notify = cb } observe() {} disconnect() {} })
      const { LiquidGlass } = await load(CHROME, { width: 56, height: 400 })
      const { container } = render(<LiquidGlass className="glass-side">menu</LiquidGlass>)
      const pane = container.firstElementChild as HTMLElement
      expect(container.querySelector('filter')!.getAttribute('width')).toBe('56')
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(268)
      act(() => notify())
      expect(container.querySelector('filter')).toBeNull() // frosted by the stylesheet while it moves
      expect(pane.style.backdropFilter).toBeFalsy()
      act(() => { vi.advanceTimersByTime(100) })
      expect(container.querySelector('filter')).toBeNull() // not yet: it may still be moving
      act(() => { vi.advanceTimersByTime(100) })
      expect(container.querySelector('filter')!.getAttribute('width')).toBe('268')
      expect(pane).toHaveAttribute('data-bends')
    } finally { vi.useRealTimers(); vi.unstubAllGlobals() }
  })

  it('gives each pane its own filter name', async () => {
    stubCanvas()
    const { LiquidGlass } = await load(CHROME, { width: 200, height: 50 })
    const { container } = render(<><LiquidGlass>one</LiquidGlass><LiquidGlass>two</LiquidGlass></>)
    const ids = [...container.querySelectorAll('filter')].map((f) => f.id)
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
  })
})

describe('the map the glass bends by', () => {
  it('pulls the picture in from the middle along the edge, most at the rim, and leaves the middle alone', async () => {
    const pic = stubCanvas()
    const { lensMap } = await load(CHROME)
    expect(lensMap(200, 60, 30)).toBe('data:image/png;base64,MAP')
    const [leftR, leftG] = at(pic, 0, 30)
    expect(leftR).toBeGreaterThan(240) // the left rim: the picture comes from the right (red up)
    expect(Math.abs(leftG - 128)).toBeLessThan(12) // and not from up or down (but for the little the ripple carries it along the edge)
    expect(at(pic, 199, 30)[0]).toBeLessThan(15) // the right rim: from the left (red down)
    expect(at(pic, 100, 0)[1]).toBeGreaterThan(240) // the top: from below (green up)
    expect(at(pic, 100, 59)[1]).toBeLessThan(15) // the bottom: from above (green down)
    expect(at(pic, 100, 30)).toEqual([128, 128]) // the middle: not moved
  })

  it('ripples along the rim like water: some places along the edge are bent more than others, and the picture is carried a little up and down the edge', async () => {
    const pic = stubCanvas()
    const { lensMap } = await load(CHROME)
    lensMap(60, 400, 0) // a tall pane with a straight left edge
    const rim = Array.from({ length: 360 }, (_, i) => at(pic, 0, 20 + i))
    const reds = rim.map(([r]) => r)
    expect(Math.max(...reds) - Math.min(...reds)).toBeGreaterThan(25) // it swells and eases
    expect(Math.min(...reds)).toBeGreaterThan(128 + 127 * 0.4) // and is never flat: still bent at its lowest
    const greens = rim.map(([, g]) => g)
    expect(Math.max(...greens)).toBeGreaterThan(138)
    expect(Math.min(...greens)).toBeLessThan(118)
  })

  it('weakens the bend gently from the rim inwards, and stops at the bezel', async () => {
    const pic = stubCanvas()
    const { lensMap } = await load(CHROME)
    lensMap(200, 60, 30)
    const along = [0, 4, 8, 12, 16, 20].map((x) => at(pic, x, 30)[0])
    for (let i = 1; i < along.length; i++) expect(along[i]!).toBeLessThanOrEqual(along[i - 1]!)
    expect(at(pic, 30, 30)).toEqual([128, 128]) // further in than the bezel
  })

  it('bends round the curved ends of a pill the way the edge faces: up and to the left at the top left', async () => {
    const pic = stubCanvas()
    const { lensMap } = await load(CHROME)
    lensMap(200, 60, 30)
    const [r, g] = at(pic, 9, 9) // the curve at the top left
    expect(r).toBeGreaterThan(128)
    expect(g).toBeGreaterThan(128)
  })
})

describe('the glass in the stylesheet', () => {
  it('is almost clear: a little blur and a shadow under it, with no white light reflected on it', () => {
    const rule = styles.slice(styles.indexOf('.glass {'), styles.indexOf('}', styles.indexOf('.glass {')))
    expect(rule).toContain('backdrop-filter: blur(')
    expect(rule).toContain('-webkit-backdrop-filter: blur(')
    expect(rule).toContain('background-image: none') // no sheen
    expect(rule).not.toMatch(/inset -?\d+px -?\d+px/) // no bright corners
    expect(rule).not.toMatch(/inset 0 0 \d+px/) // no glow
    expect(rule).toContain('background-color: rgb(var(--card)')
    expect(Number(/rgb\(var\(--card\) \/ ([\d.]+)\)/.exec(rule)![1])).toBeLessThanOrEqual(0.2) // see-through, not milky
  })

  it('has its own tint for the dark theme: a thin light outline, 90% see-through and soft, and no other white light on it (no sheen, no bright corners)', () => {
    expect(styles).toContain('.dark .glass {')
    const dark = styles.slice(styles.indexOf('.dark .glass {'), styles.indexOf('}', styles.indexOf('.dark .glass {')))
    expect(dark).toContain('inset 0 0 2.53px 1px rgb(255 255 255 / 0.1)') // the outline: 1px, blurred 2.53px (4px, 1.2 times less soft twice, and 1.1 times less once more) so it still blends in, white at 10% = 90% transparent
    expect(dark.match(/rgb\(255 255 255/g)).toHaveLength(1) // that is the only white
    expect(dark).not.toMatch(/inset -?\d+px -?\d+px/) // no bright corners
    expect(dark).toContain('background-image: none')
    const flat = styles.slice(styles.indexOf('.dark .glass-flat {'), styles.indexOf('}', styles.indexOf('.dark .glass-flat {')))
    expect(flat).toContain('inset 0 -1px 0 rgb(255 255 255 / 0.17)')
  })

  it('has a panel look for the dark tab bar: a firmer tint and only a little frosting, with the corners set by the bar itself', () => {
    const rule = styles.slice(styles.indexOf('.dark .glass-panel {'), styles.indexOf('}', styles.indexOf('.dark .glass-panel {')))
    expect(rule).toContain('background-color: rgb(var(--card) / 0.4)')
    expect(rule).toContain('backdrop-filter: blur(4px) saturate(1.3)')
    expect(rule).not.toContain('border-radius') // the shape is the caller's
    expect(styles.indexOf('.dark .glass-panel {')).toBeGreaterThan(styles.indexOf('.dark .glass {')) // later, so it wins over the dark glass
  })

  it('lets the page colour go in the dark theme, on every screen, so the night picture behind the phone pages and the desktop dashboard shows (the colour under it is the same dark)', () => {
    expect(styles).toMatch(/\.dark body \{ background-color: transparent; \}/)
    expect(styles).not.toMatch(/@media[^{]*\{ \.dark body/)
    expect(styles).toContain('--backdrop: 8 10 15;') // the dark page colour
  })

  it('has a version for the sidebar held to the left edge: a line down its right edge, in both themes, and no sheen or shadow cast', () => {
    const rule = styles.slice(styles.indexOf('.glass-side {'), styles.indexOf('}', styles.indexOf('.glass-side {')))
    expect(rule).toContain('inset -1px 0 0')
    expect(rule).toContain('background-image: none')
    const dark = styles.slice(styles.indexOf('.dark .glass-side {'), styles.indexOf('}', styles.indexOf('.dark .glass-side {')))
    expect(dark).toContain('inset -1px 0 0 rgb(255 255 255 / 0.17)')
    expect(dark).not.toMatch(/0 12px/)
  })

  it('has a flat version for a bar held to an edge: a line along its lower edge, no white sheen over it and no shadow cast on the page', () => {
    const rule = styles.slice(styles.indexOf('.glass-flat {'), styles.indexOf('}', styles.indexOf('.glass-flat {')))
    expect(rule).toContain('inset 0 -1px 0')
    expect(rule).toContain('background-image: none')
    const dark = styles.slice(styles.indexOf('.dark .glass-flat {'), styles.indexOf('}', styles.indexOf('.dark .glass-flat {')))
    expect(dark).toContain('background-image: none') // the sheen is what showed as a white light across the dark top bar
    expect(rule).not.toMatch(/\d+px -?\d+px \d+px -?\d+px rgb\(15 23 42/) // no drop shadow with a blur and a spread
    expect(styles).toContain('.dark .glass-flat {')
  })
})
