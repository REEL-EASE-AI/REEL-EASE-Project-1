import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { AppHeader } from '../../src/components/layout/TopBar'
import { TOPICS } from '../../src/features/help/content'
import { ORA_SECTIONS } from '../../src/features/ora/OraSettingsPage'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'

const assistant = vi.hoisted(() => ({ open: vi.fn(), close: vi.fn(), isOpen: false }))
vi.mock('../../src/features/ai-assistant/AssistantProvider', () => ({ useAssistantUi: () => assistant }))

// The text of the settings pages, to check that what the help says is on them is really on them.
const sources = Object.values(import.meta.glob('../../src/features/ora/sections/*.tsx', { query: '?raw', import: 'default', eager: true })).join('\n')

async function show() {
  localStorage.clear()
  window.matchMedia = ((q: string) => ({ media: q, matches: q.includes('min-width: 1024px'), addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
  await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
  render(<MemoryRouter initialEntries={['/app']}><AuthProvider><DataProvider><AppHeader /></DataProvider></AuthProvider></MemoryRouter>)
  return screen.findByRole('button', { name: 'Help' })
}
const panel = () => screen.getByRole('dialog', { name: 'Help & Support' })

// No support address unless a test sets one: what is in the developer's own .env.local must not decide the result.
beforeEach(() => { assistant.open.mockClear(); vi.stubEnv('VITE_SUPPORT_EMAIL', '') })
afterEach(() => { cleanup(); vi.unstubAllEnvs() })

describe('the Help & Support panel', () => {
  it('is closed until the help icon is pressed, and then lists the topics and a way to ask ORA', async () => {
    const user = userEvent.setup()
    const help = await show()
    expect(screen.queryByRole('dialog', { name: 'Help & Support' })).not.toBeInTheDocument()
    expect(help).toHaveAttribute('aria-expanded', 'false')
    await user.click(help)
    expect(help).toHaveAttribute('aria-expanded', 'true')
    const rows = within(panel()).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)
    expect(rows).toEqual([
      'Close help',
      'Signing inCodes, passwords and sign-in problems.',
      'Tasks and scheduleWhen something does not save, or goes missing.',
      'Asking Taskflo AI (ORA)When it does not answer, or a change is not saved.',
      'Voice and microphoneWhen it cannot hear you, or you cannot hear it.',
      'Ask Taskflo AI (ORA)Open the chat to ask about your tasks and schedule, or have it add one.',
      'Email support', // greyed out until a support address is set
    ])
    expect(assistant.open).not.toHaveBeenCalled()
  })

  it('is drawn on the page itself, not inside the glass top bar: fixed to the screen there, it would be fixed to the bar and have no height', async () => {
    const user = userEvent.setup()
    await user.click(await show())
    expect(panel().parentElement).toBe(document.body)
    expect(panel().closest('.glass')).toBeNull()
    expect(panel()).toHaveClass('fixed', 'top-14', 'bottom-0') // from under the bar to the foot of the screen
    await user.click(screen.getByRole('button', { name: 'Close help' }))
    expect(screen.queryByRole('dialog', { name: 'Help & Support' })).not.toBeInTheDocument()
  })

  it('has no connection status in its header: just the title and the close button', async () => {
    const user = userEvent.setup()
    await user.click(await show())
    expect(within(panel()).queryByRole('status')).not.toBeInTheDocument()
    expect(within(panel()).queryByText(/you are (online|offline)/i)).not.toBeInTheDocument()
    expect(within(panel()).getByRole('heading', { name: 'Help & Support' })).toBeInTheDocument()
  })

  it('does not promise what does not exist: no docs, status page, contact form or community', async () => {
    const user = userEvent.setup()
    await user.click(await show())
    expect(within(panel()).queryByText(/docs|documentation|discord|community|contact support|supabase|status page/i)).not.toBeInTheDocument()
    expect(within(panel()).queryByText(/no support desk yet|most problems clear up|reloading the page/i)).not.toBeInTheDocument() // no paragraph above or under the Email support bar
    expect(within(panel()).queryByRole('link', { name: 'Terms of Service' })).not.toBeInTheDocument() // no Terms button in the panel
    // no "Still stuck?" heading over the Email support bar, and the bar sits right under the topics, not pushed to the bottom of the panel with a gap above it
    expect(within(panel()).queryByText(/still stuck/i)).not.toBeInTheDocument()
    expect(within(panel()).getByRole('button', { name: 'Email support' }).parentElement!.parentElement!.className).not.toMatch(/mt-auto/)
  })

  it('has no Reload page button, and while no support address is set Email support is there but greyed out, and goes nowhere', async () => {
    const user = userEvent.setup()
    await user.click(await show())
    expect(within(panel()).queryByRole('button', { name: /reload/i })).not.toBeInTheDocument()
    const mail = within(panel()).getByRole('button', { name: 'Email support' })
    expect(mail).toBeDisabled()
    expect(mail).toHaveAttribute('title', 'Support email is not set up yet')
    expect(within(panel()).queryByRole('link', { name: /email support/i })).not.toBeInTheDocument()
    expect(panel().querySelector('a[href^="mailto:"]')).toBeNull()
  })

  it('offers to email the support team when an address is set', async () => {
    vi.stubEnv('VITE_SUPPORT_EMAIL', 'help@example.org')
    const user = userEvent.setup()
    await user.click(await show())
    const mail = within(panel()).getByRole('link', { name: 'Email support' })
    // On a computer it opens Gmail's compose window in a new tab, so it works with no mail app set up: a blank message for them to write, nothing about them added.
    expect(mail).toHaveAttribute('href', "https://mail.google.com/mail/?view=cm&fs=1&to=help%40example.org&su=Taskflo%20support")
    expect(mail).toHaveAttribute('target', '_blank')
    expect(mail).toHaveAttribute('rel', 'noopener noreferrer')
    expect(within(panel()).queryByRole('link', { name: 'Terms of Service' })).not.toBeInTheDocument()
    expect(within(panel()).queryByText(/email the support team at|no support desk yet|most problems clear up/i)).not.toBeInTheDocument() // the bar is all there is under the topics
    expect(within(panel()).queryByRole('button', { name: /reload/i })).not.toBeInTheDocument()
  })

  it('does not take something that is not an address for one', async () => {
    vi.stubEnv('VITE_SUPPORT_EMAIL', 'help@example.org?cc=someone@else.com')
    const user = userEvent.setup()
    await user.click(await show())
    expect(within(panel()).queryByRole('link', { name: 'Email support' })).not.toBeInTheDocument()
    expect(within(panel()).getByRole('button', { name: 'Email support' })).toBeDisabled()
  })

  it('opens a topic to its problems, one answer at a time, and goes back', async () => {
    const user = userEvent.setup()
    await user.click(await show())
    await user.click(within(panel()).getByRole('button', { name: /^Signing in/ }))
    expect(within(panel()).getByRole('heading', { name: 'Signing in' })).toHaveFocus()
    const q = (name: string) => within(panel()).getByRole('button', { name })
    expect(q('I forgot my password')).toHaveAttribute('aria-expanded', 'false')
    await user.click(q('I forgot my password'))
    expect(q('I forgot my password')).toHaveAttribute('aria-expanded', 'true')
    expect(within(panel()).getByText(/Open the link we send: it works once/)).toBeInTheDocument()
    await user.click(q('The robot check does not load')) // another one: the first closes
    expect(q('I forgot my password')).toHaveAttribute('aria-expanded', 'false')
    expect(within(panel()).queryByText(/Open the link we send/)).not.toBeInTheDocument()
    expect(within(panel()).getByText(/content or script blocker/)).toBeInTheDocument()
    await user.click(within(panel()).getByRole('button', { name: 'All help topics' }))
    expect(within(panel()).getByRole('button', { name: /^Tasks and schedule/ })).toBeInTheDocument()
  })

  it('answers for the version the person is using: this browser only in demo mode', async () => {
    const user = userEvent.setup()
    await user.click(await show()) // the demo backend
    await user.click(within(panel()).getByRole('button', { name: /^Tasks and schedule/ }))
    expect(within(panel()).getByRole('button', { name: /after clearing my browser/ })).toBeInTheDocument()
    expect(within(panel()).queryByRole('button', { name: 'My tasks are missing on another device' })).not.toBeInTheDocument()
    await user.click(within(panel()).getByRole('button', { name: 'All help topics' }))
    await user.click(within(panel()).getByRole('button', { name: /^Asking Taskflo AI \(ORA\)/ }))
    expect(within(panel()).getByRole('button', { name: 'Taskflo AI (ORA) only understands a few things' })).toBeInTheDocument()
  })

  it('takes people to the settings page that fixes the problem, and closes', async () => {
    const user = userEvent.setup()
    await user.click(await show())
    await user.click(within(panel()).getByRole('button', { name: /^Voice and microphone/ }))
    await user.click(within(panel()).getByRole('button', { name: 'It writes a name or a word wrongly' }))
    const link = within(panel()).getByRole('link', { name: 'Open Personalize Voice' })
    expect(link).toHaveAttribute('href', '/app/settings/ora/recognition')
    await user.click(link)
    expect(screen.queryByRole('dialog', { name: 'Help & Support' })).not.toBeInTheDocument()
  })

  it('opens the chat from "Ask ORA", and closes', async () => {
    const user = userEvent.setup()
    await user.click(await show())
    await user.click(within(panel()).getByRole('button', { name: /^Ask Taskflo AI \(ORA\)/ }))
    expect(assistant.open).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog', { name: 'Help & Support' })).not.toBeInTheDocument()
  })

  it('closes with Escape (back to the help icon), the X, the icon again, and a click elsewhere', async () => {
    const user = userEvent.setup()
    const help = await show()
    await user.click(help)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Help & Support' })).not.toBeInTheDocument()
    expect(help).toHaveFocus()
    await user.click(help)
    await user.click(within(panel()).getByRole('button', { name: 'Close help' }))
    expect(screen.queryByRole('dialog', { name: 'Help & Support' })).not.toBeInTheDocument()
    await user.click(help)
    await user.click(help)
    expect(screen.queryByRole('dialog', { name: 'Help & Support' })).not.toBeInTheDocument()
    await user.click(help)
    await user.click(document.body)
    expect(screen.queryByRole('dialog', { name: 'Help & Support' })).not.toBeInTheDocument()
  })
})

describe('what the help says', () => {
  const links = TOPICS.flatMap((t) => t.issues).filter((i) => i.link).map((i) => i.link!)

  it('only points at settings pages that exist, under the name they have', () => {
    expect(links.length).toBeGreaterThan(0)
    for (const l of links) {
      const id = l.to.replace('/app/settings/ora/', '')
      const section = ORA_SECTIONS.find((s) => s.id === id)
      expect(section, `no settings section "${id}"`).toBeDefined()
      expect(l.label).toBe(`Open ${section!.label}`)
    }
  })

  it('names settings that are really there', () => {
    for (const name of ['Respond when I say ORA', 'Microphone on this device', 'Read replies aloud', 'Voice volume', 'Test microphone', 'My words']) {
      // the switch's label is built from the assistant's short name, so its source says `Respond when I say ${TWIN.name}`
      expect(sources, `the settings pages do not have "${name}"`).toContain(name === 'Respond when I say ORA' ? 'Respond when I say ${TWIN.name}' : name)
    }
    const all = TOPICS.flatMap((t) => t.issues).flatMap((i) => i.answer).join(' ')
    for (const name of ['Respond when I say ORA', 'Microphone on this device', 'Read replies aloud', 'Voice volume', 'Test microphone', 'My words']) {
      expect(all, `the help does not mention "${name}"`).toContain(name)
    }
  })

  it('has no two problems with the same id, and every topic has some', () => {
    const ids = TOPICS.flatMap((t) => t.issues.map((i) => i.id))
    expect(new Set(ids).size).toBe(ids.length)
    for (const t of TOPICS) expect(t.issues.length).toBeGreaterThan(2)
  })
})
