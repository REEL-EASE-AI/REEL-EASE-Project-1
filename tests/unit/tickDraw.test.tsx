import { beforeAll, describe, expect, it } from 'vitest'

// Read from disk: the test runner hands back an empty string for a stylesheet imported as text (see glow.test.ts).
let styles = ''
beforeAll(async () => {
  const fs = await import(/* @vite-ignore */ 'node:' + 'fs')
  const here = (import.meta as unknown as { dirname: string }).dirname
  styles = (fs.readFileSync(`${here}/../../src/styles/index.css`, 'utf8') as string).replace(/\r\n/g, '\n')
})

describe('the drawing of the plain ticks', () => {
  it('goes one column of pixels at a time from the left, in the 13 steps of a pixel icon', () => {
    expect(styles).toContain('@keyframes tick-draw { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }')
    expect(styles).toMatch(/\.tick-draw \{ animation: tick-draw [\d.]+s steps\(13, end\) both; \}/)
  })

  it('is declared only for people who have not asked for less motion, and waits on the landing page for the block it is in to scroll into view', () => {
    const at = styles.indexOf('.tick-draw { animation')
    const open = styles.lastIndexOf('@media', at)
    expect(styles.slice(open, at)).toContain('(prefers-reduced-motion: no-preference)')
    expect(styles).toContain(`[data-reveal='out'] .tick-draw { animation: none; clip-path: inset(0 100% 0 0); }`)
  })
})
