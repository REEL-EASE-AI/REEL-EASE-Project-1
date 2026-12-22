import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { LandingPage } from '../../src/features/landing/LandingPage'
import { TeamPage } from '../../src/features/team/TeamPage'
import { TEAM } from '../../src/features/team/teamContent'

vi.mock('../../src/features/ai-assistant/AssistantProvider', () => ({ useAssistantUi: () => ({ open: vi.fn(), close: vi.fn(), isOpen: false }) }))

const FULL = 'Taskflo AI (ORA)'

/** The home page and the team page, signed out, starting at `at`. */
async function show(at = '/team') {
  localStorage.clear()
  render(
    <MemoryRouter initialEntries={[at]}>
      <AuthProvider><DataProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/team" element={<TeamPage />} />
        </Routes>
      </DataProvider></AuthProvider>
    </MemoryRouter>,
  )
  await screen.findByRole('banner')
}

afterEach(cleanup)

describe('Our team', () => {
  it('is a page of its own under the same top bar and footer, with its own title, and the link along the top says where you are', async () => {
    await show()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Meet the team behind Taskflo.')
    expect(document.title).toBe('Our team · Taskflo')
    const nav = within(screen.getByRole('navigation', { name: 'Main' }))
    expect(nav.getByRole('link', { name: 'Our team' })).toHaveAttribute('href', '/team')
    expect(nav.getByRole('link', { name: 'Our team' })).toHaveAttribute('aria-current', 'page')
    expect(nav.getByRole('link', { name: 'Blog' })).not.toHaveAttribute('aria-current')
    expect(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Our team' })).toHaveAttribute('href', '/team')
  })

  it('opens from the link along the top of the home page', async () => {
    const user = userEvent.setup()
    await show('/')
    await user.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Our team' }))
    expect(await screen.findByRole('heading', { level: 1, name: /Meet the team/ })).toBeInTheDocument()
  })

  it('hangs five cards, each with its name, what it is and a line about it', async () => {
    await show()
    expect(TEAM).toHaveLength(5)
    expect(new Set(TEAM.map((m) => m.id)).size).toBe(5)
    const row = within(screen.getByRole('list', { name: 'The team' }))
    expect(row.getAllByRole('listitem')).toHaveLength(5)
    expect(row.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(TEAM.map((m) => m.name))
    for (const m of TEAM) {
      expect(row.getByText(m.role)).toBeInTheDocument()
      expect(row.getByText(m.about)).toBeInTheDocument()
    }
    // no small print above or below the row: the cards say it all
    for (const gone of [/our team · reelease/i, /cards, one team/i, /the team makes the notebook/i, /hover to shimmer/i]) expect(screen.queryByText(gone)).not.toBeInTheDocument()
  })

  it('has nothing on the cards that can be pressed, and a click on one changes nothing', async () => {
    const user = userEvent.setup()
    await show()
    const row = screen.getByRole('list', { name: 'The team' })
    expect(within(row).queryAllByRole('button')).toHaveLength(0)
    expect(within(row).queryAllByRole('link')).toHaveLength(0)
    expect(row.querySelectorAll('[tabindex]')).toHaveLength(0)
    // the lean under the pointer is a style on the card, not a change to what is on it
    const markup = () => row.innerHTML.replace(/ style="[^"]*"/g, '')
    const before = markup()
    for (const card of within(row).getAllByRole('listitem')) await user.click(card)
    await user.click(within(row).getByRole('heading', { name: TEAM[0]!.name }))
    expect(markup()).toBe(before)
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument() // still on the page
    expect(screen.queryByText(/flip|turn the card/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/view profile/i)).not.toBeInTheDocument() // no row that looks pressable
  })

  it('says Taskflo for the product and the assistant in full, never ORA on its own', () => {
    const words = TEAM.flatMap((m) => [m.name, m.role, m.about]).join('\n')
    expect(words).toContain(FULL)
    expect(words).not.toContain('TaskFlow')
    expect(words.replaceAll(FULL, '')).not.toMatch(/\bORA\b/)
  })

  it('keeps still for anyone who asked their system for less motion, and has no card that turns over', async () => {
    // Read from disk: the test runner hands back an empty string for a stylesheet imported as text (see glow.test.ts).
    const fs = await import(/* @vite-ignore */ 'node:' + 'fs')
    const css = fs.readFileSync(`${(import.meta as unknown as { dirname: string }).dirname}/../../src/features/team/team.css`, 'utf8') as string
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*\.team-hang[\s\S]*animation: none/)
    expect(css).not.toMatch(/team-flip|team-back|backface/)
  })
})
