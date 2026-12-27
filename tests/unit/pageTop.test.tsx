import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { AppShell } from '../../src/components/layout/AppShell'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'

const assistant = vi.hoisted(() => ({ open: vi.fn(), close: vi.fn(), isOpen: false }))
vi.mock('../../src/features/ai-assistant/AssistantProvider', () => ({ useAssistantUi: () => assistant }))

/**
 * One element scrolls the page area from one screen to the next, so a screen opened from the bottom of another used to open halfway
 * down (ORA settings, from the bottom of Settings). Every screen opens at its top.
 */

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    media: query, matches: query.includes('min-width: 1024px'), addEventListener: () => {}, removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
})
afterEach(() => cleanup())

/** Gives the scrolling area a scroll position that can be set and read, as a browser has. */
function scrollable(el: HTMLElement) {
  const state = { top: 0 }
  Object.defineProperty(el, 'scrollTop', { configurable: true, get: () => state.top, set: (v: number) => { state.top = v } })
  return state
}

async function show() {
  localStorage.clear()
  await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
  const { container } = render(
    <MemoryRouter initialEntries={['/app/settings']}>
      <AuthProvider><DataProvider>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/app/settings" element={<Link to="/app/settings/ora/voice">Open ORA settings</Link>} />
            <Route path="/app/settings/ora/:section" element={<Link to="/app/settings/ora/responses">Responses section</Link>} />
          </Route>
        </Routes>
      </DataProvider></AuthProvider>
    </MemoryRouter>,
  )
  await screen.findByRole('link', { name: 'Open ORA settings' }, { timeout: 4000 })
  const main = container.querySelector('main')!
  return { main, scroll: scrollable(main), user: userEvent.setup() }
}

describe('a screen opens at its top', () => {
  it('starts ORA settings at the top, although Settings was scrolled to the bottom', async () => {
    const { scroll, user } = await show()
    scroll.top = 640 // the bottom of Settings, where the ORA card is
    await user.click(screen.getByRole('link', { name: 'Open ORA settings' }))
    await screen.findByRole('link', { name: 'Responses section' })
    expect(scroll.top).toBe(0)
  })

  it('starts each section of ORA settings at the top too', async () => {
    const { scroll, user } = await show()
    await user.click(screen.getByRole('link', { name: 'Open ORA settings' }))
    scroll.top = 480
    await user.click(await screen.findByRole('link', { name: 'Responses section' }))
    expect(scroll.top).toBe(0)
  })
})
