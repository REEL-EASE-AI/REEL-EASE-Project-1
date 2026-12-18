import { cleanup, render, screen } from '@testing-library/react'
import indexHtml from '../../index.html?raw'
import { Logo } from '../../src/components/ui/Logo'

afterEach(cleanup)

/** The bytes of a file in the project, read from disk (the browser-style imports only give an address). */
async function bytesOf(path: string): Promise<Uint8Array> {
  const fs = await import(/* @vite-ignore */ 'node:' + 'fs')
  return new Uint8Array(fs.readFileSync(new URL(path, import.meta.url)))
}
const u32 = (b: Uint8Array, at: number) => ((b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!) >>> 0

/** What a PNG says about itself in its first bytes: that it is one, how big it is, and whether it can be see-through (RGBA is colour type 6). */
function png(b: Uint8Array) {
  expect(Array.from(b.slice(0, 8)), 'not a PNG').toEqual([137, 80, 78, 71, 13, 10, 26, 10])
  return { width: u32(b, 16), height: u32(b, 20), colourType: b[25] }
}

let light: Uint8Array, dark: Uint8Array, mark: Uint8Array, ico: Uint8Array
let icons: Record<string, Uint8Array> = {}
beforeAll(async () => {
  light = await bytesOf('../../src/assets/logo/taskflo-light.png')
  dark = await bytesOf('../../src/assets/logo/taskflo-dark.png')
  mark = await bytesOf('../../src/assets/logo/mark.png')
  ico = await bytesOf('../../public/favicon.ico')
  icons = { 'favicon-32': await bytesOf('../../public/favicon-32.png'), 'icon-192': await bytesOf('../../public/icon-192.png'), 'apple-touch-icon': await bytesOf('../../public/apple-touch-icon.png') }
})

describe('the logo files are the supplied artwork, cut to the logo and scaled', () => {
  it('are transparent PNGs, so they sit on a light page and on a dark one', () => {
    for (const file of [light, dark, mark]) expect(png(file).colourType).toBe(6)
  })

  it('have both lockups the same size, so changing the theme moves nothing', () => {
    expect(png(light)).toMatchObject({ width: 627, height: 192 })
    expect(png(dark)).toMatchObject({ width: 627, height: 192 })
    expect(Array.from(light)).not.toEqual(Array.from(dark)) // black letters for light, white for dark
  })

  it('are cut to the logo, not left on the 3264 x 3264 canvas they were exported on', () => {
    expect(png(mark)).toMatchObject({ width: 240, height: 256 })
    for (const file of [light, dark, mark]) expect(png(file).width).toBeLessThan(700)
  })
})

describe('the Logo', () => {
  it('shows the mark and the name, one picture for light and one for dark, named once for screen readers', () => {
    render(<Logo />)
    const logo = screen.getByRole('img', { name: 'Taskflo' })
    expect(logo.querySelectorAll('img')).toHaveLength(2)
    for (const img of logo.querySelectorAll('img')) {
      expect(img).toHaveAttribute('alt', '')
      expect(img).toHaveAttribute('aria-hidden', 'true')
    }
    const [forLight, forDark] = Array.from(logo.querySelectorAll('img'))
    expect(forLight!.getAttribute('src')).not.toBe(forDark!.getAttribute('src'))
    expect(forLight!.className).toContain('dark:hidden') // black letters, until the page is dark
    expect(forDark!.className).toContain('dark:block')
  })

  it('has the shape of the files: 627 over 192 for the name, 240 over 256 for the mark', () => {
    const { container } = render(<Logo size={20} />)
    const img = container.querySelector('img')!
    expect(Number(img.getAttribute('width')) / Number(img.getAttribute('height'))).toBeCloseTo(627 / 192, 1)
    cleanup()
    const m = render(<Logo mark size={20} />).container.querySelector('img')!
    expect(Number(m.getAttribute('width')) / Number(m.getAttribute('height'))).toBeCloseTo(240 / 256, 1)
  })

  it('is just the mark when asked, with no name of its own (the link around it has one)', () => {
    const { container } = render(<Logo mark size={20} />)
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    const img = container.querySelector('img')!
    expect(img).toHaveAttribute('aria-hidden', 'true')
    expect(img).toHaveAttribute('height', '24')
    expect(container.querySelectorAll('img')).toHaveLength(1)
  })

  it('does not draw the old check mark in a rounded square', () => {
    const { container } = render(<Logo />)
    expect(container.querySelector('svg')).toBeNull()
  })
})

describe('the tab icon', () => {
  const links = [...indexHtml.matchAll(/<link ([^>]*)>/g)].map((m) => m[1]!)
  const publicFiles = Object.keys(import.meta.glob('../../public/*', { query: '?url', eager: true })).map((p) => p.replace('../../public', ''))

  it('is the mark, in the sizes browsers ask for: 16, 32 and 48 in the .ico, a 32 and a 192 PNG, and a 180 touch icon for phones', () => {
    const b = ico
    expect(Array.from(b.slice(0, 6))).toEqual([0, 0, 1, 0, 3, 0]) // an icon file holding three pictures
    expect([b[6], b[22], b[38]]).toEqual([16, 32, 48])
    expect(png(icons['favicon-32']!)).toMatchObject({ width: 32, height: 32, colourType: 6 })
    expect(png(icons['icon-192']!)).toMatchObject({ width: 192, height: 192, colourType: 6 })
    expect(png(icons['apple-touch-icon']!)).toMatchObject({ width: 180, height: 180 })
  })

  it('is linked from the page, and no link points at the old icon', () => {
    expect(links.some((l) => /rel="icon"/.test(l) && /href="\/favicon\.ico"/.test(l))).toBe(true)
    expect(links.some((l) => /rel="icon"/.test(l) && /sizes="32x32"/.test(l) && /href="\/favicon-32\.png"/.test(l))).toBe(true)
    expect(links.some((l) => /rel="icon"/.test(l) && /sizes="192x192"/.test(l) && /href="\/icon-192\.png"/.test(l))).toBe(true)
    expect(links.some((l) => /rel="apple-touch-icon"/.test(l) && /href="\/apple-touch-icon\.png"/.test(l))).toBe(true)
    expect(indexHtml).not.toContain('favicon.svg')
  })

  it('points at files that are really there', () => {
    for (const l of links) {
      const href = l.match(/href="([^"]+)"/)?.[1]
      if (href?.startsWith('/')) expect(publicFiles, `${href} is linked but is not in public/`).toContain(href)
    }
    expect(publicFiles).not.toContain('/favicon.svg')
  })
})
