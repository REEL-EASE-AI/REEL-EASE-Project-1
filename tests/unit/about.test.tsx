import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { AboutPage } from '../../src/features/about/AboutPage'
import { LandingPage } from '../../src/features/landing/LandingPage'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'

const assistant = vi.hoisted(() => ({ open: vi.fn(), close: vi.fn(), isOpen: false }))
vi.mock('../../src/features/ai-assistant/AssistantProvider', () => ({ useAssistantUi: () => assistant }))

/** The home page and the About page, signed out, starting at `at`. */
async function show(at = '/about') {
  localStorage.clear()
  document.documentElement.classList.remove('dark')
  render(
    <MemoryRouter initialEntries={[at]}>
      <AuthProvider><DataProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/about" element={<AboutPage />} />
        </Routes>
      </DataProvider></AuthProvider>
    </MemoryRouter>,
  )
  await screen.findByRole('banner')
}

afterEach(cleanup)

describe('About us', () => {
  it('has Get Started, to the dashboard, for someone signed in, in place of Create your account', async () => {
    await show() // clears the storage; the person signs in after it, and the page is drawn again
    cleanup()
    await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    render(
      <MemoryRouter initialEntries={['/about']}>
        <AuthProvider><DataProvider><Routes><Route path="/about" element={<AboutPage />} /></Routes></DataProvider></AuthProvider>
      </MemoryRouter>,
    )
    const about = within(await screen.findByRole('region', { name: 'What Taskflo is about' }))
    expect(await about.findByRole('link', { name: 'Get Started' })).toHaveAttribute('href', '/app')
    expect(about.queryByRole('link', { name: 'Create your account' })).not.toBeInTheDocument()
    expect(about.queryByRole('link', { name: 'Go to your dashboard' })).not.toBeInTheDocument()
    const start = about.getByRole('link', { name: 'Get Started' })
    expect(start.querySelector('svg.cta-arrow')).toHaveAttribute('aria-hidden', 'true')
    expect(start).toHaveClass('cta-arrow-link')
    await backend.auth.logout()
  })

  it('is a page of its own under the same top bar and footer, with its own title, and the link to it says where you are', async () => {
    await show()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('What Taskflo is about your day, in one place and in your hands')
    expect(document.title).toBe('About us · Taskflo')
    const nav = within(screen.getByRole('navigation', { name: 'Main' }))
    expect(nav.getByRole('link', { name: 'About us' })).toHaveAttribute('aria-current', 'page')
    expect(nav.getByRole('link', { name: 'Blog' })).not.toHaveAttribute('aria-current')
    const header = within(screen.getByRole('banner'))
    expect(header.getByRole('link', { name: 'Taskflo home' })).toHaveAttribute('href', '/')
    expect(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'About us' })).toHaveAttribute('href', '/about')
  })

  it('says what Taskflo is about in four cards, ends with the way in and the Contact section, and has no form', async () => {
    await show()
    const about = within(screen.getByRole('region', { name: 'What Taskflo is about' }))
    const note = about.getByText((_, el) => el?.tagName === 'P' && /^Taskflo is a notebook for your lists, tasks and schedule, saved online\./.test(el.textContent ?? '')) // a short note describing all of it
    for (const part of [/lists, tasks and schedule/, /saved online/, /Taskflo AI \(ORA\)/, /adds the tasks and time blocks/]) expect(note).toHaveTextContent(part)
    expect(note).toHaveClass('text-[16px]', 'leading-7') // the size is not changed; the note is shorter
    expect((note.textContent ?? '').replace(/\s+/g, ' ').trim().length).toBeLessThanOrEqual(155) // four lines on a phone (it was nine: 471 characters); the cards below say the rest
    expect(note).not.toHaveTextContent(/typed or spoken|actually completed|6-digit|week calendar|reminder at a time/)
    expect(about.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['One notebook', 'An assistant that does it', 'You can take it back', 'Only yours'])
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(about.getByRole('link', { name: 'Create your account' })).toHaveAttribute('href', '/register')
    expect(about.getByRole('link', { name: 'Read the blog' })).toHaveAttribute('href', '/blog')
    expect(screen.getByRole('region', { name: 'Contact' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('changes the background of a card under the pointer, the way the cards on the Blog page do', async () => {
    await show()
    const cards = within(screen.getByRole('region', { name: 'What Taskflo is about' })).getAllByRole('article')
    expect(cards).toHaveLength(4)
    for (const card of cards) {
      expect(card.className).toMatch(/\bbg-card\b/)
      expect(card.className).toMatch(/\btransition-colors\b/)
      expect(card.className).toMatch(/\bhover:bg-raised\b/)
    }
  })

  it('opens from the link along the top of the home page, and goes back from the logo', async () => {
    const user = userEvent.setup()
    await show('/')
    await user.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'About us' }))
    expect(await screen.findByRole('heading', { level: 1, name: /What Taskflo is about/ })).toBeInTheDocument()
    await user.click(within(screen.getByRole('banner')).getByRole('link', { name: 'Taskflo home' }))
    expect(await screen.findByRole('heading', { level: 1, name: /Write \/ Say it/ })).toBeInTheDocument()
  })

  it('uses the brand as the rest of the site does, and says only what the app does', async () => {
    await show()
    const main = screen.getByRole('main')
    const text = main.textContent ?? ''
    expect(text).not.toMatch(/TaskFlow/) // the brand is Taskflo
    expect(text.replace(/Taskflo AI \(ORA\)/g, '')).not.toMatch(/\bORA\b/) // the assistant is named in full in prose
    expect(text).not.toMatch(/\$|€|£|per month|free trial|pricing|founded|since \d{4}|customers|users worldwide/i) // nothing the product does not offer or know
    expect(text).toMatch(/30 seconds/)
  })
})
