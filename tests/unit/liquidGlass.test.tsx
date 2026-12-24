import { render, screen } from '@testing-library/react'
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

/** The component decides once, when it loads, whether this browser can bend what is behind the glass. */
async function glassIn(userAgent: string, size = { width: 366, height: 56 }) {
  vi.resetModules()
  Object.defineProperty(window.navigator, 'userAgent', { value: userAgent, configurable: true })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(size.width)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(size.height)
  const { LiquidGlass } = await import('../../src/components/ui/LiquidGlass')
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

  it('bends what is behind it in Chrome and Edge: the backdrop goes through a filter made for the pane’s size', async () => {
    const { pane, container } = await glassIn(CHROME)
    const filter = container.querySelector('filter')
    expect(filter).not.toBeNull()
    expect(filter!.getAttribute('width')).toBe('366')
    expect(filter!.getAttribute('height')).toBe('56')
    expect(filter!.querySelector('feDisplacementMap')).not.toBeNull()
    expect(filter!.querySelectorAll('feImage')).toHaveLength(2)
    expect(pane.style.backdropFilter).toContain(`url(#${filter!.id})`)
    expect(pane).toHaveAttribute('data-bends')
  })

  it('does not draw the filter on screen or offer it to a screen reader', async () => {
    const { container } = await glassIn(CHROME)
    const svg = container.querySelector('svg')!
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg).toHaveAttribute('width', '0')
    expect(svg).toHaveClass('pointer-events-none')
  })

  it.each([['Safari', SAFARI], ['Chrome on an iPhone (which is Safari inside)', CHROME_ON_IPHONE], ['jsdom', 'Mozilla/5.0 (linux) AppleWebKit/537.36 (KHTML, like Gecko) jsdom/22.1.0']])(
    'is frosted only in %s: blurred and tinted by the stylesheet, with no filter of its own', async (_name, ua) => {
      const { pane, container } = await glassIn(ua)
      expect(container.querySelector('filter')).toBeNull()
      expect(pane.style.backdropFilter).toBeFalsy()
      expect(pane).not.toHaveAttribute('data-bends')
    })

  it('waits until it has a size before it asks for the filter, so the page never goes blank behind it', async () => {
    const { pane, container } = await glassIn(CHROME, { width: 0, height: 0 })
    expect(container.querySelector('filter')).toBeNull()
    expect(pane.style.backdropFilter).toBeFalsy()
  })

  it('gives each pane its own filter name', async () => {
    vi.resetModules()
    Object.defineProperty(window.navigator, 'userAgent', { value: CHROME, configurable: true })
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(50)
    const { LiquidGlass } = await import('../../src/components/ui/LiquidGlass')
    const { container } = render(<><LiquidGlass>one</LiquidGlass><LiquidGlass>two</LiquidGlass></>)
    const ids = [...container.querySelectorAll('filter')].map((f) => f.id)
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
  })
})

describe('the glass in the stylesheet', () => {
  it('is frosted without any filter from the component: blur, tint, a bright rim and a shadow under it', () => {
    const rule = styles.slice(styles.indexOf('.glass {'), styles.indexOf('}', styles.indexOf('.glass {')))
    expect(rule).toContain('backdrop-filter: blur(')
    expect(rule).toContain('-webkit-backdrop-filter: blur(')
    expect(rule).toMatch(/inset 0 1px 0/)
    expect(rule).toContain('background-color: rgb(var(--card)')
  })

  it('has its own tint and shine for the dark theme', () => {
    expect(styles).toContain('.dark .glass {')
  })
})
