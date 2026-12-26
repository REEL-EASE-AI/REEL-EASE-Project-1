import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { SidePanel } from '../../src/features/dashboard/SidePanel'
import { panelTasks, tickedAt } from '../../src/features/dashboard/todayTasks'
import { setTimeZone } from '../../src/lib/dates'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'
import type { Task } from '../../src/types'

/**
 * The Your Tasks panel (the first tab of the day panel). Every open task must show here, whatever its date: one added without a due date (how most tasks are added),
 * and one Taskflo AI (ORA) gave a day for tomorrow or later. The panel once listed only dated tasks, and later only those due today,
 * and said "Nothing due today" over a full task list.
 */

const NOW = new Date('2026-12-18T10:00:00.000Z')
const task = (id: string, extra: Partial<Task> = {}): Task => ({
  id, list_id: 'l1', text: `Task ${id}`, is_completed: false, due_at: null, completed_at: null, priority: null, created_at: '2026-12-01T00:00:00.000Z', ...extra,
} as Task)

beforeEach(() => { setTimeZone('UTC'); tickedAt.clear() })
afterEach(() => { cleanup(); setTimeZone(''); vi.useRealTimers(); vi.restoreAllMocks() })

describe('which tasks the panel lists', () => {
  it('lists every open task: overdue, today, later days and no date, soonest first with no date last', () => {
    const list = panelTasks([
      task('none'),
      task('far', { due_at: '2027-03-01T09:00:00.000Z' }),
      task('today', { due_at: '2026-12-18T15:00:00.000Z' }),
      task('late', { due_at: '2026-12-17T12:00:00.000Z' }),
      task('tomorrow', { due_at: '2026-12-19T09:00:00.000Z' }),
    ], NOW)
    expect(list.map((t) => t.id)).toEqual(['late', 'today', 'tomorrow', 'far', 'none'])
  })

  it('keeps a task for a minute after it is ticked off, and not after', () => {
    const justDone = task('just', { is_completed: true, completed_at: '2026-12-18T09:59:30.000Z' })
    const longAgo = task('old', { is_completed: true, completed_at: '2026-12-18T08:00:00.000Z' })
    expect(panelTasks([justDone, longAgo], NOW).map((t) => t.id)).toEqual(['just'])
  })

  it('leaves out a finished task for good after its minute, however far off its date was', () => {
    const done = task('f', { due_at: '2026-12-25T09:00:00.000Z', is_completed: true, completed_at: '2026-12-18T08:00:00.000Z' })
    expect(panelTasks([done], NOW)).toHaveLength(0)
  })

  it('does not depend on the time zone: a task the day after tomorrow in one is listed in every other', () => {
    const t = task('x', { due_at: '2026-12-19T00:30:00.000Z' })
    const now = new Date('2026-12-18T20:00:00.000Z')
    expect(panelTasks([t], now).map((x) => x.id)).toEqual(['x'])
    setTimeZone('Pacific/Auckland')
    expect(panelTasks([t], now).map((x) => x.id)).toEqual(['x'])
  })
})

async function panelFor(make: (data: ReturnType<typeof backend.data>, listId: string) => Promise<void>) {
  localStorage.clear()
  await backend.auth.register('today@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('today@example.com', peekDemoCode('today@example.com')!, '')
  const data = backend.data(me.id)
  await make(data, (await data.createList('Inbox')).id)
  render(<MemoryRouter><AuthProvider><DataProvider><SidePanel /></DataProvider></AuthProvider></MemoryRouter>)
}

describe('the Your Tasks panel', () => {
  it('is the first tab, named Your Tasks, with no heading or date line of its own above the tasks', async () => {
    await panelFor(async (data, list) => { await data.createTask({ list_id: list, text: 'Some task' }) })
    expect(await screen.findByText('Some task', {}, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Your Tasks' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
    expect(screen.queryByText(new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date()))).not.toBeInTheDocument()
    expect(screen.queryByText(/Today's Task/)).not.toBeInTheDocument()
  })

  it('shows a task added without a due date, and counts it', async () => {
    await panelFor(async (data, list) => { await data.createTask({ list_id: list, text: 'Buy bread' }) })
    expect(await screen.findByText('Buy bread', {}, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.getByText('No time set')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'All' })).toBeInTheDocument() // the filter has words only, no numbers
    expect(screen.getByRole('button', { name: 'List' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Closed' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^(Task|Open)/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/Nothing due today/)).not.toBeInTheDocument()
  })

  it('has three equal columns of words, no numbers, and one blue container behind the chosen word that slides to the one you click', async () => {
    await panelFor(async (data, list) => { await data.createTask({ list_id: list, text: 'Buy bread' }) })
    await screen.findByText('Buy bread', {}, { timeout: 4000 })
    const group = screen.getByRole('group', { name: 'Filter' })
    const pill = screen.getByTestId('filter-pill')
    expect(group).toHaveClass('grid', 'grid-cols-3') // the three words share the width equally, none of them crowded to one side
    expect([...group.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['All', 'List', 'Closed']) // words only
    expect(group.textContent).not.toMatch(/\d/)
    expect(group.querySelectorAll('[data-testid="filter-pill"]')).toHaveLength(1) // one container for all three
    expect(pill).toHaveClass('bg-accent', 'rounded-full', 'w-[calc((100%-0.5rem)/3)]') // one column wide
    expect(pill).toHaveAttribute('aria-hidden', 'true')
    expect(pill.style.transform).toBe('translateX(0%)')
    expect(screen.getByRole('button', { name: 'All' })).toHaveClass('text-white')
    await userEvent.click(screen.getByRole('button', { name: 'List' }))
    expect(pill.style.transform).toBe('translateX(100%)') // it moved to the second column
    expect(screen.getByRole('button', { name: 'All' })).not.toHaveClass('text-white')
    expect(screen.getByRole('button', { name: 'List' })).toHaveClass('text-white')
    await userEvent.click(screen.getByRole('button', { name: 'Closed' }))
    expect(pill.style.transform).toBe('translateX(200%)') // and to the third
    await waitFor(() => expect(pill).toHaveClass('transition-transform')) // it slides, it does not jump (once the panel has been shown)
  })

  it('shows the lists you have when you click List, each leading to its own page', async () => {
    await panelFor(async (data, list) => {
      await data.createList('Groceries')
      await data.createTask({ list_id: list, text: 'Buy bread' })
      await data.createTask({ list_id: list, text: 'Call mum' })
    })
    await screen.findByText('Buy bread', {}, { timeout: 4000 })
    await userEvent.click(screen.getByRole('button', { name: 'List' }))
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText('Buy bread')).not.toBeInTheDocument() // the day's tasks give way to the lists
    const inbox = screen.getByRole('link', { name: /Inbox/ })
    expect(within(inbox).getByText('2 Activities')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Groceries/ })).toHaveTextContent('0 Activities')
    expect(inbox.getAttribute('href')).toMatch(/^\/app\/tasks\/.+/)
    await userEvent.click(screen.getByRole('button', { name: 'All' })) // and All brings the tasks back
    expect(screen.getByText('Buy bread')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Groceries/ })).not.toBeInTheDocument()
  })

  it('says so when there are no lists', async () => {
    localStorage.clear()
    await backend.auth.register('nolists@example.com', 'correct-horse-1', true)
    await backend.auth.confirmEmail('nolists@example.com', peekDemoCode('nolists@example.com')!, '')
    render(<MemoryRouter><AuthProvider><DataProvider><SidePanel /></DataProvider></AuthProvider></MemoryRouter>)
    await userEvent.click(await screen.findByRole('button', { name: 'List' }, { timeout: 4000 }))
    expect(screen.getByText('You have no lists yet.')).toBeInTheDocument()
  })

  it('shows a task due on a later day, such as one Taskflo AI (ORA) set for another date, and counts it', async () => {
    await panelFor(async (data, list) => {
      await data.createTask({ list_id: list, text: 'Later one', due_at: '2099-06-01T09:00:00.000Z' })
      await data.createTask({ list_id: list, text: 'No date one' })
    })
    expect(await screen.findByText('Later one', {}, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.getByText('No date one')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'All' })).toBeInTheDocument()
    expect(screen.queryByText(/Nothing due today/)).not.toBeInTheDocument()
    expect(screen.queryByText(/^Overdue/)).not.toBeInTheDocument() // a later day is not late
  })

  it('keeps its own invitation when the person has no open tasks at all', async () => {
    await panelFor(async () => {})
    expect(await screen.findByText('No open tasks. Use New Task to add something.', {}, { timeout: 4000 })).toBeInTheDocument()
  })

  it('marks a task overdue by itself when its time passes while the page is left open', async () => {
    const due = new Date()
    due.setUTCDate(due.getUTCDate() + 2)
    due.setUTCHours(12, 0, 0, 0) // noon, two days from now, in UTC: on a later day in any case
    // Only the clock and the once-a-minute look are faked (from the start, so the page's own timer is the faked one), and the page can still load what it needs.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    await panelFor(async (data, list) => {
      await data.saveSettings({ preferences: { timeZone: 'UTC' } })
      await data.createTask({ list_id: list, text: 'Day after tomorrow', due_at: due.toISOString() })
    })
    await screen.findByText('Day after tomorrow', {}, { timeout: 4000 }) // listed from the start, not late yet
    expect(screen.queryByText(/^Overdue/)).not.toBeInTheDocument()
    vi.setSystemTime(new Date(due.getTime() + 3_600_000)) // the clock moves on, an hour past its time
    await act(async () => { vi.advanceTimersByTime(60_000) })
    await waitFor(() => expect(screen.getByText(/^Overdue/)).toBeInTheDocument())
  })
})
