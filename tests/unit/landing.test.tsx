import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { PublicOnlyRoute } from '../../src/app/ProtectedRoute'
import { LandingPage } from '../../src/features/landing/LandingPage'
import { LoginPage } from '../../src/features/auth/LoginPage'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'

const assistant = vi.hoisted(() => ({ open: vi.fn(), close: vi.fn(), isOpen: false }))
vi.mock('../../src/features/ai-assistant/AssistantProvider', () => ({ useAssistantUi: () => assistant }))

/** The public landing page, signed out, or (with `signedIn`) for the demo person. */
async function show({ signedIn = false } = {}) {
  localStorage.clear()
  document.documentElement.classList.remove('dark')
  if (signedIn) await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
  render(<MemoryRouter><AuthProvider><DataProvider><LandingPage /></DataProvider></AuthProvider></MemoryRouter>)
  await screen.findByRole('heading', { level: 1 })
}

afterEach(cleanup)

describe('landing page, signed in', () => {
  it('offers the dashboard and the account in the corner, instead of Log in and Create account', async () => {
    await show({ signedIn: true })
    const header = within(screen.getByRole('banner'))
    expect(header.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/app')
    expect(header.getByRole('button', { name: 'Your account' })).toBeInTheDocument()
    expect(header.queryByRole('link', { name: 'Your profile and settings' })).not.toBeInTheDocument() // the picture is not a link straight to the profile
    expect(header.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument()
    expect(header.queryByRole('link', { name: 'Create account' })).not.toBeInTheDocument()
  })

  it('opens the account menu when the picture is clicked, without the profile and ORA rows, instead of going to the profile', async () => {
    const user = userEvent.setup()
    await show({ signedIn: true })
    const header = within(screen.getByRole('banner'))
    await user.click(header.getByRole('button', { name: 'Your account' }))
    const menu = within(await screen.findByRole('menu', { name: 'Your account' }))
    expect(menu.queryByRole('menuitem', { name: 'My profile' })).not.toBeInTheDocument() // not offered on this page
    expect(menu.queryByRole('menuitem', { name: 'ORA' })).not.toBeInTheDocument()
    expect(menu.getByRole('menuitem', { name: 'Log out' })).toBeInTheDocument()
    expect(menu.getByRole('group', { name: 'Theme' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('logging out here keeps the person on the landing page, now in its signed-out form, and does not send them to the log-in page', async () => {
    const user = userEvent.setup()
    localStorage.clear()
    await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider><DataProvider>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<p>The log-in page</p>} />
          </Routes>
        </DataProvider></AuthProvider>
      </MemoryRouter>,
    )
    await screen.findByRole('heading', { level: 1 })
    await user.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Your account' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Log out' }))
    const header = within(screen.getByRole('banner'))
    expect(await header.findByRole('link', { name: 'Log in' })).toBeInTheDocument()
    expect(header.getByRole('link', { name: 'Create account' })).toBeInTheDocument()
    expect(header.queryByRole('button', { name: 'Your account' })).not.toBeInTheDocument()
    expect(screen.queryByText('The log-in page')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Write it down.')
    expect(await backend.auth.getUser()).toBeNull()
  })

  it('has one way into the app up front, and no invitation to sign up', async () => {
    await show({ signedIn: true })
    expect(screen.getAllByRole('link', { name: 'Go to your dashboard' })).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Go to your dashboard' })).toHaveAttribute('href', '/app')
    expect(screen.queryByRole('link', { name: 'Create your account' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Ask Taskflo AI (ORA)' })).getByRole('link', { name: 'Open your dashboard' })).toHaveAttribute('href', '/app')
    expect(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Profile and settings' })).toHaveAttribute('href', '/app/settings')
  })
})

describe('where signing in leads', () => {
  function flow(start: string, state?: { from: string }) {
    localStorage.clear()
    render(
      <MemoryRouter initialEntries={[{ pathname: start, state }]}>
        <AuthProvider><DataProvider>
          <Routes>
            <Route path="/" element={<p>The home page</p>} />
            <Route path="/app/tasks" element={<p>Inside the tasks page</p>} />
            <Route element={<PublicOnlyRoute />}><Route path="/login" element={<LoginPage />} /></Route>
          </Routes>
        </DataProvider></AuthProvider>
      </MemoryRouter>,
    )
  }
  const logIn = async () => {
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Email'), DEMO_EMAIL)
    await user.type(screen.getByLabelText('Password'), DEMO_PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Log in' }))
  }

  it('is the home page, not the dashboard', async () => {
    flow('/login')
    await logIn()
    expect(await screen.findByText('The home page')).toBeInTheDocument()
  })

  it('is the page the person asked for, when they were sent to log in from it', async () => {
    flow('/login', { from: '/app/tasks' })
    await logIn()
    expect(await screen.findByText('Inside the tasks page')).toBeInTheDocument()
  })

  it('is the home page too for someone who is already signed in and opens the log-in page', async () => {
    await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider><DataProvider>
          <Routes>
            <Route path="/" element={<p>The home page</p>} />
            <Route element={<PublicOnlyRoute />}><Route path="/login" element={<LoginPage />} /></Route>
          </Routes>
        </DataProvider></AuthProvider>
      </MemoryRouter>,
    )
    expect(await screen.findByText('The home page')).toBeInTheDocument()
  })
})

describe('landing page', () => {
  it('says what it is, and offers the two ways in', async () => {
    await show()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Write it down. Let the assistant sort the day.')
    expect(screen.getAllByRole('link', { name: 'Create your account' })[0]).toHaveAttribute('href', '/register')
    expect(screen.getAllByRole('link', { name: 'Log in' }).every((a) => a.getAttribute('href') === '/login')).toBe(true)
  })

  it('has all its sections: what is in it, the Ask ORA tabs, and the cards about staying in control', async () => {
    await show()
    for (const name of ['What is in it', 'Ask Taskflo AI (ORA)', 'You stay in control']) expect(screen.getByRole('region', { name })).toBeInTheDocument()
    const row = within(screen.getByRole('region', { name: 'What is in it' }))
    for (const title of ['My Tasks', 'My Schedule', 'Reminders', 'Productivity']) expect(row.getByRole('heading', { name: title })).toBeInTheDocument()
    const control = within(screen.getByRole('region', { name: 'You stay in control' }))
    for (const title of ['Sign in your way', 'You can take it back', 'Say ORA', 'Your conversations', 'Your data']) {
      expect(control.getByRole('heading', { name: title })).toBeInTheDocument()
    }
    expect(control.getAllByText('Done')).toHaveLength(3) // three changes, each already made
    expect(control.getByText(/Say “undo” within 30 seconds/)).toBeInTheDocument()
    expect(control.queryByText(/approve/i)).not.toBeInTheDocument()
    expect(control.queryByText(/Level \d/)).not.toBeInTheDocument()
  })

  it('shows what ORA would do for the tab that is picked, by mouse and by arrow keys', async () => {
    const user = userEvent.setup()
    await show()
    const ask = within(screen.getByRole('region', { name: 'Ask Taskflo AI (ORA)' }))
    expect(ask.getByRole('tab', { selected: true })).toHaveTextContent('Add tasks')
    expect(ask.getByRole('tabpanel')).toHaveTextContent('Add 2 tasks to “Home and errands”')
    await user.click(ask.getByRole('tab', { name: 'Set a reminder' }))
    expect(ask.getByRole('heading', { level: 2 })).toHaveTextContent('Ask Taskflo AI (ORA) to set a reminder')
    expect(ask.getByRole('tabpanel')).toHaveTextContent('Call Sandra · Friday, 15:00')
    expect(ask.getByRole('tabpanel')).toHaveTextContent('Ok Ada, that is done. Anything else?')
    expect(ask.queryByRole('button', { name: /approve|dismiss/i })).not.toBeInTheDocument()
    expect(ask.queryByText(/approve/i)).not.toBeInTheDocument()
    await user.keyboard('{ArrowRight}')
    expect(ask.getByRole('tab', { selected: true })).toHaveTextContent('Plan the day')
    expect(ask.getByRole('tab', { selected: true })).toHaveFocus()
    await user.keyboard('{End}')
    expect(ask.getByRole('tab', { selected: true })).toHaveTextContent('Mark done')
    await user.keyboard('{ArrowRight}') // wraps round
    expect(ask.getByRole('tab', { selected: true })).toHaveTextContent('Add tasks')
    expect(ask.getAllByRole('tab').filter((t) => t.tabIndex === 0)).toHaveLength(1) // one stop in the tab order
  })

  it('has a footer that only links to pages that exist, and follows the theme: light first, dark when asked, and remembered', async () => {
    const user = userEvent.setup()
    await show()
    const foot = within(screen.getByRole('contentinfo'))
    const hrefs = foot.getAllByRole('link').map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual(['/app', '/app/tasks', '/app/schedule', '/app/productivity', '/register', '/login', '/terms'])
    expect(document.documentElement).not.toHaveClass('dark') // nothing is forced dark
    await user.click(foot.getByRole('button', { name: 'Dark' }))
    expect(document.documentElement).toHaveClass('dark')
    expect(localStorage.getItem('taskflow.theme')).toBe('dark')
    await user.click(foot.getByRole('button', { name: 'Light' }))
    expect(document.documentElement).not.toHaveClass('dark')
  })

  describe('the menus along the top', () => {
    it('are Product, Assistant and Your data and nothing else along the top: no Terms link, and nothing that does not exist, such as pricing, docs or a blog', async () => {
      await show()
      const nav = within(screen.getByRole('navigation', { name: 'Main' }))
      expect(nav.getAllByRole('button').map((b) => b.textContent)).toEqual(['Product', 'Assistant', 'Your data'])
      expect(nav.queryByRole('link', { name: 'Terms' })).not.toBeInTheDocument() // the Terms are in the footer
      expect(nav.queryByText(/pricing|docs|blog|developers|solutions/i)).not.toBeInTheDocument()
    })

    it('open by themselves when the pointer is over a name, switch to the next name, and close when the pointer leaves', async () => {
      const user = userEvent.setup()
      await show()
      const nav = within(screen.getByRole('navigation', { name: 'Main' }))
      const product = nav.getByRole('button', { name: 'Product' })
      await user.hover(product)
      expect(product).toHaveAttribute('aria-expanded', 'true')
      await user.hover(nav.getByRole('button', { name: 'Assistant' })) // the next name opens its own menu instead
      expect(product).toHaveAttribute('aria-expanded', 'false')
      const undo = nav.getByRole('link', { name: 'Undo' })
      await user.hover(undo) // the pointer can go down into the list
      expect(nav.getByRole('link', { name: 'Undo' })).toBeInTheDocument()
      await user.unhover(undo)
      await waitFor(() => expect(nav.queryByRole('link', { name: 'Undo' })).not.toBeInTheDocument())
    })

    it('stay open after a click on a name, even when the pointer leaves, until that name is clicked again', async () => {
      const user = userEvent.setup()
      await show()
      const nav = within(screen.getByRole('navigation', { name: 'Main' }))
      const product = nav.getByRole('button', { name: 'Product' })
      await user.hover(product)
      await user.click(product) // it opened under the pointer: the click keeps it
      expect(product).toHaveAttribute('aria-expanded', 'true')
      await user.unhover(product)
      await new Promise((r) => setTimeout(r, 400))
      expect(product).toHaveAttribute('aria-expanded', 'true')
      await user.click(product)
      expect(product).toHaveAttribute('aria-expanded', 'false')
    })

    it('open on a click, one at a time, and close on Escape, on a click elsewhere, and when a choice is made', async () => {
      const user = userEvent.setup()
      await show()
      const nav = within(screen.getByRole('navigation', { name: 'Main' }))
      const product = nav.getByRole('button', { name: 'Product' })
      expect(product).toHaveAttribute('aria-expanded', 'false')
      await user.click(product)
      expect(product).toHaveAttribute('aria-expanded', 'true')
      expect(nav.getAllByRole('link').map((a) => a.textContent)).toEqual(['Lists and tasks', 'Schedule', 'Reminders', 'Productivity'])
      await user.click(nav.getByRole('button', { name: 'Assistant' })) // another menu: the first one closes
      expect(product).toHaveAttribute('aria-expanded', 'false')
      expect(nav.getByRole('link', { name: 'Undo' })).toBeInTheDocument()
      await user.keyboard('{Escape}')
      expect(nav.queryByRole('link', { name: 'Undo' })).not.toBeInTheDocument()
      expect(nav.getByRole('button', { name: 'Assistant' })).toHaveFocus() // back where the person was
      await user.click(nav.getByRole('button', { name: 'Your data' }))
      await user.click(screen.getByRole('heading', { level: 1 })) // anywhere else
      expect(nav.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument()
      await user.click(nav.getByRole('button', { name: 'Your data' }))
      await user.click(nav.getByRole('link', { name: 'Your conversations' }))
      expect(nav.queryByRole('link', { name: 'Your conversations' })).not.toBeInTheDocument()
    })

    it('only go to places on this page that exist', async () => {
      const user = userEvent.setup()
      await show()
      const nav = within(screen.getByRole('navigation', { name: 'Main' }))
      let checked = 0
      for (const name of ['Product', 'Assistant', 'Your data']) {
        await user.click(nav.getByRole('button', { name }))
        for (const a of nav.getAllByRole('link').filter((l) => l.getAttribute('href')?.startsWith('#'))) {
          const id = a.getAttribute('href')!.slice(1)
          expect(document.getElementById(id), 'nothing on the page has the id ' + id).not.toBeNull()
          checked++
        }
        await user.keyboard('{Escape}')
      }
      expect(checked).toBe(10)
    })
  })

  it('marks its blocks for the scroll animation, and hides none of them where that cannot run', async () => {
    await show()
    const marked = document.querySelectorAll('[data-reveal]')
    expect(marked.length).toBeGreaterThanOrEqual(15)
    expect(document.querySelectorAll('[data-reveal="out"]')).toHaveLength(0) // no IntersectionObserver here: everything stays shown
  })

  it('draws the three dots of every picture window red, yellow and green, not grey', async () => {
    await show()
    const windows = [...document.querySelectorAll('div[aria-hidden="true"]')].filter((w) => w.querySelectorAll(':scope > div:first-child > span.rounded-full').length === 3)
    expect(windows.length).toBeGreaterThanOrEqual(1)
    for (const w of windows) {
      const dots = [...w.querySelectorAll(':scope > div:first-child > span.rounded-full')]
      expect(dots.map((d) => d.className.match(/bg-\[#[0-9a-f]{6}\]/i)?.[0])).toEqual(['bg-[#ff5f57]', 'bg-[#febc2e]', 'bg-[#28c840]'])
      expect(dots.every((d) => !/bg-ink/.test(d.className))).toBe(true)
    }
  })

  describe('the Contact section before the footer', () => {
    afterEach(() => vi.unstubAllEnvs())

    it('is the last thing before the footer, with its button greyed out and saying so while no address is set', async () => {
      vi.stubEnv('VITE_SUPPORT_EMAIL', '')
      await show()
      const contact = screen.getByRole('region', { name: 'Contact' })
      expect(contact.parentElement!.nextElementSibling).toBe(screen.getByRole('contentinfo')) // main, then the footer
      expect(contact.nextElementSibling).toBeNull() // nothing between it and the end of main
      expect(within(contact).getByRole('heading', { level: 2 })).toHaveTextContent('A question, or an idea? Write to the team.')
      const button = within(contact).getByRole('button', { name: 'Email the team' })
      expect(button).toBeDisabled()
      expect(contact).toHaveTextContent('The contact address is not set up yet.')
      expect(within(contact).queryByRole('link')).not.toBeInTheDocument()
      expect(within(contact).queryByRole('textbox')).not.toBeInTheDocument() // no form that would send nothing
    })

    it('writes to the support address when one is set, and shows it', async () => {
      vi.stubEnv('VITE_SUPPORT_EMAIL', 'team@example.org')
      await show()
      const contact = screen.getByRole('region', { name: 'Contact' })
      expect(within(contact).getByRole('link', { name: 'Email the team' })).toHaveAttribute('href', 'mailto:team@example.org?subject=Taskflo%20support')
      expect(contact).toHaveTextContent('team@example.org')
      expect(within(contact).queryByRole('button')).not.toBeInTheDocument()
    })
  })

  it('does not claim things that are not there: no newsletter, no social links, no template or docs links', async () => {
    await show()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByText(/subscribe|newsletter|templates|docs/i)).not.toBeInTheDocument()
    const external = screen.getAllByRole('link').filter((a) => /^https?:/.test(a.getAttribute('href') ?? ''))
    expect(external).toEqual([])
  })
})
