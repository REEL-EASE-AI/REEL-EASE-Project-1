import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { AppHeader, MobileBell, TopBar } from '../../src/components/layout/TopBar'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'

const assistant = vi.hoisted(() => ({ open: vi.fn(), close: vi.fn(), isOpen: false }))
vi.mock('../../src/features/ai-assistant/AssistantProvider', () => ({ useAssistantUi: () => assistant }))

/** A screen this wide counts as a desktop; anything else is a phone or tablet. */
function screenIs(desktop: boolean) {
  window.matchMedia = ((query: string) => ({
    media: query,
    matches: desktop && query.includes('min-width: 1024px'),
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
}

function Where() { return <p data-testid="where">{useLocation().pathname}</p> }

async function show(path = '/app', setup?: (userId: string) => Promise<unknown>) {
  localStorage.clear()
  const me = await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
  await setup?.(me.id)
  const lists = (await backend.data(me.id).load()).lists
  const target = path === 'LIST' ? `/app/tasks/${lists.find((l) => l.name === 'Website launch')!.id}` : path
  render(
    <MemoryRouter initialEntries={[target]}>
      <AuthProvider><DataProvider><AppHeader /><TopBar /><Where /></DataProvider></AuthProvider>
    </MemoryRouter>,
  )
  return me
}

beforeEach(() => { assistant.open.mockClear(); screenIs(true) })
afterEach(() => cleanup())

describe('the top bar on a desktop screen', () => {
  it('has the logo and the page you are on on the left, and search, help, notifications and your account on the right', async () => {
    await show('/app')
    expect(await screen.findByRole('link', { name: 'Taskflo home' })).toBeInTheDocument()
    const crumbs = screen.getByRole('navigation', { name: 'You are here' })
    expect(within(crumbs).getByText('Dashboard')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('textbox', { name: 'Search tasks and lists' })).toHaveAttribute('placeholder', 'Search...')
    expect(screen.getByRole('textbox', { name: 'Search tasks and lists' }).parentElement!.querySelector('kbd')).toBeNull() // no key hint drawn in the box
    expect(screen.queryByText(/Ctrl|⌘/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Help' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Notifications/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Your account' })).toBeInTheDocument()
  })

  it('names the page, and goes one level deeper inside a list', async () => {
    await show('LIST')
    const crumbs = await screen.findByRole('navigation', { name: 'You are here' })
    await waitFor(() => expect(within(crumbs).getByText('Website launch')).toHaveAttribute('aria-current', 'page'))
    expect(within(crumbs).getByRole('link', { name: 'My Tasks' })).toHaveAttribute('href', '/app/tasks')
    cleanup()
    await show('/app/settings', (id) => backend.data(id).saveSettings({ username: 'sandra_m' }))
    // The settings page says Settings, whatever the person's username or name is.
    const here = await within(await screen.findByRole('navigation', { name: 'You are here' })).findByText('Settings')
    expect(here).toHaveAttribute('aria-current', 'page')
    expect(within(screen.getByRole('navigation', { name: 'You are here' })).queryByText(/sandra_m|Demo user/)).not.toBeInTheDocument()
  })

  it('goes one level deeper in ORA\'s own settings pages, which are not about the person: Settings / ORA settings', async () => {
    for (const path of ['/app/settings/ora', '/app/settings/ora/voice', '/app/settings/ora/responses']) {
      await show(path)
      const crumbs = await screen.findByRole('navigation', { name: 'You are here' })
      expect(within(crumbs).getByText('ORA settings')).toHaveAttribute('aria-current', 'page')
      expect(within(crumbs).getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/app/settings') // and Settings leads back
      cleanup()
    }
  })

  it('jumps to the search with the / key from anywhere, finds a list, and opens it with Enter', async () => {
    const user = userEvent.setup()
    await show('/app')
    const box = await screen.findByRole('textbox', { name: 'Search tasks and lists' })
    expect(box).not.toHaveFocus()
    expect(box).toHaveAttribute('aria-keyshortcuts', '/')
    await user.keyboard('{Control>}k{/Control}')
    expect(box).not.toHaveFocus() // Ctrl+K is no longer the key
    await user.keyboard('/')
    expect(box).toHaveFocus()
    expect(box).toHaveValue('') // the / itself is not typed into the box
    await user.keyboard('website')
    expect(await screen.findByRole('option', { name: /Website launch/ })).toBeInTheDocument()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(screen.getByTestId('where').textContent).toMatch(/^\/app\/tasks\//))
    expect(box).toHaveValue('')
    expect(box).not.toHaveFocus()
  })

  it('leaves a / alone while typing in a field, with Ctrl or ⌘ held, or behind a pop-up card', async () => {
    const user = userEvent.setup()
    await show('/app')
    const box = await screen.findByRole('textbox', { name: 'Search tasks and lists' })
    await user.click(box)
    await user.keyboard('a/b')
    expect(box).toHaveValue('a/b') // typed as it is
    await user.keyboard('{Escape}')
    expect(box).not.toHaveFocus()
    await user.keyboard('{Control>}/{/Control}')
    expect(box).not.toHaveFocus()
    const card = document.body.appendChild(document.createElement('div'))
    card.setAttribute('aria-modal', 'true')
    await user.keyboard('/')
    expect(box).not.toHaveFocus()
    card.remove()
    await user.keyboard('/')
    expect(box).toHaveFocus()
  })

  it('says so when nothing matches', async () => {
    const user = userEvent.setup()
    await show('/app')
    await user.type(await screen.findByRole('textbox', { name: 'Search tasks and lists' }), 'zzzzqq')
    expect(await screen.findByText('No matches')).toBeInTheDocument()
  })

  it('the help button opens the Help & Support panel, not the chat', async () => {
    const user = userEvent.setup()
    await show('/app')
    await user.click(await screen.findByRole('button', { name: 'Help' }))
    expect(screen.getByRole('dialog', { name: 'Help & Support' })).toBeInTheDocument()
    expect(assistant.open).not.toHaveBeenCalled()
  })

  it('the picture opens a menu: who you are, your pages, light or dark, and Log out', async () => {
    const user = userEvent.setup()
    await show('/app')
    await user.click(await screen.findByRole('button', { name: 'Your account' }))
    const menu = screen.getByRole('menu', { name: 'Your account' })
    expect(await within(menu).findByText('Demo user')).toBeInTheDocument() // their name, and under it their email
    expect(within(menu).getByText(DEMO_EMAIL)).toBeInTheDocument()
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['My profile', 'ORA', 'Return to web', expect.stringMatching(/^TimezoneAuto \(/), 'Log out'])
    expect(within(menu).getByRole('menuitem', { name: 'ORA' })).not.toHaveAttribute('href') // it opens the chat (tested with the menu), it is not a link
    expect(within(menu).getByRole('group', { name: 'Theme' })).toBeInTheDocument()
    expect(within(menu).getAllByRole('menuitemradio').map((r) => r.textContent)).toEqual(['System', 'Dark', 'Light'])
    expect(menu).not.toHaveTextContent(/upgrade|pro\b|plan/i)
    expect(within(menu).queryByRole('menuitem', { name: /terms/i })).not.toBeInTheDocument()
    await user.click(within(menu).getByRole('menuitem', { name: 'My profile' }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/app/settings'))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('has a Return to web row, a link to the landing page, that closes the menu', async () => {
    const user = userEvent.setup()
    await show('/app/settings')
    await user.click(await screen.findByRole('button', { name: 'Your account' }))
    const row = within(screen.getByRole('menu', { name: 'Your account' })).getByRole('menuitem', { name: 'Return to web' })
    expect(row).toHaveAttribute('href', '/')
    await user.click(row)
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('names the person in the menu by their username when they have one', async () => {
    const user = userEvent.setup()
    await show('/app', (id) => backend.data(id).saveSettings({ username: 'sandra_m' }))
    await user.click(await screen.findByRole('button', { name: 'Your account' }))
    expect(await within(screen.getByRole('menu')).findByText('sandra_m')).toBeInTheDocument()
  })

  it('switches light and dark from the menu, marks the one in use, and keeps the menu open to try the others', async () => {
    const user = userEvent.setup()
    await show('/app')
    await user.click(await screen.findByRole('button', { name: 'Your account' }))
    const menu = screen.getByRole('menu')
    await user.click(within(menu).getByRole('menuitemradio', { name: 'Dark' }))
    expect(document.documentElement).toHaveClass('dark')
    expect(within(menu).getByRole('menuitemradio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true')
    expect(within(menu).getByRole('menuitemradio', { name: 'Light' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('menu')).toBeInTheDocument() // still open
    await user.click(within(menu).getByRole('menuitemradio', { name: 'Light' }))
    expect(document.documentElement).not.toHaveClass('dark')
    expect(localStorage.getItem('taskflow.theme')).toBe('light')
  })

  it('Log out ends the session and goes to the log-in page; Escape just closes the menu', async () => {
    const user = userEvent.setup()
    await show('/app')
    await user.click(await screen.findByRole('button', { name: 'Your account' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Your account' }))
    await user.click(screen.getByRole('menuitem', { name: 'Log out' }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/login'))
    expect(await backend.auth.getUser()).toBeNull()
  })

  it('builds one search and one bell, not a hidden second set for phones', async () => {
    await show('/app')
    await screen.findByRole('textbox', { name: 'Search tasks and lists' })
    expect(screen.getAllByRole('textbox')).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: /^Notifications/ })).toHaveLength(1)
  })
})

describe('the top bar on a phone or tablet', () => {
  it('is a floating, long search with Help in front of it, and has no desktop bar', async () => {
    screenIs(false)
    await show('/app')
    const search = await screen.findByRole('textbox', { name: 'Search tasks and lists' })
    expect(search).toHaveAttribute('placeholder', 'Find your task or list')
    expect(search).toHaveClass('w-full', 'h-12', 'shadow-[0_1px_4px_-1px_rgb(var(--ink)/0.04)]') // long, tall and floating (only a faint shadow, no bar behind it)
    const help = screen.getByRole('button', { name: 'Help' })
    expect(help.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy() // Help is close to the search, in front of it
    expect(screen.getAllByRole('button', { name: 'Help' })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Your account' })).not.toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'You are here' })).not.toBeInTheDocument()
  })

  it('has no fill behind the search or Help in the dark theme (an outline only), and keeps it in the light one', async () => {
    screenIs(false)
    await show('/app')
    const search = await screen.findByRole('textbox', { name: 'Search tasks and lists' })
    const help = screen.getByRole('button', { name: 'Help' })
    for (const el of [search, help]) {
      expect(el).toHaveClass('bg-card', 'dark:bg-transparent') // the fill is there, and the dark theme takes it away
      expect(el).toHaveClass('border', 'border-line') // the outline stays
    }
    expect(help).toHaveClass('dark:hover:bg-raised') // it still answers a finger or the pointer
  })

  it('does not hold the bell any more: it is up in the small header, beside the picture', async () => {
    screenIs(false)
    await show('/app')
    await screen.findByRole('textbox', { name: 'Search tasks and lists' })
    expect(screen.queryByRole('button', { name: /^Notifications/ })).not.toBeInTheDocument()
    cleanup()
    localStorage.clear()
    await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    render(<MemoryRouter><AuthProvider><DataProvider><MobileBell /></DataProvider></AuthProvider></MemoryRouter>)
    expect(await screen.findAllByRole('button', { name: /^Notifications/ })).toHaveLength(1)
  })

  it('has no fill behind the bell in the dark theme (an outline only) in the small header and in the desktop top bar, and keeps it in the light one', async () => {
    localStorage.clear()
    await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    screenIs(false)
    render(<MemoryRouter><AuthProvider><DataProvider><MobileBell /></DataProvider></AuthProvider></MemoryRouter>)
    const phone = (await screen.findAllByRole('button', { name: /^Notifications/ }))[0]
    expect(phone).toHaveClass('bg-card', 'dark:bg-transparent') // the fill is there, and the dark theme takes it away
    expect(phone).toHaveClass('border', 'border-line') // the outline stays
    expect(phone).toHaveClass('dark:hover:bg-raised') // it still answers a finger or the pointer
    cleanup()
    screenIs(true)
    render(<MemoryRouter><AuthProvider><DataProvider><AppHeader /></DataProvider></AuthProvider></MemoryRouter>)
    const desk = (await screen.findAllByRole('button', { name: /^Notifications/ }))[0]
    expect(desk).toHaveClass('bg-card', 'dark:bg-transparent', 'dark:hover:bg-raised') // the same on the desktop's glass bar
    const bar = desk.closest('header')!
    expect(within(bar).getByRole('button', { name: 'Help' })).toHaveClass('bg-card', 'dark:bg-transparent', 'dark:hover:bg-raised')
    expect(within(bar).getByRole('textbox', { name: 'Search tasks and lists' })).toHaveClass('bg-card', 'dark:bg-transparent')
  })

  it('builds the small-header bell on a phone only: a desktop has its bell in the top bar', async () => {
    screenIs(true)
    localStorage.clear()
    await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    render(<MemoryRouter><AuthProvider><DataProvider><MobileBell /></DataProvider></AuthProvider></MemoryRouter>)
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByRole('button', { name: /^Notifications/ })).not.toBeInTheDocument()
  })
})

describe('what the buttons in the glass top bar open', () => {
  /** Fixed to the screen from inside glass is fixed to the glass instead (its backdrop filter becomes the frame), so the panel is left with the bar's height. */
  const fixedInsideGlass = (el: Element) => {
    let fixed = false
    for (let p: Element | null = el; p; p = p.parentElement) {
      if (p.classList.contains('glass')) return fixed
      if (p.classList.contains('fixed')) fixed = true
    }
    return false
  }

  it('is never fixed to the screen from inside the glass: Feedback, Help, the bell and the account each show up, and none of them is left with no height', async () => {
    const user = userEvent.setup()
    await show()
    const bar = document.querySelector('header')!
    for (const name of ['Feedback', 'Help', /^Notifications/, 'Your account'] as const) {
      await user.click(within(bar).getByRole('button', { name }))
      const opened = [...document.querySelectorAll('[role="dialog"], [role="menu"]')]
      expect(opened.length, String(name)).toBeGreaterThan(0)
      for (const el of opened) expect(fixedInsideGlass(el), `${String(name)}: ${el.getAttribute('aria-label')}`).toBe(false)
      await user.keyboard('{Escape}')
    }
  })
})
