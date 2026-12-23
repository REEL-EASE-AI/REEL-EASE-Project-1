import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { tickedAt } from '../../src/features/dashboard/todayTasks'
import { DONE_LISTED_MS, listedUntil } from '../../src/features/tasks/doneListing'
import { TasksPage } from '../../src/features/tasks/TasksPage'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'
import type { Task } from '../../src/types'

/**
 * A task that is ticked off stays in My Tasks for an hour and then leaves the list. It does not leave the Task history: that reads every
 * completed task from the data, so it holds each one from the moment it is ticked, and goes on holding it.
 */

const task = (extra: Partial<Task>): Task => ({ id: 't1', list_id: 'l1', text: 'x', is_completed: true, completed_at: null, due_at: null, priority: null, created_at: '2030-01-01T00:00:00.000Z', ...extra })

afterEach(() => { cleanup(); vi.useRealTimers(); tickedAt.clear() })

describe('how long a completed task is listed', () => {
  it('is an hour from when it was completed', () => {
    expect(DONE_LISTED_MS).toBe(3_600_000)
    expect(listedUntil(task({ completed_at: '2030-01-01T10:00:00.000Z' }))).toBe(Date.parse('2030-01-01T11:00:00.000Z'))
  })

  it('goes by the tick made in this browser first, then by what the server recorded, then by when the task was made', () => {
    tickedAt.set('t1', Date.parse('2030-01-01T12:00:00.000Z'))
    expect(listedUntil(task({ completed_at: '2030-01-01T10:00:00.000Z' }))).toBe(Date.parse('2030-01-01T13:00:00.000Z'))
    tickedAt.clear()
    expect(listedUntil(task({ completed_at: null, created_at: '2030-01-01T08:00:00.000Z' }))).toBe(Date.parse('2030-01-01T09:00:00.000Z'))
    expect(listedUntil(task({ completed_at: 'not a date' }))).toBe(DONE_LISTED_MS) // a damaged time counts as long ago, so the task is not kept
  })
})

describe('My Tasks and the history', () => {
  async function open() {
    localStorage.clear()
    await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    render(<MemoryRouter initialEntries={['/app/tasks']}><AuthProvider><DataProvider><TasksPage /></DataProvider></AuthProvider></MemoryRouter>)
    await screen.findByRole('heading', { name: 'My Tasks' }, { timeout: 4000 })
    await screen.findByText('Finish the pricing page copy')
  }

  it('does not list a task that was completed days ago, and the history still has it', async () => {
    const user = userEvent.setup()
    await open()
    expect(screen.queryByText('Write the launch announcement')).not.toBeInTheDocument()
    expect(screen.queryByText('Choose the final logo')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Task history' }))
    const dialog = screen.getByRole('dialog', { name: 'Task history' })
    await user.click(within(dialog).getByRole('button', { name: /^Completed / }))
    expect(within(dialog).getByText('Write the launch announcement')).toBeInTheDocument()
    expect(within(dialog).getByText('Choose the final logo')).toBeInTheDocument()
  })

  it('keeps a task that was just ticked, puts it in the history at once, and lets it go after an hour', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    await open()
    await user.click(screen.getByRole('checkbox', { name: 'Complete Review analytics setup' }))
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Reopen Review analytics setup' })).toBeChecked())

    // in the history right away (it is not waiting for the hour to pass)
    await user.click(screen.getByRole('button', { name: 'Task history' }))
    const dialog = screen.getByRole('dialog', { name: 'Task history' })
    await user.click(within(dialog).getByRole('button', { name: /^Completed / }))
    expect(within(dialog).getByText('Review analytics setup')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))

    // still in My Tasks just short of the hour ...
    await act(async () => { vi.advanceTimersByTime(DONE_LISTED_MS - 60_000) })
    expect(screen.getByRole('checkbox', { name: 'Reopen Review analytics setup' })).toBeInTheDocument()
    // ... and gone just after it, while the history still holds it
    await act(async () => { vi.advanceTimersByTime(120_000) })
    expect(screen.queryByText('Review analytics setup')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Task history' }))
    const again = screen.getByRole('dialog', { name: 'Task history' })
    await user.click(within(again).getByRole('button', { name: /^Completed / }))
    expect(within(again).getByText('Review analytics setup')).toBeInTheDocument()
  })

  it('forgets the tick when a task is opened again, so the next tick starts a new hour', async () => {
    const user = userEvent.setup()
    await open()
    await user.click(screen.getByRole('checkbox', { name: 'Complete Review analytics setup' }))
    await waitFor(() => expect(tickedAt.size).toBe(1))
    await user.click(await screen.findByRole('checkbox', { name: 'Reopen Review analytics setup' }))
    expect(await screen.findByRole('checkbox', { name: 'Complete Review analytics setup' })).not.toBeChecked()
    expect(tickedAt.size).toBe(0)
  })
})
