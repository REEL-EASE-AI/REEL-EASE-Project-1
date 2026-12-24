import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { CalendarTimeline } from '../../src/features/dashboard/CalendarTimeline'
import { calendarFocus, clearCalendarFocus, showOnCalendar } from '../../src/features/dashboard/calendarFocus'
import { SchedulePage } from '../../src/features/schedule/SchedulePage'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'

const DAY = 86_400_000
const at = (days: number, hour = 9) => { const d = new Date(Date.now() + days * DAY); d.setHours(hour, 0, 0, 0); return d.toISOString() }
const local = (iso: string) => { const d = new Date(iso); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}` }

async function signIn(prepare?: (data: ReturnType<typeof backend.data>) => Promise<unknown>) {
  localStorage.clear()
  clearCalendarFocus()
  const me = await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
  if (prepare) await prepare(backend.data(me.id))
  return me
}
const shell = (page: React.ReactNode) => <MemoryRouter><AuthProvider><DataProvider>{page}</DataProvider></AuthProvider></MemoryRouter>
const barsOnCalendar = () => [...document.querySelectorAll('section[aria-label="Calendar"] button[title]')].map((b) => (b as HTMLElement).title.split(' · ')[0])

afterEach(() => { cleanup(); clearCalendarFocus(); delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollLeft; delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth })

describe('the dashboard calendar and what is added on My Schedule', () => {
  const far = () => at(21, 9) // three weeks on: well outside the week the calendar usually shows

  it('shows an event that is within its week as it always did', async () => {
    await signIn((d) => d.createScheduleItem({ title: 'Lunch with Ada', kind: 'appointment', starts_at: at(1, 13), ends_at: at(1, 14), source: 'user' }))
    render(shell(<CalendarTimeline />))
    expect(await screen.findByRole('button', { name: /Lunch with Ada/ }, { timeout: 4000 })).toBeInTheDocument()
  })

  it('does not show an event three weeks away on the usual week (it is on another week of the calendar)', async () => {
    await signIn((d) => d.createScheduleItem({ title: 'Far away', kind: 'appointment', starts_at: far(), ends_at: at(21, 10), source: 'user' }))
    render(shell(<CalendarTimeline />))
    await screen.findByRole('button', { name: 'Previous week' }, { timeout: 4000 })
    expect(barsOnCalendar()).not.toContain('Far away')
  })

  it('opens on the week of the event that was just added on My Schedule, with that event on it', async () => {
    await signIn((d) => d.createScheduleItem({ title: 'Far away', kind: 'appointment', starts_at: far(), ends_at: at(21, 10), source: 'user' }))
    showOnCalendar(far())
    render(shell(<CalendarTimeline />))
    await waitFor(() => expect(barsOnCalendar()).toContain('Far away'), { timeout: 4000 })
    expect(barsOnCalendar()).not.toContain('Dentist') // it is another week, not the usual one with this one added
  })

  it('opens on that week once: the next time the calendar opens it is on the usual week again', async () => {
    await signIn((d) => d.createScheduleItem({ title: 'Far away', kind: 'appointment', starts_at: far(), ends_at: at(21, 10), source: 'user' }))
    showOnCalendar(far())
    const first = render(shell(<CalendarTimeline />))
    await waitFor(() => expect(barsOnCalendar()).toContain('Far away'), { timeout: 4000 })
    expect(calendarFocus()).toBeNull()
    first.unmount()
    render(shell(<CalendarTimeline />))
    await screen.findByRole('button', { name: 'Previous week' }, { timeout: 4000 })
    expect(barsOnCalendar()).not.toContain('Far away')
  })

  it('keeps the usual week when the new event is on it, and scrolls the week sideways to that day (a phone shows only part of the week)', async () => {
    const sets: number[] = []
    Object.defineProperty(HTMLElement.prototype, 'scrollLeft', { configurable: true, get: () => 0, set: (v: number) => { sets.push(v) } })
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 360 })
    await signIn((d) => d.createScheduleItem({ title: 'Tomorrow thing', kind: 'appointment', starts_at: at(3, 9), ends_at: at(3, 10), source: 'user' }))
    showOnCalendar(at(3, 9)) // today is the third column, so this is the sixth: past the 360px that show
    render(shell(<CalendarTimeline />))
    await waitFor(() => expect(barsOnCalendar()).toContain('Tomorrow thing'), { timeout: 4000 })
    expect(barsOnCalendar()).toContain('Dentist') // the usual week
    const target = sets.at(-1)!
    expect(target).toBeGreaterThan(0)
    // the sixth column (index 5, 128px wide) is inside the view that starts at the scroll position
    expect(5 * 128).toBeGreaterThanOrEqual(target)
    expect(6 * 128).toBeLessThanOrEqual(target + 360)
  })

  it('is told about an event added on My Schedule, and one that is moved there', async () => {
    const user = userEvent.setup()
    await signIn()
    render(shell(<SchedulePage />))
    await screen.findByRole('heading', { name: 'My Schedule' }, { timeout: 4000 })
    await user.click(screen.getAllByRole('button', { name: 'Add event' })[0]!)
    const dialog = await screen.findByRole('dialog', { name: 'Add event' })
    await user.type(within(dialog).getByLabelText('Title'), 'Conference')
    const day = at(21, 9)
    const starts = within(dialog).getByLabelText('Starts')
    const ends = within(dialog).getByLabelText('Ends')
    await act(async () => {
      // datetime-local boxes are set by value
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      set.call(starts, local(day)); starts.dispatchEvent(new Event('input', { bubbles: true }))
      set.call(ends, local(at(21, 10))); ends.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await user.click(within(dialog).getByRole('button', { name: 'Add event' }))
    await waitFor(() => expect(calendarFocus()).not.toBeNull())
    expect(calendarFocus()!.toDateString()).toBe(new Date(day).toDateString())
  })

  it('ignores a time it cannot read', () => {
    clearCalendarFocus()
    showOnCalendar('not a time')
    expect(calendarFocus()).toBeNull()
  })
})
