import { describe, expect, it } from 'vitest'
import viteConfig from '../../vite.config?raw'
import envExample from '../../.env.example?raw'
import gitignore from '../../.gitignore?raw'
import readme from '../../README.md?raw'
import indexHtml from '../../index.html?raw'

/**
 * Model keys are secrets. They may live only on the server side: in `.env.local` (ignored by Git) or in function secrets. These
 * checks fail if one is ever written into the code, the docs or the tests, or if a variable that holds one is given the `VITE_`
 * prefix, which would put it in the page every visitor downloads.
 */

const files = {
  ...(import.meta.glob('../../{src,server,supabase,tests,scripts,docs}/**/*.{ts,tsx,css,md,json,toml,sql,mjs,cjs}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>),
  'vite.config.ts': viteConfig, '.env.example': envExample, 'README.md': readme, 'index.html': indexHtml,
}
const entries = Object.entries(files)

// What the keys of the three providers look like, and the shape one of them used when this was built ("key_" followed by letters).
const KEY_SHAPES: Array<[string, RegExp]> = [
  ['Google API key', /AIza[0-9A-Za-z_-]{30,}/],
  ['Google AI Studio key', /\bAQ\.[A-Za-z0-9_-]{30,}/],
  ['Anthropic key', /sk-ant-[A-Za-z0-9_-]{20,}/],
  ['OpenAI key', /\bsk-(?:proj-)?[A-Za-z0-9_-]{30,}/],
  ['"key_" style key', /\bkey_[A-Za-z0-9]{12,}/],
  ['private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
]

describe('secrets', () => {
  it('scans a useful number of files', () => {
    expect(entries.length).toBeGreaterThan(100)
    expect(entries.some(([name]) => name.endsWith('server/oraHandler.ts'))).toBe(true)
    expect(entries.some(([name]) => name.endsWith('_shared/brain.ts'))).toBe(true)
  })

  it.each(KEY_SHAPES)('has no %s in the code, the docs or the tests', (_label, shape) => {
    const hits = entries.filter(([, text]) => shape.test(text)).map(([name]) => name)
    expect(hits).toEqual([])
  })

  it('never gives a key variable the VITE_ prefix, which would put it in the browser', () => {
    const bad = /VITE_[A-Z0-9_]*(?:API_KEY|SECRET|SERVICE_ROLE|OPENAI|GEMINI|ANTHROPIC|ORA_PROVIDER)/
    expect(entries.filter(([name, text]) => bad.test(text) && !name.endsWith('secrets.test.ts')).map(([name]) => name)).toEqual([])
  })

  it('does not change which variables Vite hands to the page', () => {
    expect(viteConfig).not.toMatch(/envPrefix|define\s*:/)
    // Only VITE_ variables reach import.meta.env, so none of the key names can be there.
    const names = Object.keys(import.meta.env)
    expect(names.filter((n) => /OPENAI|GEMINI|ANTHROPIC|API_KEY|SECRET/.test(n))).toEqual([])
  })

  it('keeps the page code from reading, or even naming, a key', () => {
    const page = entries.filter(([name]) => name.includes('/src/'))
    const naming = page.filter(([, text]) => /OPENAI_API_KEY|GEMINI_API_KEY|ANTHROPIC_API_KEY/.test(text)).map(([name]) => name)
    expect(naming).toEqual([])
  })

  it('lists the key names in .env.example with no value after them', () => {
    for (const name of ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY']) {
      expect(envExample).toMatch(new RegExp(`^# ${name}=$`, 'm'))
    }
  })

  it('keeps .env.local, and every other .env file but the example, out of Git', () => {
    expect(gitignore).toMatch(/^\.env$/m)
    expect(gitignore).toMatch(/^\.env\.\*$/m)
    expect(gitignore).toMatch(/^!\.env\.example$/m)
  })
})
