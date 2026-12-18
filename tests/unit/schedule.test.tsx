import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { SchedulePage } from '../../src/features/schedule/SchedulePage'
import { loadDeleted } from '../../src/features/tasks/taskHistory'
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

describe('the schedule page', () => {
  it('has no week range line under its heading', async () => {
    await setup()
    expect(screen.getByRole('heading', { name: 'My Schedule' }).parentElement!.children).toHaveLength(1)
  })
})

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

  it('puts a delete icon on every entry of a day card, the tasks due included', async () => {
    await setup()
    await screen.findAllByText(/Task due/)
    const rows = screen.getAllByRole('listitem').filter((li) => / · (Appointment|Time block|Task due|Reminder)/.test(li.textContent ?? ''))
    expect(rows.some((li) => /· Task due/.test(li.textContent ?? ''))).toBe(true)
    for (const row of rows) expect(within(row).getByRole('button', { name: /^(Remove|Delete) / })).toBeInTheDocument()
  })

  it('asks before it deletes a task due that day, deletes it for good, and puts it in the task history', async () => {
    const user = userEvent.setup()
    const me = await setup()
    const row = (await screen.findAllByText(/Task due/))[0].closest('li')!
    const title = row.querySelector('span.block')!.textContent!
    const before = (await backend.data(me.id).load()).tasks.length
    await user.click(within(row).getByRole('button', { name: `Delete ${title}` }))
    const dialog = screen.getByRole('dialog', { name: 'Delete this task?' })
    expect(dialog).toHaveTextContent(`“${title}” will be removed for good.`)
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog', { name: 'Delete this task?' })).not.toBeInTheDocument()
    expect((await backend.data(me.id).load()).tasks).toHaveLength(before) // Cancel deletes nothing
    expect(loadDeleted(me.id)).toEqual([])

    await user.click(within(row).getByRole('button', { name: `Delete ${title}` }))
    await user.click(within(screen.getByRole('dialog', { name: 'Delete this task?' })).getByRole('button', { name: 'Delete task' }))
    await waitFor(async () => expect((await backend.data(me.id).load()).tasks).toHaveLength(before - 1))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Delete this task?' })).not.toBeInTheDocument())
    expect(loadDeleted(me.id).map((d) => d.text)).toEqual([title])
  })
})
