import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { GuidePage } from '../../src/features/guide/GuidePage'
import { GUIDE } from '../../src/features/guide/guideContent'
import { LandingPage } from '../../src/features/landing/LandingPage'
import { PrivacyPage } from '../../src/features/legal/PrivacyPage'
import { PRIVACY } from '../../src/features/legal/privacyContent'
import { SecurityPage } from '../../src/features/legal/SecurityPage'
import { SECURITY } from '../../src/features/legal/securityContent'
import { TermsPage } from '../../src/features/legal/TermsPage'
import type { Block } from '../../src/features/legal/termsContent'

vi.mock('../../src/features/ai-assistant/AssistantProvider', () => ({ useAssistantUi: () => ({ open: vi.fn(), close: vi.fn(), isOpen: false }) }))

const FULL = 'Taskflo AI (ORA)'
const DOCS = [
  { name: 'Privacy Policy', path: '/privacy', doc: PRIVACY },
  { name: 'Security Policy', path: '/security', doc: SECURITY },
  { name: 'User guide', path: '/guide', doc: GUIDE },
]

/** The words of a block, whatever it is. */
const words = (b: Block): string => (typeof b === 'string' ? b : 'list' in b ? b.list.join(' ') : [...b.table.head, ...b.table.rows.flat()].join(' '))
const whole = (d: typeof PRIVACY) => [d.title, d.intro, ...d.sections.flatMap((s) => [s.title, ...s.blocks.map(words)])].join('\n')

/** The public pages, signed out, starting at `at`. */
async function show(at: string) {
  localStorage.clear()
  render(
    <MemoryRouter initialEntries={[at]}>
      <AuthProvider><DataProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/security" element={<SecurityPage />} />
          <Route path="/guide" element={<GuidePage />} />
        </Routes>
      </DataProvider></AuthProvider>
    </MemoryRouter>,
  )
  await screen.findByRole('banner')
}

beforeEach(() => { vi.stubEnv('VITE_SUPPORT_EMAIL', '') })
afterEach(() => { cleanup(); vi.unstubAllEnvs() })

describe.each(DOCS)('the $name', ({ name, path, doc }) => {
  it('is a public page with its own title and date, every section under a heading, and the same top bar and footer as the home page', async () => {
    await show(path)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(name)
    expect(document.title).toBe(`${name} · Taskflo`)
    expect(screen.getByText(`Last updated ${doc.updated}`)).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2, name: /^\d+\. / }).map((h) => h.textContent)).toEqual(doc.sections.map((s) => s.title))
    expect(within(screen.getByRole('banner')).getByRole('link', { name: 'Taskflo home' })).toHaveAttribute('href', '/')
    expect(within(screen.getByRole('contentinfo')).getByRole('link', { name })).toHaveAttribute('href', path)
  })

  it('numbers its sections 1, 2, 3 and so on, with none missing or out of order', () => {
    expect(doc.sections.map((s) => s.title.match(/^(\d+)\. /)?.[1])).toEqual(doc.sections.map((_, i) => String(i + 1)))
  })

  it('writes the product as Taskflo and the assistant in full, never as ORA on its own', () => {
    const text = whole(doc)
    expect(text).not.toContain('TaskFlow')
    expect(text).not.toMatch(/Taskflo AI(?! \(ORA\))/)
    // the name of the setting that switches its voice on is the one place the short name is the label
    expect(text.replaceAll(FULL, '').replaceAll('Respond when I say ORA', '')).not.toMatch(/\bORA\b/)
  })

  it('ends with the team’s address when one is set, and says nothing about one when it is not', async () => {
    await show(path)
    expect(screen.queryByText(/Questions about this page/)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /@/ })).not.toBeInTheDocument()
    cleanup()
    vi.stubEnv('VITE_SUPPORT_EMAIL', 'team@example.org')
    await show(path)
    const link = screen.getByRole('link', { name: 'team@example.org' })
    expect(link.getAttribute('href')).toMatch(/^https:\/\/mail\.google\.com\/mail\/\?view=cm&fs=1&to=team%40example\.org&su=/)
    expect(decodeURIComponent(link.getAttribute('href')!.split('&su=')[1]!)).toBe(doc.subject)
    expect(link).toHaveAttribute('target', '_blank')
  })
})

describe('reaching them from the footer', () => {
  it('has a link to each one in the footer of the home page, and each opens its page', async () => {
    const user = userEvent.setup()
    for (const { name, path } of DOCS) {
      await show('/')
      const foot = within(screen.getByRole('contentinfo'))
      expect(foot.getByRole('link', { name })).toHaveAttribute('href', path)
      await user.click(foot.getByRole('link', { name }))
      expect(await screen.findByRole('heading', { level: 1, name })).toBeInTheDocument()
      cleanup()
    }
  })

  it('keeps the Terms of Service beside the two policies, and the guide with the product', async () => {
    await show('/')
    const links = (title: string) => within(screen.getByRole('navigation', { name: title })).getAllByRole('link').map((a) => a.textContent)
    expect(links('Company')).toEqual(['About us', 'Our team', 'Blog', 'Terms of Service', 'Privacy Policy', 'Security Policy'])
    expect(links('Product')).toContain('User guide')
  })
})

describe('what the documents say', () => {
  it('has the Privacy Policy list what is sent to the AI provider, what stays in the browser, how long things are kept and how to delete everything', () => {
    const text = whole(PRIVACY)
    for (const part of [
      /your first name \(never your email address\)/, /a summary of your open tasks, schedule and reminders/, /Taskflo never receives or keeps the audio/,
      /What stays in your browser/, /How long we keep it/, /Delete your account in Settings/, /Nigeria Data Protection Act 2023/, /Supabase/, /Cloudflare/, /Resend/,
    ]) expect(text).toMatch(part)
  })

  it('has the Security Policy say how records are kept apart, how to report a weakness and what is not offered', () => {
    const text = whole(SECURITY)
    for (const part of [/row-level security/, /Reporting a weakness/, /authenticator app or a security key/, /We cannot offer rewards/, /undo/]) expect(text).toMatch(part)
  })

  it('has the guide name the pages and settings it points to as the app does', () => {
    const text = whole(GUIDE)
    for (const part of [
      /My Tasks/, /My Schedule/, /Productivity/, /Add event/, /Time block/, /Email notifications/, /Push notifications/, /Task reminders/, /Voice & listening/,
      /Personalize Voice/, /Voice & responses/, /History/, /Privacy & security/, /Respond when I say ORA/, /within 30 seconds/,
    ]) expect(text).toMatch(part)
  })
})
