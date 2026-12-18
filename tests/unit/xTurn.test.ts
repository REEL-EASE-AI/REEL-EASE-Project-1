// Read from disk: the test runner hands back an empty string for a stylesheet imported as text.
let css = ''
beforeAll(async () => {
  const fs = await import(/* @vite-ignore */ 'node:' + 'fs')
  const here = (import.meta as unknown as { dirname: string }).dirname // this folder, as plain text (a URL object from this test's DOM is not one the file system accepts)
  css = fs.readFileSync(`${here}/../../src/styles/index.css`, 'utf8') as string
})

/**
 * The X on every close, cancel and remove button turns a quarter and takes the brand blue while the pointer is on its button.
 * The effect is one rule in the stylesheet and one class, "x-turn", on the icon: this makes sure no X is left without it.
 */
const sources = import.meta.glob('../../src/**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

describe('the X icons', () => {
  it('all carry the x-turn class', () => {
    let found = 0
    for (const [file, text] of Object.entries(sources)) {
      for (const tag of text.match(/<X[\s/][^>]*>/g) ?? []) {
        found++
        expect(tag, `${file}: ${tag}`).toMatch(/className="x-turn"/)
      }
    }
    expect(found).toBeGreaterThanOrEqual(8) // dialogs, the chat, its recording bar, help, the two sign-in dialogs, the word lists
  })

  it('turn a quarter and go brand blue on hover or keyboard focus, only on a button that is not disabled, and without the turn when motion is reduced', () => {
    expect(css).toMatch(/button:enabled:hover \.x-turn[^{]*\{[^}]*color:\s*rgb\(var\(--accent\)\)/)
    expect(css).toMatch(/button:enabled:focus-visible \.x-turn/)
    const noPreference = css.slice(css.indexOf('.x-turn')).match(/@media \(prefers-reduced-motion: no-preference\) \{[^}]*\{[^}]*rotate\(90deg\)/)
    expect(noPreference, 'the quarter turn belongs inside the no-preference block').not.toBeNull()
    expect(css.match(/\.x-turn \{[^}]*transition:[^}]*transform/)).not.toBeNull() // it animates, it does not jump
  })
})
