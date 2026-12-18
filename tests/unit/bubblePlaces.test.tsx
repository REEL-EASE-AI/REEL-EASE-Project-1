import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { AccountMenu } from '../../src/components/layout/AccountMenu'
import { AssistantProvider } from '../../src/features/ai-assistant/AssistantProvider'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'

/** The ORA button and chat belong to the signed-in app: not the landing page, the Terms or the sign-in pages. */

beforeEach(() => {
  window.matchMedia = ((q: string) => ({ media: q, matches: q.includes('min-width'), addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
  Element.prototype.scrollTo = (() => {}) as typeof Element.prototype.scrollTo
  Element.prototype.setPointerCapture = () => {}
  Element.prototype.releasePointerCapture = () => {}
  Element.prototype.hasPointerCapture = () => false
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} unobserve() {} })
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('no model server here'))))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

async function at(path: string) {
  localStorage.clear()
  sessionStorage.clear()
  await backend.auth.register('places@example.com', 'correct-horse-1', true)
  await backend.auth.confirmEmail('places@example.com', peekDemoCode('places@example.com')!, '')
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider><DataProvider><AssistantProvider>
        <Link to="/">Home</Link><Link to="/app/tasks">Tasks</Link><AccountMenu />
      </AssistantProvider></DataProvider></AuthProvider>
    </MemoryRouter>,
  )
  await screen.findByRole('button', { name: 'Your account' }, { timeout: 4000 })
  return userEvent.setup()
}
const button = () => screen.queryByRole('button', { name: /ORA chat/ })

describe('where the ORA button is', () => {
  it.each(['/app', '/app/tasks', '/app/settings/ora/voice'])('is there on %s, in the app', async (path) => {
    await at(path)
    await waitFor(() => expect(button()).toBeInTheDocument())
  })

  it.each(['/', '/terms', '/login'])('is not there on %s, and neither is the chat', async (path) => {
    await at(path)
    await new Promise((r) => setTimeout(r, 100))
    expect(button()).not.toBeInTheDocument()
    expect(document.querySelector('[aria-label="ORA chat"]')).toBeNull()
  })

  it('goes away, with the chat closed, when the person leaves the app for the home page, and is back in the app', async () => {
    const user = await at('/app/tasks')
    await user.click(await screen.findByRole('button', { name: 'Open ORA chat' }))
    expect(await screen.findByRole('dialog', { name: 'ORA chat' })).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Home' }))
    await waitFor(() => expect(button()).not.toBeInTheDocument())
    expect(document.querySelector('[aria-label="ORA chat"]')).toBeNull()
    await user.click(screen.getByRole('link', { name: 'Tasks' }))
    expect(await screen.findByRole('button', { name: 'Open ORA chat' })).toBeInTheDocument() // back, and closed
    expect(screen.queryByRole('dialog', { name: 'ORA chat' })).not.toBeInTheDocument()
  })
})

describe('the account menu', () => {
  it('has no icon beside Log out', async () => {
    const user = await at('/app')
    await user.click(screen.getByRole('button', { name: 'Your account' }))
    const logout = await screen.findByRole('menuitem', { name: 'Log out' })
    expect(logout.querySelector('svg')).toBeNull()
  })
})
