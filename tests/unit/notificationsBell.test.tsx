import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { NotificationsBell } from '../../src/components/layout/NotificationsBell'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'

// The bell only needs to know how to open the assistant; the assistant itself is not part of this.
vi.mock('../../src/features/ai-assistant/AssistantProvider', () => ({ useAssistantUi: () => ({ open: vi.fn(), close: vi.fn(), isOpen: false }) }))

async function signedInWith(overdue: number) {
  localStorage.clear()
  await backend.auth.register('bell@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('bell@example.com', peekDemoCode('bell@example.com')!, '')
  const data = backend.data(me.id)
  const list = await data.createList('Work')
  const past = new Date(Date.now() - 3 * 86_400_000).toISOString()
  for (let i = 0; i < overdue; i++) await data.createTask({ list_id: list.id, text: `Late task ${i + 1}`, due_at: past, priority: null })
  render(<MemoryRouter><AuthProvider><DataProvider><NotificationsBell /></DataProvider></AuthProvider></MemoryRouter>)
}

afterEach(() => cleanup())

describe('notifications bell', () => {
  it('shows no badge when there is nothing to look at', async () => {
    await signedInWith(0)
    const bell = await screen.findByRole('button', { name: 'Notifications' })
    expect(bell).toHaveTextContent('')
  })

  it('shows how many things need a look, as a number on the bell', async () => {
    await signedInWith(3)
    const bell = await screen.findByRole('button', { name: 'Notifications, 3 to look at' }, { timeout: 4000 })
    expect(bell).toHaveTextContent('3')
  })

  it('keeps the number after the card has been opened, until the things are dealt with', async () => {
    const user = userEvent.setup()
    await signedInWith(2)
    const bell = await screen.findByRole('button', { name: 'Notifications, 2 to look at' }, { timeout: 4000 })
    await user.click(bell)
    expect(await screen.findByRole('dialog', { name: 'Notifications' })).toBeInTheDocument()
    expect(screen.queryByText('Notification settings')).not.toBeInTheDocument() // nothing under the list
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Notifications' })).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Notifications, 2 to look at' })).toHaveTextContent('2')
  })

  it('caps the number at 9+', async () => {
    await signedInWith(12)
    const bell = await screen.findByRole('button', { name: 'Notifications, 12 to look at' }, { timeout: 4000 })
    expect(bell).toHaveTextContent('9+')
  })
})
