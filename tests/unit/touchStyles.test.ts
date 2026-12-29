import { beforeAll, describe, expect, it } from 'vitest'

// Read from disk: the test runner hands back an empty string for a stylesheet imported as text (see glow.test.ts).
let css = ''
beforeAll(async () => {
  const fs = await import(/* @vite-ignore */ 'node:' + 'fs')
  const here = (import.meta as unknown as { dirname: string }).dirname
  css = (fs.readFileSync(`${here}/../../src/styles/index.css`, 'utf8') as string).replace(/\r\n/g, '\n')
})

/** The block of rules that follows `start` up to its closing brace. */
const block = (start: string) => {
  const from = css.indexOf(start)
  expect(from, start).toBeGreaterThan(-1)
  let depth = 0
  for (let i = css.indexOf('{', from); i < css.length; i++) {
    if (css[i] === '{') depth++
    else if (css[i] === '}' && --depth === 0) return css.slice(from, i + 1)
  }
  throw new Error('unclosed block')
}

describe('the scroll bar, on a phone and on a desktop alike', () => {
  /** The rules that make the bar hide, show and turn blue: on every screen, in no media query (they end at the next blank line). */
  const rules = () => {
    const from = css.indexOf('/* On every screen, phone or desktop')
    expect(from).toBeGreaterThan(-1)
    return css.slice(from, css.indexOf('\n\n', from))
  }

  it('is hidden until the page is scrolled, shows while it is (or while the handle is held), and fades afterwards', () => {
    expect(rules()).toMatch(/\.rail \{ opacity: 0; transition: opacity 300ms ease; \}/)
    expect(rules()).toMatch(/\.rail\.rail-active, \.rail\.rail-held \{ opacity: 1;/)
  })

  it('cannot be grabbed while it is not showing', () => {
    expect(rules()).toMatch(/\.rail:not\(\.rail-active\):not\(\.rail-held\) \.rail-handle \{ pointer-events: none; \}/)
  })

  it('has a handle filled with the brand blue, whether idle, hovered or held', () => {
    for (const sel of ['.rail .rail-handle::after', '.rail .rail-handle:hover::after', '.rail.rail-held .rail-handle::after']) expect(rules()).toContain(sel)
    expect(rules()).toMatch(/background: rgb\(var\(--accent\)\);/)
  })

  it('is not held back by a screen-size or pointer media query: a desktop with a mouse gets the same hide, show and blue handle', () => {
    expect(css).not.toContain('@media (max-width: 1023.98px), (hover: none)')
    const at = css.indexOf('.rail { opacity: 0;')
    expect(at).toBeGreaterThan(-1)
    // Nothing is open around it: every brace before it is closed again.
    const before = css.slice(0, at)
    expect((before.match(/\{/g) ?? []).length).toBe((before.match(/\}/g) ?? []).length)
  })
})

describe('the arrow on the Get Started button', () => {
  it('moves right on hover only where there is a pointer that can hover, and not for people who asked for less motion', () => {
    const rules = block('@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)')
    expect(rules).toMatch(/\.cta-arrow-link:hover \.cta-arrow, \.cta-arrow-link:focus-visible \.cta-arrow \{ transform: translateX\(5px\); \}/)
    expect(css).toMatch(/\.cta-arrow \{ transition: transform 220ms/)
  })

  it('has no hover rule for it outside that media query (a touch must not leave it moved)', () => {
    const outside = css.replace(block('@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)'), '')
    expect(outside).not.toMatch(/cta-arrow-link:hover/)
  })
})
