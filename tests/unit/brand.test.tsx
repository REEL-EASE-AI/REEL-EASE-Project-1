import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { TWIN } from '../../src/features/ai-assistant/twin'
import { TOPICS } from '../../src/features/help/content'
import { TERMS_DETAILS, TERMS_INTRO, TERMS_SECTIONS, type Block } from '../../src/features/legal/termsContent'
import { TermsPage } from '../../src/features/legal/TermsPage'
import { LandingPage } from '../../src/features/landing/LandingPage'
import { DataProvider } from '../../src/app/DataProvider'
import indexHtml from '../../index.html?raw'
import readme from '../../README.md?raw'

/** Everything the app and its functions are made of, as text. */
const CODE = {
  ...import.meta.glob('../../src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('../../supabase/functions/**/*.ts', { query: '?raw', import: 'default', eager: true }),
} as Record<string, string>

/**
 * The product is Taskflo, and its assistant is written "Taskflo AI (ORA)" wherever the text talks about it. This keeps the old name
 * ("TaskFlow", "TaskFlow AI") from creeping back into what people read.
 */
const FULL = 'Taskflo AI (ORA)'

/** "TaskFlow" with nothing after it that makes it an identifier (a storage key, TaskFlow-demo-1, a file name). */
const OLD_NAME = /TaskFlow(?![-\w])/g
const ALLOWED_OLD = [/TaskFlow AI - Terms of Service\.pdf/g] // the name of the PDF the Terms were adapted from

describe('the product is called Taskflo, and nothing the person reads says TaskFlow', () => {
  it('has no "TaskFlow" or "TaskFlow AI" left in the app, the functions, the page title or the README', () => {
    const found: string[] = []
    for (const [f, source] of [...Object.entries(CODE), ['/index.html', indexHtml as string], ['/README.md', readme as string]] as Array<[string, string]>) {
      let text = source
      for (const ok of ALLOWED_OLD) text = text.replace(ok, '')
      for (const m of text.matchAll(OLD_NAME)) found.push(`${f}: ${text.slice(Math.max(0, m.index! - 30), m.index! + 30).replace(/\s+/g, ' ')}`)
    }
    expect(found).toEqual([])
  })

  it('titles the page Taskflo', () => {
    expect(indexHtml).toContain('<title>Taskflo</title>')
  })

  it('writes the assistant in full, with ORA kept as the short form for the smallest labels', () => {
    expect(TWIN.full).toBe(FULL)
    expect(TWIN.name).toBe('ORA')
  })
})

const text = (b: Block): string => (typeof b === 'string' ? b : 'list' in b ? b.list.join(' ') : b.table.rows.flat().join(' '))
const WHOLE = [TERMS_INTRO, ...TERMS_DETAILS.flat(), ...TERMS_SECTIONS.flatMap((s) => [s.title, ...s.blocks.map(text)])].join('\n')

describe('the Terms of Service, which hold the privacy section, use the new names', () => {
  it('say Taskflo for the product, and never the old name', () => {
    expect(TERMS_DETAILS).toContainEqual(['Product', 'Taskflo'])
    expect(WHOLE).toContain('Taskflo')
    expect(WHOLE).not.toMatch(OLD_NAME)
    expect(WHOLE).not.toContain('TaskFlow')
  })

  it('name the assistant "Taskflo AI (ORA)", and never ORA on its own', () => {
    expect(WHOLE).toContain(FULL)
    expect(WHOLE.replaceAll(FULL, '')).not.toMatch(/\bORA\b/)
    expect(WHOLE).not.toMatch(/Taskflo AI(?! \(ORA\))/) // "Taskflo AI" is only ever the assistant's name, so it is never without "(ORA)"
  })

  it('show on the page as written, with the date they last changed', () => {
    render(<MemoryRouter><AuthProvider><TermsPage /></AuthProvider></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('TaskFlow')
    expect(document.body.textContent).toContain(FULL)
    expect(document.body.textContent).toContain('18 December 2026')
    cleanup()
  })
})

describe('the Help panel writes the assistant in full', () => {
  it('never says ORA on its own, except for the name of the setting "Respond when I say ORA"', () => {
    const words = TOPICS.flatMap((t) => [t.title, t.blurb, ...t.issues.flatMap((i) => [i.question, ...i.answer])]).join('\n')
    expect(words).toContain(FULL)
    expect(words.replaceAll(FULL, '').replaceAll('Respond when I say ORA', '')).not.toMatch(/\bORA\b/)
    expect(words).not.toContain('TaskFlow')
  })
})

describe('the landing page', () => {
  it('says Taskflo, introduces the assistant as Taskflo AI (ORA), and has no old name', async () => {
    localStorage.clear()
    render(
      <MemoryRouter><AuthProvider><DataProvider><LandingPage /></DataProvider></AuthProvider></MemoryRouter>,
    )
    await screen.findByRole('heading', { level: 1 })
    expect(screen.getByRole('region', { name: `Ask ${FULL}` })).toBeInTheDocument()
    const body = document.body.textContent ?? ''
    expect(body).toContain('Taskflo is a notebook for your lists, tasks and schedule')
    expect(body).toContain(`Tell ${FULL} what you need to do`)
    expect(body).not.toContain('TaskFlow')
    cleanup()
  })
})
