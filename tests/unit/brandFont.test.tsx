import { render } from '@testing-library/react'
import { beforeAll, describe, expect, it } from 'vitest'
import { PixelSlash } from '../../src/features/landing/PixelSlash'

// Read from disk: the test runner hands back an empty string for a stylesheet imported as text (see glow.test.ts).
let styles = ''
let tailwind = ''
let fontExists = false
let otfGone = false
beforeAll(async () => {
  const fs = await import(/* @vite-ignore */ 'node:' + 'fs')
  const here = (import.meta as unknown as { dirname: string }).dirname
  styles = (fs.readFileSync(`${here}/../../src/styles/index.css`, 'utf8') as string).replace(/\r\n/g, '\n')
  tailwind = (fs.readFileSync(`${here}/../../tailwind.config.js`, 'utf8') as string).replace(/\r\n/g, '\n')
  fontExists = fs.existsSync(`${here}/../../src/assets/fonts/Gerdox-Regular.ttf`) as boolean
  otfGone = !(fs.existsSync(`${here}/../../src/assets/fonts/Gerdox-Regular.otf`) as boolean)
})

describe('the brand font', () => {
  it('is loaded from the TrueType file of the Brand Font folder, kept in the project', () => {
    expect(fontExists).toBe(true)
    expect(otfGone).toBe(true) // one file, not two
    expect(styles).toMatch(/@font-face \{\s*font-family: 'Gerdox';\s*src: url\('\.\.\/assets\/fonts\/Gerdox-Regular\.ttf'\) format\('truetype'\);/)
  })

  it('is the "brand" family, with the site font behind it for the characters it does not have', () => {
    expect(tailwind).toMatch(/brand: \['Gerdox', '"Plus Jakarta Sans Variable"', 'system-ui', 'sans-serif'\]/)
  })
})

describe('the slash of the headline', () => {
  it('is drawn in six rows of pixels, and the real slash stays in the text for a screen reader', () => {
    const { container } = render(<p><PixelSlash /></p>)
    expect(container).toHaveTextContent('/')
    const svg = container.querySelector('svg')!
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg.querySelectorAll('rect')).toHaveLength(6)
  })

  it('leans to the right: the top row is further right than the bottom row', () => {
    const { container } = render(<p><PixelSlash /></p>)
    const xs = Array.from(container.querySelectorAll('rect')).map((r) => Number(r.getAttribute('x')))
    expect(xs[0]).toBeGreaterThan(xs[xs.length - 1])
    expect(xs).toEqual([...xs].sort((a, b) => b - a))
  })
})
