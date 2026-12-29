import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { NotificationsBell } from '../../src/components/layout/NotificationsBell'
import { TasksPage } from '../../src/features/tasks/TasksPage'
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

  it('shows the number beside the card title as plain text, with no blue circle around it', async () => {
    const user = userEvent.setup()
    await signedInWith(2)
    await user.click(await screen.findByRole('button', { name: 'Notifications, 2 to look at' }, { timeout: 4000 }))
    const card = within(await screen.findByRole('dialog', { name: 'Notifications' }))
    const number = card.getByRole('heading', { name: 'Notifications' }).nextElementSibling as HTMLElement
    expect(number).toHaveTextContent('2')
    expect(number.className).not.toMatch(/bg-accent|rounded-full/)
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

function Where() {
  const loc = useLocation()
  return <p data-testid="where">{loc.pathname}|{(loc.state as { task?: string } | null)?.task ?? ''}</p>
}

/** A signed-in person with a list, and whatever the test puts in it; the bell is shown beside a line that says where the page is. */
async function bellWith(prepare: (data: ReturnType<typeof backend.data>, listId: string) => Promise<unknown>, beforeRender?: (userId: string, data: ReturnType<typeof backend.data>) => Promise<unknown>) {
  localStorage.clear()
  await backend.auth.register('bell2@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('bell2@example.com', peekDemoCode('bell2@example.com')!, '')
  const data = backend.data(me.id)
  const list = await data.createList('Work')
  await prepare(data, list.id)
  await beforeRender?.(me.id, data)
  const ui = () => <MemoryRouter initialEntries={['/app']}><AuthProvider><DataProvider><NotificationsBell /><Where /></DataProvider></AuthProvider></MemoryRouter>
  const view = render(ui())
  return { me, list, remount: () => { view.unmount(); render(ui()) } }
}
const past = () => new Date(Date.now() - 3 * 86_400_000).toISOString()
const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString()
const card = () => screen.findByRole('dialog', { name: 'Notifications' })

describe('reading notifications', () => {
  it('has Mark all as read: it reads everything at once and the number on the bell goes away', async () => {
    const user = userEvent.setup()
    await bellWith(async (d, l) => { for (let i = 1; i <= 5; i++) await d.createTask({ list_id: l, text: `Late ${i}`, due_at: past(), priority: null }) })
    await user.click(await screen.findByRole('button', { name: 'Notifications, 5 to look at' }, { timeout: 4000 }))
    const dialog = await card()
    await user.click(within(dialog).getByRole('button', { name: 'Mark all as read' }))
    expect(screen.getByRole('button', { name: 'Notifications' })).toHaveTextContent('') // no badge
    expect(within(dialog).queryByRole('button', { name: 'Mark all as read' })).not.toBeInTheDocument() // nothing left to read
    const rows = within(dialog).getAllByRole('listitem')
    expect(rows).toHaveLength(5) // they stay in the card, quieter
    for (const row of rows) expect(within(row).getByRole('button')).toHaveAttribute('data-read', 'true')
    expect(rows[0]!.querySelector('[data-dot]')!.className).not.toMatch(/bg-danger|bg-accent/)
  })

  it('shows Mark all as read as a double tick, not as words, in the top corner of the card', async () => {
    const user = userEvent.setup()
    await bellWith(async (d, l) => { await d.createTask({ list_id: l, text: 'Late one', due_at: past(), priority: null }) })
    await user.click(await screen.findByRole('button', { name: 'Notifications, 1 to look at' }, { timeout: 4000 }))
    const dialog = await card()
    const tick = within(dialog).getByRole('button', { name: 'Mark all as read' })
    expect(tick).toHaveTextContent('') // no words on it
    expect(tick).toHaveAttribute('title', 'Mark all as read') // the words are for a screen reader and the tooltip
    expect(tick.querySelector('svg')).toHaveClass('pixel-check-check', 'tick-draw') // two ticks, drawn when they appear
    expect(tick.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    // in the header row, on the right, after the title
    const header = within(dialog).getByRole('heading', { name: 'Notifications' }).closest('div')!.parentElement!
    expect(header.lastElementChild).toBe(tick)
    expect(dialog.textContent).not.toMatch(/Mark all as read/)
  })

  it('does not read anything just by opening the card, and the Mark all as read button is there while something is unread', async () => {
    const user = userEvent.setup()
    await bellWith(async (d, l) => { await d.createTask({ list_id: l, text: 'Late one', due_at: past(), priority: null }) })
    await user.click(await screen.findByRole('button', { name: 'Notifications, 1 to look at' }, { timeout: 4000 }))
    expect(within(await card()).getByRole('button', { name: 'Mark all as read' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Notifications, 1 to look at' })).toBeInTheDocument()
  })

  it('takes one off the number for each one that is read: 5 becomes 4 when one is pressed', async () => {
    const user = userEvent.setup()
    await bellWith(async (d, l) => { for (let i = 1; i <= 5; i++) await d.createTask({ list_id: l, text: `Late ${i}`, due_at: past(), priority: null }) })
    await user.click(await screen.findByRole('button', { name: 'Notifications, 5 to look at' }, { timeout: 4000 }))
    await user.click(within(await card()).getByRole('button', { name: /Late 1/ }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Notifications' })).not.toBeInTheDocument()) // it goes to the task and the card closes
    expect(screen.getByRole('button', { name: 'Notifications, 4 to look at' })).toHaveTextContent('4')
    // open it again: the one that was read is quiet and last, the four others are still unread
    await user.click(screen.getByRole('button', { name: 'Notifications, 4 to look at' }))
    const rows = within(await card()).getAllByRole('listitem')
    expect(rows.map((r) => within(r).getByRole('button').getAttribute('data-read'))).toEqual(['false', 'false', 'false', 'false', 'true'])
    expect(within(rows[4]!).getByRole('button')).toHaveTextContent('Late 1')
  })

  it('keeps what was read as read, for that person, when the page is opened again', async () => {
    const user = userEvent.setup()
    const { remount } = await bellWith(async (d, l) => { for (let i = 1; i <= 3; i++) await d.createTask({ list_id: l, text: `Late ${i}`, due_at: past(), priority: null }) })
    await user.click(await screen.findByRole('button', { name: 'Notifications, 3 to look at' }, { timeout: 4000 }))
    await user.click(within(await card()).getByRole('button', { name: /Late 2/ }))
    expect(screen.getByRole('button', { name: 'Notifications, 2 to look at' })).toBeInTheDocument()
    remount()
    expect(await screen.findByRole('button', { name: 'Notifications, 2 to look at' }, { timeout: 4000 })).toBeInTheDocument()
  })

  it('forgets a read notification once it is no longer one, so the saved list does not grow', async () => {
    const user = userEvent.setup()
    const { me } = await bellWith(async (d, l) => { await d.createTask({ list_id: l, text: 'Late once', due_at: past(), priority: null }) })
    await user.click(await screen.findByRole('button', { name: 'Notifications, 1 to look at' }, { timeout: 4000 }))
    await user.click(within(await card()).getByRole('button', { name: 'Mark all as read' }))
    expect(Object.keys(JSON.parse(localStorage.getItem(`taskflo.notifications-read.${me.id}`)!))).toHaveLength(1)
    const { saveRead } = await import('../../src/lib/notificationsRead')
    saveRead(me.id, new Map([['o-gone', 1], ['r-gone', 2]]), ['o-other'])
    expect(JSON.parse(localStorage.getItem(`taskflo.notifications-read.${me.id}`)!)).toEqual({})
  })

  it('shows what is unread before what is read, so the unread never hide under "and more"', async () => {
    const user = userEvent.setup()
    await bellWith(async (d, l) => { for (let i = 1; i <= 8; i++) await d.createTask({ list_id: l, text: `Late ${i}`, due_at: past(), priority: null }) })
    await user.click(await screen.findByRole('button', { name: 'Notifications, 8 to look at' }, { timeout: 4000 }))
    await user.click(within(await card()).getByRole('button', { name: /Late 1/ })) // the first one is read, and it goes to the end
    await user.click(screen.getByRole('button', { name: 'Notifications, 7 to look at' }))
    const dialog = await card()
    const names = within(dialog).getAllByRole('listitem').map((r) => r.textContent ?? '')
    expect(names.some((t) => /Late 1/.test(t))).toBe(false) // seven unread fill the six places; the read one is under "and more"
    expect(within(dialog).getByText('and 2 more')).toBeInTheDocument()
  })
})

describe('where a notification goes', () => {
  it('opens the task for a task reminder, in its list, and not the schedule', async () => {
    const user = userEvent.setup()
    const { list } = await bellWith(async (d, l) => {
      const t = await d.createTask({ list_id: l, text: 'Ring the plumber', due_at: inHours(6), priority: null })
      await d.createReminder({ title: 'Ring the plumber', remind_at: inHours(1), task_id: t.id })
    })
    await user.click(await screen.findByRole('button', { name: 'Notifications, 1 to look at' }, { timeout: 4000 }))
    const dialog = await card()
    expect(within(dialog).getByText(/^Reminder/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: /Ring the plumber/ }))
    const where = screen.getByTestId('where').textContent!
    expect(where.startsWith(`/app/tasks/${list.id}|`)).toBe(true)
    expect(where).not.toMatch(/schedule/)
    const taskId = (await backend.data((await backend.auth.getUser())!.id).load()).tasks.find((t) => t.text === 'Ring the plumber')!.id
    expect(where.endsWith(`|${taskId}`)).toBe(true) // and says which task
  })

  it('opens the task for an overdue or due-soon task too, and the schedule only for an event', async () => {
    const user = userEvent.setup()
    await bellWith(async (d, l) => {
      await d.createTask({ list_id: l, text: 'Late job', due_at: past(), priority: null })
      await d.createScheduleItem({ title: 'Dentist', kind: 'appointment', starts_at: inHours(2), ends_at: inHours(3), source: 'user' })
    })
    await user.click(await screen.findByRole('button', { name: 'Notifications, 2 to look at' }, { timeout: 4000 }))
    await user.click(within(await card()).getByRole('button', { name: /Late job/ }))
    expect(screen.getByTestId('where').textContent).toMatch(/^\/app\/tasks\/[^|]+\|.+/)
    await user.click(screen.getByRole('button', { name: 'Notifications, 1 to look at' }))
    await user.click(within(await card()).getByRole('button', { name: /Dentist/ }))
    expect(screen.getByTestId('where').textContent).toBe('/app/schedule|')
  })

  it('only reads a reminder that is not for a task: it goes nowhere and the card stays open', async () => {
    const user = userEvent.setup()
    await bellWith(async (d) => { await d.createReminder({ title: 'Call the bank', remind_at: inHours(1) }) })
    await user.click(await screen.findByRole('button', { name: 'Notifications, 1 to look at' }, { timeout: 4000 }))
    await user.click(within(await card()).getByRole('button', { name: /Call the bank/ }))
    expect(screen.getByTestId('where').textContent).toBe('/app|') // still where it was
    expect(screen.getByRole('dialog', { name: 'Notifications' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Notifications' })).toHaveTextContent('') // and it is read
  })

  it('has My Tasks scroll to that task and mark it for a moment, and no other', async () => {
    const scrolled = vi.fn()
    Element.prototype.scrollIntoView = scrolled
    localStorage.clear()
    const me = await backend.auth.login('demo@taskflow.test', 'TaskFlow-demo-1')
    const all = await backend.data(me.id).load()
    const task = all.tasks.find((t) => !t.is_completed)!
    render(
      <MemoryRouter initialEntries={[{ pathname: `/app/tasks/${task.list_id}`, state: { task: task.id } }]}>
        <AuthProvider><DataProvider><TasksPage /></DataProvider></AuthProvider>
      </MemoryRouter>,
    )
    const row = (await screen.findByText(task.text, {}, { timeout: 4000 })).closest('tr')!
    await waitFor(() => expect(row).toHaveAttribute('data-focused', 'true'))
    expect(scrolled).toHaveBeenCalledTimes(1)
    expect(document.querySelectorAll('tr[data-focused]')).toHaveLength(1)
    await waitFor(() => expect(row).not.toHaveAttribute('data-focused'), { timeout: 4000 }) // and it fades after a moment
  })
})

describe('how long a read notification stays in the card', () => {
  const HOUR = 3_600_000
  const DAY = 24 * HOUR
  const key = (userId: string) => `taskflo.notifications-read.${userId}`
  const three = async (d: ReturnType<typeof backend.data>, l: string) => { for (const n of ['Alpha', 'Bravo', 'Charlie']) await d.createTask({ list_id: l, text: n, due_at: past(), priority: null }) }
  /** Marks the task called `name` as read `ago` ms ago, in what is saved for this person. */
  const readAgo = (marks: Record<string, number>) => async (userId: string, data: ReturnType<typeof backend.data>) => {
    const tasks = (await data.load()).tasks
    localStorage.setItem(key(userId), JSON.stringify(Object.fromEntries(Object.entries(marks).map(([name, ago]) => [`o-${tasks.find((t) => t.text === name)!.id}`, Date.now() - ago]))))
  }

  it('keeps it for a day after it was read, then leaves it out: 23 hours 59 minutes is in, 24 hours 1 minute is out', async () => {
    const user = userEvent.setup()
    await bellWith(three, readAgo({ Alpha: DAY - 60_000, Bravo: DAY + 60_000 }))
    const bell = await screen.findByRole('button', { name: 'Notifications, 1 to look at' }, { timeout: 4000 }) // only Charlie is unread
    await user.click(bell)
    const rows = within(await card()).getAllByRole('listitem').map((r) => ({ text: r.textContent ?? '', read: within(r).getByRole('button').getAttribute('data-read') }))
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ read: 'false' })
    expect(rows[0]!.text).toMatch(/Charlie/)
    expect(rows[1]).toMatchObject({ read: 'true' })
    expect(rows[1]!.text).toMatch(/Alpha/) // read almost a day ago: still there, quiet
    expect(rows.some((r) => /Bravo/.test(r.text))).toBe(false) // read more than a day ago: gone from the card
  })

  it('does not bring back, as unread, one that has left the card after its day', async () => {
    await bellWith(three, readAgo({ Alpha: 2 * DAY, Bravo: 3 * DAY, Charlie: 5 * DAY }))
    const bell = await screen.findByRole('button', { name: 'Notifications' }, { timeout: 4000 })
    expect(bell).toHaveTextContent('') // all three were read long ago: no number
    await userEvent.setup().click(bell)
    expect(within(await card()).getByText('You are all caught up')).toBeInTheDocument()
    expect(within(await card()).queryByRole('button', { name: 'Mark all as read' })).not.toBeInTheDocument()
  })

  it('counts the day from when it was read, not from when it appeared, and a read one keeps its own time when all are marked', async () => {
    const user = userEvent.setup()
    const { me } = await bellWith(three, readAgo({ Alpha: 20 * HOUR }))
    await user.click(await screen.findByRole('button', { name: 'Notifications, 2 to look at' }, { timeout: 4000 }))
    const before = JSON.parse(localStorage.getItem(key(me.id))!) as Record<string, number>
    const [alphaKey] = Object.keys(before)
    await user.click(within(await card()).getByRole('button', { name: 'Mark all as read' }))
    const after = JSON.parse(localStorage.getItem(key(me.id))!) as Record<string, number>
    expect(Object.keys(after)).toHaveLength(3)
    expect(after[alphaKey!]).toBe(before[alphaKey!]) // read 20 hours ago, and that is still when it was read
    const fresh = Object.entries(after).filter(([k]) => k !== alphaKey).map(([, t]) => t)
    for (const t of fresh) expect(Date.now() - t).toBeLessThan(10_000) // the other two were read just now
  })

  it('reads what an earlier version saved (only the names) as read from now, so it stays a day', async () => {
    const user = userEvent.setup()
    await bellWith(three, async (userId, data) => {
      const a = (await data.load()).tasks.find((t) => t.text === 'Alpha')!
      localStorage.setItem(key(userId), JSON.stringify([`o-${a.id}`]))
    })
    await user.click(await screen.findByRole('button', { name: 'Notifications, 2 to look at' }, { timeout: 4000 }))
    const rows = within(await card()).getAllByRole('listitem')
    expect(rows).toHaveLength(3)
    expect(rows.filter((r) => within(r).getByRole('button').getAttribute('data-read') === 'true')).toHaveLength(1)
  })
})
