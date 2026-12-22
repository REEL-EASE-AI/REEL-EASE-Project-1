import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { LandingPage } from '../../src/features/landing/LandingPage'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'
import { TeamPage } from '../../src/features/team/TeamPage'

vi.mock('../../src/features/ai-assistant/AssistantProvider', () => ({ useAssistantUi: () => ({ open: vi.fn(), close: vi.fn(), isOpen: false }) }))

async function show(at: string, { signedIn = false } = {}) {
  localStorage.clear()
  if (signedIn) await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
  render(
    <MemoryRouter initialEntries={[at]}>
      <AuthProvider><DataProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/team" element={<TeamPage />} />
          <Route path="/about" element={<h1>About page</h1>} />
        </Routes>
      </DataProvider></AuthProvider>
    </MemoryRouter>,
  )
  await screen.findByRole('banner')
}

const menuButton = () => screen.getByRole('button', { name: /open menu|close menu/i })

afterEach(cleanup)

describe('The menu on a narrow screen', () => {
  it('is a button at the end of the bar that opens the same links as the bar along the top, and says whether it is open', async () => {
    const user = userEvent.setup()
    await show('/')
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false')
    expect(menuButton()).toHaveAttribute('aria-controls', 'mobile-menu')
    expect(screen.queryByRole('navigation', { name: 'Menu' })).not.toBeInTheDocument()
    await user.click(menuButton())
    expect(menuButton()).toHaveAccessibleName('Close menu')
    expect(menuButton()).toHaveAttribute('aria-expanded', 'true')
    const list = within(screen.getByRole('navigation', { name: 'Menu' }))
    // Product is closed to start with, with an arrow to open it
    expect(list.getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['Blog', '/blog'], ['About us', '/about'], ['Our team', '/team']])
    const product = list.getByRole('button', { name: 'Product' })
    expect(product).toHaveAttribute('aria-expanded', 'false')
    expect(product.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    await user.click(product)
    expect(product).toHaveAttribute('aria-expanded', 'true')
    expect(list.getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Lists and tasks', '#tasks'], ['Schedule', '#schedule'], ['Reminders', '#reminders'], ['Productivity', '#productivity'],
      ['Blog', '/blog'], ['About us', '/about'], ['Our team', '/team'],
    ])
    expect(product).toHaveAttribute('aria-controls', 'mobile-menu-product')
    expect(document.getElementById('mobile-menu-product')).toBeInTheDocument()
    await user.click(product) // and the arrow closes it again
    expect(product).toHaveAttribute('aria-expanded', 'false')
    expect(list.queryByRole('link', { name: 'Schedule' })).not.toBeInTheDocument()
  })

  it('opens Product closed each time, and a Product link closes the whole menu', async () => {
    const user = userEvent.setup()
    await show('/')
    await user.click(menuButton())
    await user.click(within(screen.getByRole('navigation', { name: 'Menu' })).getByRole('button', { name: 'Product' }))
    await user.click(screen.getByRole('button', { name: 'Close menu' }))
    await user.click(menuButton())
    expect(within(screen.getByRole('navigation', { name: 'Menu' })).getByRole('button', { name: 'Product' })).toHaveAttribute('aria-expanded', 'false')
    await user.click(within(screen.getByRole('navigation', { name: 'Menu' })).getByRole('button', { name: 'Product' }))
    await user.click(within(screen.getByRole('navigation', { name: 'Menu' })).getByRole('link', { name: 'Reminders' }))
    expect(screen.queryByRole('navigation', { name: 'Menu' })).not.toBeInTheDocument()
  })

  it('goes to the page that was chosen and closes', async () => {
    const user = userEvent.setup()
    await show('/')
    await user.click(menuButton())
    await user.click(within(screen.getByRole('navigation', { name: 'Menu' })).getByRole('link', { name: 'Our team' }))
    expect(await screen.findByRole('heading', { level: 1, name: /Meet the team/ })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Menu' })).not.toBeInTheDocument()
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false')
  })

  it('marks the page you are on, and takes the Product links back to the home page from another page', async () => {
    const user = userEvent.setup()
    await show('/team')
    await user.click(menuButton())
    const list = within(screen.getByRole('navigation', { name: 'Menu' }))
    await user.click(list.getByRole('button', { name: 'Product' }))
    expect(list.getByRole('link', { name: 'Our team' })).toHaveAttribute('aria-current', 'page')
    expect(list.getByRole('link', { name: 'Blog' })).not.toHaveAttribute('aria-current')
    expect(list.getByRole('link', { name: 'Schedule' })).toHaveAttribute('href', '/#schedule')
  })

  it('closes on Escape (with focus back on the button), on a press anywhere else, and on the button again', async () => {
    const user = userEvent.setup()
    await show('/team')
    await user.click(menuButton())
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('navigation', { name: 'Menu' })).not.toBeInTheDocument()
    expect(menuButton()).toHaveFocus()
    await user.click(menuButton())
    await user.click(screen.getByRole('heading', { level: 1 }))
    expect(screen.queryByRole('navigation', { name: 'Menu' })).not.toBeInTheDocument()
    await user.click(menuButton())
    await user.click(menuButton())
    expect(screen.queryByRole('navigation', { name: 'Menu' })).not.toBeInTheDocument()
  })

  it('has no dashboard row for someone who is signed out', async () => {
    const user = userEvent.setup()
    await show('/')
    await user.click(menuButton())
    expect(within(screen.getByRole('navigation', { name: 'Menu' })).queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument()
  })

  it('moves the dashboard from the bar into the list on a narrow screen, for someone who is signed in', async () => {
    const user = userEvent.setup()
    await show('/', { signedIn: true })
    // in the bar it is only for the medium width and up
    const inBar = within(screen.getByRole('banner')).getByRole('link', { name: 'Dashboard' })
    expect(inBar.className).toMatch(/\bhidden\b/)
    expect(inBar.className).toMatch(/\bmd:inline-flex\b/)
    expect(inBar).toHaveAttribute('href', '/app')
    await user.click(menuButton())
    const list = within(screen.getByRole('navigation', { name: 'Menu' }))
    expect(list.getAllByRole('link')[0]).toHaveTextContent('Dashboard') // before Product, which is closed
    expect(list.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/app')
  })

  it('is only for a narrow screen: the button and the list are hidden from the medium width up', async () => {
    const user = userEvent.setup()
    await show('/')
    expect(menuButton().className).toMatch(/\bmd:hidden\b/)
    await user.click(menuButton())
    expect(document.getElementById('mobile-menu')!.className).toMatch(/\bmd:hidden\b/)
    expect(screen.getByRole('navigation', { name: 'Main' }).className).toMatch(/\bhidden\b.*\bmd:flex\b/) // the row along the top is the other way round
  })
})
