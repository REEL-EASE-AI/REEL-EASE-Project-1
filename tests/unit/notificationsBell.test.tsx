import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { NotificationsBell } from '../../src/components/layout/NotificationsBell'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'

// The bell only needs to know how to open the assistant; the assistant itself is not part of this.
vi.mock('../../src/features/ai-assistant/AssistantProvider', () => ({ useAssistantUi: () => ({ open: vi.fn(), close: vi.fn(), isOpen: false }) }))

async function signedInWith(overdue: number, soon = 0) {
  localStorage.clear()
  await backend.auth.register('bell@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('bell@example.com', peekDemoCode('bell@example.com')!, '')
  const data = backend.data(me.id)
  const list = await data.createList('Work')
  const past = new Date(Date.now() - 3 * 86_400_000).toISOString()
  for (let i = 0; i < overdue; i++) await data.createTask({ list_id: list.id, text: `Late task ${i + 1}`, due_at: past, priority: null })
  const later = new Date(Date.now() + 3 * 3_600_000).toISOString()
  for (let i = 0; i < soon; i++) await data.createTask({ list_id: list.id, text: `Soon task ${i + 1}`, due_at: later, priority: null })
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

  it('lists each thing with a plain dot (blue, red when overdue), not a round badge with a picture in it', async () => {
    const user = userEvent.setup()
    await signedInWith(1, 2)
    await user.click(await screen.findByRole('button', { name: 'Notifications, 3 to look at' }, { timeout: 4000 }))
    const rows = within(await screen.findByRole('dialog', { name: 'Notifications' })).getAllByRole('listitem')
    expect(rows).toHaveLength(3)
    for (const row of rows) expect(row.querySelector('svg')).toBeNull() // no picture
    const dots = rows.map((r) => r.querySelector('[data-dot]') as HTMLElement)
    expect(dots.map((d) => d.dataset.dot)).toEqual(['danger', 'accent', 'accent']) // overdue first, then what is due soon
    expect(dots[1]!.className).toMatch(/\bbg-accent\b/)
    expect(dots[1]!.className).toMatch(/\bh-2\b.*\bw-2\b|\bw-2\b.*\bh-2\b/)
    expect(dots[0]!.className).toMatch(/\bbg-danger\b/)
  })

  it('caps the number at 9+', async () => {
    await signedInWith(12)
    const bell = await screen.findByRole('button', { name: 'Notifications, 12 to look at' }, { timeout: 4000 })
    expect(bell).toHaveTextContent('9+')
  })
})
