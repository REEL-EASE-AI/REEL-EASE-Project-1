import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { SidePanel } from '../../src/features/dashboard/SidePanel'
import { TasksPage } from '../../src/features/tasks/TasksPage'
import { setTimeZone } from '../../src/lib/dates'
import { backend } from '../../src/services'
import { setDateTime } from './dateTimeHelpers'
import { peekDemoCode } from '../../src/services/demoService'

/**
 * A task can carry a reminder: a time to be told about it, set where the task is made or edited. It is kept as a reminder linked to the
 * task, so it goes off like any other, goes when the task goes, and shows under the task's date.
 */

async function account() {
  localStorage.clear()
  sessionStorage.clear()
  await backend.auth.register('remind@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('remind@example.com', peekDemoCode('remind@example.com')!, '')
  const data = backend.data(me.id)
  const list = await data.createList('Inbox')
  const rent = await data.createTask({ list_id: list.id, text: 'Pay rent' })
  return { me, data, list, rent }
}
const remindersOf = async (data: ReturnType<typeof backend.data>) => (await data.load()).reminders

beforeEach(() => setTimeZone('UTC'))
afterEach(() => { cleanup(); setTimeZone('') })

async function openEdit(name: string) {
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: `Edit ${name}` }, { timeout: 4000 }))
  return user
}

describe('a reminder on a task, from the task list', () => {
  const page = () => render(<MemoryRouter initialEntries={['/app/tasks']}><AuthProvider><DataProvider><TasksPage /></DataProvider></AuthProvider></MemoryRouter>)

  it('is set with Remind me in Edit, kept as a reminder for that task worded as the task, and shown under its date', async () => {
    const { data, rent } = await account()
    page()
    const user = await openEdit('Pay rent')
    await setDateTime(user, screen.getByLabelText('Remind me'), '2027-03-01T09:30')
    expect(screen.getByLabelText('Remind me')).toHaveTextContent(/Mar.*09:30$/) // the box shows what was picked
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => expect(await remindersOf(data)).toEqual([expect.objectContaining({ task_id: rent.id, title: 'Pay rent', remind_at: '2027-03-01T09:30:00.000Z', status: 'pending' })]))
    const shown = await screen.findAllByText(/9:30/)
    expect(shown.length).toBeGreaterThan(0)
    expect(screen.getAllByText('Reminder', { exact: false, selector: '.sr-only' }).length).toBeGreaterThan(0)
    expect(screen.queryByLabelText('Remind me')).not.toBeInTheDocument() // the form closed
  })

  it('shows the time it was set to when Edit is opened again, then moves it, and removes it when it is cleared', async () => {
    const { data, rent } = await account()
    await data.createReminder({ title: 'Pay rent', remind_at: '2027-03-01T09:30:00.000Z', task_id: rent.id })
    page()
    let user = await openEdit('Pay rent')
    expect(screen.getByLabelText('Remind me')).toHaveTextContent(/Mar.*09:30$/)
    await setDateTime(user, screen.getByLabelText('Remind me'), '2027-03-02T18:00')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => expect((await remindersOf(data)).map((r) => r.remind_at)).toEqual(['2027-03-02T18:00:00.000Z'])) // moved, not added to

    user = await openEdit('Pay rent')
    await setDateTime(user, screen.getByLabelText('Remind me'), '')
    expect(screen.getByLabelText('Remind me')).toHaveTextContent('Not set')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => expect(await remindersOf(data)).toEqual([]))
    expect(screen.queryByText(/6:00/)).not.toBeInTheDocument()
  })

  it('rewords the reminder when the task is renamed', async () => {
    const { data, rent } = await account()
    await data.createReminder({ title: 'Pay rent', remind_at: '2027-03-01T09:30:00.000Z', task_id: rent.id })
    page()
    const user = await openEdit('Pay rent')
    const text = screen.getByLabelText('Task')
    await user.clear(text)
    await user.type(text, 'Pay the rent')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => expect((await remindersOf(data)).map((r) => r.title)).toEqual(['Pay the rent']))
  })

  it('refuses a time that has passed, saving nothing of the edit, until a time to come is chosen', async () => {
    const { data } = await account()
    page()
    const user = await openEdit('Pay rent')
    const text = screen.getByLabelText('Task')
    await user.clear(text)
    await user.type(text, 'Pay the rent')
    await setDateTime(user, screen.getByLabelText('Remind me'), '2020-01-01T09:00')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Choose a reminder time that has not passed yet')).toBeInTheDocument()
    expect(screen.getByLabelText('Remind me')).toHaveAttribute('aria-invalid', 'true')
    expect((await data.load()).tasks.map((t) => t.text)).toEqual(['Pay rent']) // the rename was not saved either
    expect(await remindersOf(data)).toEqual([])
    await setDateTime(user, screen.getByLabelText('Remind me'), '2027-03-01T09:30')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => expect((await data.load()).tasks.map((t) => t.text)).toEqual(['Pay the rent']))
    expect(await remindersOf(data)).toHaveLength(1)
  })

  it('shows no reminder once the task is done, and the reminder goes with a deleted task', async () => {
    const { data, rent } = await account()
    await data.createReminder({ title: 'Pay rent', remind_at: '2027-03-01T09:30:00.000Z', task_id: rent.id })
    page()
    const user = userEvent.setup()
    expect((await screen.findAllByText(/9:30/)).length).toBeGreaterThan(0)
    await user.click(screen.getByRole('checkbox', { name: 'Complete Pay rent' }))
    await waitFor(() => expect(screen.queryByText(/9:30/)).not.toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Delete Pay rent' }))
    await user.click(await screen.findByRole('button', { name: 'Delete task' }))
    await waitFor(async () => expect(await remindersOf(data)).toEqual([]))
  })
})

describe('a reminder on a task, from New Task on the dashboard', () => {
  const panel = () => render(<MemoryRouter><AuthProvider><DataProvider><SidePanel /></DataProvider></AuthProvider></MemoryRouter>)
  const open = async () => {
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'New Task' }, { timeout: 4000 }))
    const dialog = await screen.findByRole('dialog', { name: 'New task' })
    await user.type(within(dialog).getByLabelText('Task'), 'Book the dentist')
    return { user, dialog }
  }

  it('adds the task and its reminder together', async () => {
    const { data } = await account()
    panel()
    const { user, dialog } = await open()
    await setDateTime(user, within(dialog).getByLabelText('Remind me'), '2027-03-01T08:15')
    await user.click(within(dialog).getByRole('button', { name: 'Add task' }))
    await waitFor(async () => expect((await data.load()).tasks.map((t) => t.text)).toContain('Book the dentist'))
    const snap = await data.load()
    const made = snap.tasks.find((t) => t.text === 'Book the dentist')!
    expect(snap.reminders).toEqual([expect.objectContaining({ task_id: made.id, title: 'Book the dentist', remind_at: '2027-03-01T08:15:00.000Z' })])
  })

  it('adds only the task when no reminder is asked for, and adds nothing when the time has passed', async () => {
    const { data } = await account()
    panel()
    const { user, dialog } = await open()
    await setDateTime(user, within(dialog).getByLabelText('Remind me'), '2020-01-01T09:00')
    await user.click(within(dialog).getByRole('button', { name: 'Add task' }))
    expect(await within(dialog).findByText('Choose a reminder time that has not passed yet')).toBeInTheDocument()
    expect((await data.load()).tasks.map((t) => t.text)).toEqual(['Pay rent']) // nothing half-made
    await setDateTime(user, within(dialog).getByLabelText('Remind me'), '')
    await user.click(within(dialog).getByRole('button', { name: 'Add task' }))
    await waitFor(async () => expect((await data.load()).tasks.map((t) => t.text).sort()).toEqual(['Book the dentist', 'Pay rent']))
    expect(await remindersOf(data)).toEqual([])
  })
})
