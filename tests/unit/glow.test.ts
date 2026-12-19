import { glow } from '../../src/features/landing/styles'

// Read from disk: the test runner hands back an empty string for a stylesheet imported as text (see xTurn.test.ts).
let css = ''
beforeAll(async () => {
  const fs = await import(/* @vite-ignore */ 'node:' + 'fs')
  const here = (import.meta as unknown as { dirname: string }).dirname
  css = (fs.readFileSync(`${here}/../../src/styles/index.css`, 'utf8') as string).replace(/\r\n/g, '\n')
})
const theme = (selector: string) => css.slice(css.indexOf(selector)).split('}')[0]!
const strength = (block: string, which: 'main' | 'side') => Number(new RegExp(`--glow-${which}:\\s*([\\d.]+);`).exec(block)![1])

describe('the glow behind the pictures on the home page', () => {
  it('is gone in light mode and only a hint in dark mode', () => {
    const light = theme(':root {')
    const dark = theme('.dark {')
    expect(strength(light, 'main')).toBe(0)
    expect(strength(light, 'side')).toBe(0)
    expect(strength(dark, 'main')).toBeGreaterThan(0)
    expect(strength(dark, 'main')).toBeLessThanOrEqual(0.1)
    expect(strength(dark, 'side')).toBeLessThan(strength(dark, 'main'))
  })

  it('takes its strength from the theme, not from the picture, so every card follows the same setting', () => {
    for (const [a, b] of [['50% 115%', '100% 100%'], ['100% 0%', '0% 100%']]) {
      const image = String(glow(a!, b!).backgroundImage)
      expect(image).toContain('var(--glow-main)')
      expect(image).toContain('var(--glow-side)')
      expect(image).not.toMatch(/\/ 0\.\d/) // no fixed strength of its own
    }
  })
})
