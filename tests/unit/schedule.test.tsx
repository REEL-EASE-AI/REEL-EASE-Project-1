import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { SchedulePage } from '../../src/features/schedule/SchedulePage'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'

async function setup() {
  localStorage.clear()
  const me = await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
  render(<MemoryRouter><AuthProvider><DataProvider><SchedulePage /></DataProvider></AuthProvider></MemoryRouter>)
  await screen.findByRole('heading', { name: 'My Schedule' }, { timeout: 4000 })
  return me
}

afterEach(() => cleanup())

describe('deleting from the schedule', () => {
  it('deletes a reminder from its day card, and it is really gone from storage', async () => {
    const user = userEvent.setup()
    const me = await setup()
    // the demo data has a task and a reminder with this same title, so pick the row that is the reminder
    const reminderRows = () => screen.queryAllByText('Finish the pricing page copy').map((el) => el.closest('li')!).filter((li) => /· Reminder/.test(li.textContent ?? ''))
    await waitFor(() => expect(reminderRows()).toHaveLength(1))
    await user.click(within(reminderRows()[0]).getByRole('button', { name: 'Remove Finish the pricing page copy' }))
    await waitFor(() => expect(reminderRows()).toHaveLength(0))
    const saved = await backend.data(me.id).load()
    expect(saved.reminders.some((r) => r.title === 'Finish the pricing page copy')).toBe(false)
    expect(saved.tasks.some((t) => /pricing page copy/i.test(t.text))).toBe(true) // the task itself is untouched
  })

  it('still deletes an appointment', async () => {
    const user = userEvent.setup()
    const me = await setup()
    const row = (await screen.findByText('Dentist')).closest('li')!
    await user.click(within(row).getByRole('button', { name: 'Remove Dentist' }))
    await waitFor(() => expect(screen.queryByText('Dentist')).not.toBeInTheDocument())
    expect((await backend.data(me.id).load()).schedule.some((s) => s.title === 'Dentist')).toBe(false)
  })

  it('does not offer to delete a task from here: tasks are deleted from My Tasks', async () => {
    await setup()
    const dueToday = (await screen.findAllByText(/Task due/)).map((el) => el.closest('li')!)
    expect(dueToday.length).toBeGreaterThan(0)
    for (const row of dueToday) expect(within(row).queryByRole('button', { name: /Remove/ })).not.toBeInTheDocument()
  })
})
