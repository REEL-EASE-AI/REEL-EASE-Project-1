import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { buildActivityDays, buildGrid, daysInLastMonths, gradeOf, noteOf, type Day } from '../../src/features/productivity/series'
import { CHECKED_IN } from '../../src/features/productivity/useVisits'
import { SettingsPage } from '../../src/features/settings/SettingsPage'
import { dayKey, recordDeletions } from '../../src/features/tasks/taskLog'
import { addDays } from '../../src/lib/dates'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'

vi.mock('../../src/lib/push', () => ({ ensurePush: vi.fn(async () => undefined), forgetPush: vi.fn(async () => undefined), pushSupported: () => false }))

beforeEach(() => { localStorage.clear(); sessionStorage.clear() })
afterEach(() => { cleanup(); delete (window as { matchMedia?: unknown }).matchMedia })

const ago = (days: number) => dayKey(addDays(new Date(), -days))
const iso = (days: number) => addDays(new Date(), -days).toISOString()

async function open(seed?: (data: ReturnType<typeof backend.data>, userId: string) => Promise<void>) {
  await backend.auth.register('activity@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('activity@example.com', peekDemoCode('activity@example.com')!, '')
  const data = backend.data(me.id)
  await seed?.(data, me.id)
  render(<MemoryRouter><AuthProvider><DataProvider><SettingsPage /></DataProvider></AuthProvider></MemoryRouter>)
  await screen.findByRole('region', { name: 'Activity' }, { timeout: 12000 })
  return { me, data }
}
const squares = () => within(screen.getByRole('list', { name: /^Activity each day, for the last/ })).getAllByRole('listitem').filter((li) => li.hasAttribute('tabindex'))
const visit = async (data: ReturnType<typeof backend.data>, day: string, times: number) => { for (let i = 0; i < times; i++) await data.checkIn(day) }

describe('what the activity map counts', () => {
  const day = (visits: number, added = 0, completed = 0, deleted = 0): Day => ({ date: new Date('2026-12-29T12:00:00Z'), key: '2026-12-29', added, completed, deleted, visits })

  it('grades a day: not opened is empty, only opened is the first shade, and adding, completing and deleting tasks each make it one darker', () => {
    expect(gradeOf(day(0))).toBe(0)
    expect(gradeOf(day(1))).toBe(1)
    expect(gradeOf(day(9))).toBe(1) // opened nine times and did nothing: still the first
    expect(gradeOf(day(1, 4))).toBe(2) // added, however many
    expect(gradeOf(day(1, 0, 3))).toBe(2) // or completed
    expect(gradeOf(day(1, 2, 3))).toBe(3) // added and completed
    expect(gradeOf(day(1, 2, 3, 1))).toBe(4) // and deleted: all of it
    expect(gradeOf(day(1, 0, 0, 1))).toBe(2)
    expect(gradeOf(day(0, 1))).toBe(2) // a task was touched, so Taskflo was opened, even with no visit kept
  })

  it('says what a day was, in its own words', () => {
    expect(noteOf(day(0))).toBe('No activity')
    expect(noteOf(day(3))).toBe('Opened')
    expect(noteOf(day(1, 2, 1))).toBe('Opened, 2 added, 1 completed')
    expect(noteOf(day(0, 0, 0, 4))).toBe('Opened, 4 deleted')
  })

  it('puts the visits and the tasks of each day together, and grids them by grade', () => {
    const now = new Date('2026-12-29T12:00:00Z')
    const log = { deleted: { '2026-12-27': 1 }, made: { '2026-12-26': 1 }, done: {}, backfilled: true }
    const tasks = [{ created_at: '2026-12-29T09:00:00Z', completed_at: '2026-12-29T10:00:00Z' }]
    const days = buildActivityDays(7, tasks, log, { '2026-12-29': 3, '2026-12-27': 1, '2026-01-01': 9 }, now)
    expect(days).toHaveLength(7)
    expect(days.map((d) => d.visits)).toEqual([0, 0, 0, 0, 1, 0, 3]) // 23 to 29 December
    const grid = buildGrid(days, 'activity', now)
    expect(grid.weeks.flat().filter(Boolean).map((c) => c!.value)).toEqual([0, 0, 0, 2, 2, 0, 3]) // 26: added (deleted since), 27: opened and deleted one, 29: opened, added, completed
    expect(grid.weeks.flat().filter(Boolean).at(-1)!.note).toBe('Opened, 1 added, 1 completed')
  })

  it('keeps a visit for a day, adds to it, and gives back only the days asked for', async () => {
    await backend.auth.register('keeps@example.com', 'correct-horse-1', true)
    const me = await backend.auth.confirmEmail('keeps@example.com', peekDemoCode('keeps@example.com')!, '')
    const data = backend.data(me.id)
    expect(await data.loadCheckIns('2026-01-01')).toEqual({})
    await data.checkIn('2026-12-28')
    await data.checkIn('2026-12-28')
    await data.checkIn('2026-12-29')
    await data.checkIn('2025-06-01')
    expect(await data.loadCheckIns('2026-01-01')).toEqual({ '2026-12-28': 2, '2026-12-29': 1 })
    expect(await backend.data('someone-else').loadCheckIns('2020-01-01')).toEqual({}) // each person has their own
  })
})

describe('the activity map on the profile page', () => {
  it('is a card called Activity under the profile, before the ORA settings', async () => {
    await open()
    const card = screen.getByRole('region', { name: 'Activity' })
    expect(within(card).getByRole('heading', { name: 'Activity' })).toBeInTheDocument()
    const regions = [...document.querySelectorAll('section[aria-label]')].map((s) => s.getAttribute('aria-label'))
    expect(regions.indexOf('Activity')).toBeGreaterThan(-1)
    expect(regions.indexOf('Activity')).toBeLessThan(regions.findIndex((r) => /ORA/.test(r ?? '')))
    expect(card.className).toContain('card')
  })

  it('maps the last year of activity: a square for every day, today last, months along the top, no choice of what to count', async () => {
    await open()
    expect(squares()).toHaveLength(365)
    expect(squares().at(-1)).toHaveAccessibleName('Today: No activity')
    const card = screen.getByRole('region', { name: 'Activity' })
    expect(card.querySelectorAll('svg')).toHaveLength(0)
    expect(card.querySelectorAll('[role="radiogroup"]')).toHaveLength(0) // not Added, Completed or Deleted: all of them colour it together
    expect([...card.querySelectorAll('div.mb-2[aria-hidden="true"] > span')].length).toBeGreaterThanOrEqual(11) // a month name for each, give or take the edges
  })

  it('names Mon, Wed and Fri down the side, on the first, third and fifth rows', async () => {
    await open()
    const list = screen.getByRole('list', { name: /^Activity each day/ })
    const names = [...list.querySelectorAll(':scope > li[aria-hidden="true"]')].filter((li) => li.textContent)
    expect(names.map((li) => li.textContent)).toEqual(['Mon', 'Wed', 'Fri'])
    const all = [...list.querySelectorAll(':scope > li')]
    expect(all.slice(0, 7).map((li) => li.textContent)).toEqual(['Mon', '', 'Wed', '', 'Fri', '', '']) // the first column, a row each
    for (const li of all.slice(0, 7)) expect(li).toHaveAttribute('aria-hidden', 'true') // read out by the day's own words instead
  })

  it('ends with the key to the shades at the left, under the grid: Less, the five shades and More, and no other words or link', async () => {
    await open()
    const card = screen.getByRole('region', { name: 'Activity' })
    expect(within(card).queryByRole('link')).toBeNull() // no "Learn how we count check-ins"
    expect(card.textContent).not.toMatch(/Learn how/)
    const legend = [...card.querySelectorAll('div[aria-hidden="true"]')].find((d) => /Less/.test(d.textContent ?? '') && /More/.test(d.textContent ?? ''))!
    expect(legend.textContent).toBe('LessMore')
    const shades = [...legend.querySelectorAll('span.rounded-\\[3px\\]')]
    expect(shades).toHaveLength(5)
    expect(shades[0]!.className).toMatch(/bg-ink\/\[0\.07\]/)
    expect(shades[4]!.className).toMatch(/(^| )bg-accent( |$)/)
    expect(legend.className).not.toMatch(/ml-auto|justify-end/) // at the left edge of the grid, not pushed to the right
    const list = card.querySelector('ul[aria-label^="Activity"]')!
    expect(list.compareDocumentPosition(legend) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy() // under the grid
  })

  it('shades a day only opened as the first blue, and darker the more of adding, completing and deleting tasks was done on it', async () => {
    await open(async (data, id) => {
      await visit(data, ago(2), 5) // only opened, five times
      await visit(data, ago(4), 1); recordDeletions(id, [{ created_at: iso(4), completed_at: null }], new Date(iso(1))) // opened, added
      await visit(data, ago(6), 1); recordDeletions(id, [{ created_at: iso(6), completed_at: iso(6) }], new Date(iso(1))) // opened, added and completed
      await visit(data, ago(8), 1); recordDeletions(id, [{ created_at: iso(8), completed_at: iso(8) }], new Date(iso(8))) // all three
    })
    await screen.findByLabelText(/: Opened$/, {}, { timeout: 12000 }) // the visits are read after the page is drawn; the tasks are there at once
    const sq = squares()
    expect(sq.at(-3)).toHaveAccessibleName(/: Opened$/)
    expect(sq.at(-3)!.className).toMatch(/bg-accent\/\[0\.28\]/) // the first
    expect(sq.at(-5)).toHaveAccessibleName(/: Opened, 1 added$/)
    expect(sq.at(-5)!.className).toMatch(/bg-accent\/\[0\.5\]/)
    expect(sq.at(-7)).toHaveAccessibleName(/: Opened, 1 added, 1 completed$/)
    expect(sq.at(-7)!.className).toMatch(/bg-accent\/\[0\.75\]/)
    expect(sq.at(-9)).toHaveAccessibleName(/: Opened, 1 added, 1 completed, 1 deleted$/)
    expect(sq.at(-9)!.className).toMatch(/(^| )bg-accent( |$)/) // the darkest
    expect(sq.at(-2)!.className).toMatch(/bg-accent\/\[0\.5\]/) // yesterday: the task deleted then, with a visit
    expect(sq.at(-10)!.className).toMatch(/bg-ink\/\[0\.07\]/) // not opened: plain
  })

  it('counts the tasks of today as they are added, completed and deleted', async () => {
    await open(async (data, id) => {
      const list = await data.createList('Garden')
      const a = await data.createTask({ list_id: list.id, text: 'Mow' })
      await data.createTask({ list_id: list.id, text: 'Rake' })
      await data.updateTask(a.id, { is_completed: true })
      recordDeletions(id, [{ created_at: iso(0), completed_at: null }], new Date())
    })
    const today = await screen.findByLabelText('Today: Opened, 3 added, 1 completed, 1 deleted', {}, { timeout: 12000 }) // the deleted one was added today too
    expect(today.className).toMatch(/(^| )bg-accent( |$)/)
  })

  it('is the last six calendar months on a phone, the first of the oldest month to today, and still a year anywhere wider', async () => {
    expect(daysInLastMonths(6, new Date('2026-12-29T12:00:00Z'))).toBe(31 + 31 + 30 + 31 + 30 + 29) // 1 July to 29 December
    expect(daysInLastMonths(1, new Date('2026-12-29T12:00:00Z'))).toBe(29)
    expect(daysInLastMonths(6, new Date('2026-03-01T12:00:00Z'))).toBe(31 + 30 + 31 + 31 + 28 + 1) // 1 October to 1 March
    window.matchMedia = ((q: string) => ({ matches: q === '(max-width: 639px)', media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia
    await open()
    const list = screen.getByRole('list', { name: 'Activity each day, for the last 6 months' })
    const days = within(list).getAllByRole('listitem').filter((li) => li.hasAttribute('tabindex'))
    expect(days).toHaveLength(daysInLastMonths(6))
    expect(days.at(-1)).toHaveAccessibleName(/^Today: /)
    const card = screen.getByRole('region', { name: 'Activity' })
    expect([...card.querySelectorAll('div.mb-2[aria-hidden="true"] > span')].map((s) => s.textContent)).toHaveLength(6) // a name for each of the six months
  })

  it('follows a visit that is kept while it is open', async () => {
    const { data } = await open()
    expect(squares().at(-1)).toHaveAccessibleName('Today: No activity')
    await data.checkIn(ago(0))
    act(() => { window.dispatchEvent(new Event(CHECKED_IN)) })
    expect(await screen.findByLabelText('Today: Opened', {}, { timeout: 12000 })).toBeInTheDocument()
  })

  it('opens a day\'s date and what it says when it is pointed at, tapped or reached by keyboard, and closes it again', async () => {
    const user = userEvent.setup()
    await open(async (data) => { await visit(data, ago(0), 3) })
    const last = (await screen.findByLabelText('Today: Opened', {}, { timeout: 12000 }))
    expect(last).toHaveAttribute('tabindex', '0')
    const tip = () => last.querySelector('[aria-hidden="true"]')
    expect(tip()).toBeNull() // nothing is drawn until it is asked for: a year of days stays light
    await user.hover(last)
    expect(tip()).toHaveTextContent(/^TodayOpened$/)
    expect(tip()).toHaveClass('pointer-events-none') // the words never catch the pointer
    await user.unhover(last)
    expect(tip()).toBeNull()
    await user.click(last) // a tap focuses the day
    expect(last).toHaveFocus()
    expect(tip()).not.toBeNull()
    await user.tab()
    expect(tip()).toBeNull()
  })

  it('has only one tooltip open at a time', async () => {
    const user = userEvent.setup()
    await open()
    const [first, second] = [squares()[10]!, squares()[11]!]
    await user.hover(first)
    await user.hover(second)
    expect(document.querySelectorAll('li > span[aria-hidden="true"]')).toHaveLength(1)
    expect(second.querySelector('[aria-hidden="true"]')).not.toBeNull()
  })
})
