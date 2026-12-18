import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { PublicOnlyRoute } from '../../src/app/ProtectedRoute'
import { LandingPage } from '../../src/features/landing/LandingPage'
import { LoginPage } from '../../src/features/auth/LoginPage'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'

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
  it('offers the dashboard and the profile in the corner, instead of Log in and Create account', async () => {
    await show({ signedIn: true })
    const header = within(screen.getByRole('banner'))
    expect(header.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/app')
    expect(header.getByRole('link', { name: 'Your profile and settings' })).toHaveAttribute('href', '/app/settings')
    expect(header.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument()
    expect(header.queryByRole('link', { name: 'Create account' })).not.toBeInTheDocument()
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
    for (const title of ['Sign in your way', 'You approve every change', 'Say ORA', 'Your conversations', 'Your data']) {
      expect(control.getByRole('heading', { name: title })).toBeInTheDocument()
    }
    expect(control.getAllByText('Waiting for you')).toHaveLength(3) // three changes, each waiting for the person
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
    expect(ask.getByRole('tabpanel')).toHaveTextContent('Nothing is saved until you approve it.')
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
    it('are Product, Assistant and Your data, with Terms as a plain link: nothing that does not exist, such as pricing, docs or a blog', async () => {
      await show()
      const nav = within(screen.getByRole('navigation', { name: 'Main' }))
      expect(nav.getAllByRole('button').map((b) => b.textContent)).toEqual(['Product', 'Assistant', 'Your data'])
      expect(nav.getByRole('link', { name: 'Terms' })).toHaveAttribute('href', '/terms')
      expect(nav.queryByText(/pricing|docs|blog|developers|solutions/i)).not.toBeInTheDocument()
    })

    it('open on a click, one at a time, and close on Escape, on a click elsewhere, and when a choice is made', async () => {
      const user = userEvent.setup()
      await show()
      const nav = within(screen.getByRole('navigation', { name: 'Main' }))
      const product = nav.getByRole('button', { name: 'Product' })
      expect(product).toHaveAttribute('aria-expanded', 'false')
      await user.click(product)
      expect(product).toHaveAttribute('aria-expanded', 'true')
      expect(nav.getAllByRole('link').map((a) => a.textContent)).toEqual(['Lists and tasks', 'Schedule', 'Reminders', 'Productivity', 'Terms'])
      await user.click(nav.getByRole('button', { name: 'Assistant' })) // another menu: the first one closes
      expect(product).toHaveAttribute('aria-expanded', 'false')
      expect(nav.getByRole('link', { name: 'Approvals' })).toBeInTheDocument()
      await user.keyboard('{Escape}')
      expect(nav.queryByRole('link', { name: 'Approvals' })).not.toBeInTheDocument()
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

  it('does not claim things that are not there: no newsletter, no social links, no template or docs links', async () => {
    await show()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByText(/subscribe|newsletter|templates|docs/i)).not.toBeInTheDocument()
    const external = screen.getAllByRole('link').filter((a) => /^https?:/.test(a.getAttribute('href') ?? ''))
    expect(external).toEqual([])
  })
})
