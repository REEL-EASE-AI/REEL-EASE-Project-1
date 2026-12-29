import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { buildGrid, buildVisitDays, daysInLastMonths } from '../../src/features/productivity/series'
import { CHECKED_IN } from '../../src/features/productivity/useVisits'
import { SettingsPage } from '../../src/features/settings/SettingsPage'
import { dayKey } from '../../src/features/tasks/taskLog'
import { addDays } from '../../src/lib/dates'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'

vi.mock('../../src/lib/push', () => ({ ensurePush: vi.fn(async () => undefined), forgetPush: vi.fn(async () => undefined), pushSupported: () => false }))

beforeEach(() => { localStorage.clear(); sessionStorage.clear() })
afterEach(() => { cleanup(); delete (window as { matchMedia?: unknown }).matchMedia })

const ago = (days: number) => dayKey(addDays(new Date(), -days))

async function open(seed?: (data: ReturnType<typeof backend.data>) => Promise<void>) {
  await backend.auth.register('activity@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('activity@example.com', peekDemoCode('activity@example.com')!, '')
  const data = backend.data(me.id)
  await seed?.(data)
  render(<MemoryRouter><AuthProvider><DataProvider><SettingsPage /></DataProvider></AuthProvider></MemoryRouter>)
  await screen.findByRole('region', { name: 'Activity' }, { timeout: 4000 })
  return { me, data }
}
const squares = () => within(screen.getByRole('list', { name: /^Check-ins each day, for the last/ })).getAllByRole('listitem').filter((li) => li.hasAttribute('tabindex'))
const visit = async (data: ReturnType<typeof backend.data>, day: string, times: number) => { for (let i = 0; i < times; i++) await data.checkIn(day) }

describe('what the activity map counts', () => {
  it('counts the visits of each day, and leaves the tasks out of it', () => {
    const now = new Date('2026-12-29T12:00:00Z')
    const days = buildVisitDays(7, { '2026-12-29': 3, '2026-12-27': 1, '2026-01-01': 9 }, now)
    expect(days).toHaveLength(7)
    expect(days.map((d) => d.visits)).toEqual([0, 0, 0, 0, 1, 0, 3]) // 23 to 29 December
    for (const d of days) expect([d.added, d.completed, d.deleted]).toEqual([0, 0, 0])
    const grid = buildGrid(days, 'visits', now)
    expect(grid.max).toBe(3)
    expect(grid.weeks.flat().filter(Boolean).map((c) => c!.value)).toEqual([0, 0, 0, 0, 1, 0, 3])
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

  it('maps the last year of check-ins: a square for every day, today last, months along the top, no choice of what to count', async () => {
    await open()
    expect(squares()).toHaveLength(365)
    expect(squares().at(-1)).toHaveAccessibleName(/^Today: \d+ visits?$/)
    const card = screen.getByRole('region', { name: 'Activity' })
    expect(card.querySelectorAll('svg')).toHaveLength(0)
    expect(card.querySelectorAll('[role="radiogroup"]')).toHaveLength(0) // not Added, Completed or Deleted: the tasks do not colour it
    expect([...card.querySelectorAll('div.mb-2[aria-hidden="true"] > span')].length).toBeGreaterThanOrEqual(11) // a month name for each, give or take the edges
  })

  it('names Mon, Wed and Fri down the side, on the first, third and fifth rows', async () => {
    await open()
    const list = screen.getByRole('list', { name: /^Check-ins each day/ })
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
    const list = card.querySelector('ul[aria-label^="Check-ins"]')!
    expect(list.compareDocumentPosition(legend) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy() // under the grid
  })

  it('shades the days in the brand blue by the visits: the most is the full blue, the rest are paler, and no visit is plain', async () => {
    await open(async (data) => { await visit(data, ago(0), 4); await visit(data, ago(3), 2); await visit(data, ago(5), 1) })
    await screen.findByLabelText('Today: 4 visits', {}, { timeout: 4000 })
    const sq = squares()
    expect(sq.at(-1)!.className).toMatch(/(^| )bg-accent( |$)/)
    expect(sq.at(-4)).toHaveAccessibleName(/: 2 visits$/)
    expect(sq.at(-4)!.className).toMatch(/bg-accent\/\[0\.5\]/)
    expect(sq.at(-6)).toHaveAccessibleName(/: 1 visit$/) // one, not "1 visits"
    expect(sq.at(-6)!.className).toMatch(/bg-accent\/\[0\.28\]/)
    expect(sq.slice(0, -6).every((s) => /bg-ink\/\[0\.07\]/.test(s.className))).toBe(true)
    expect(sq.at(-2)!.className).toMatch(/bg-ink\/\[0\.07\]/)
  })

  it('does not look at the tasks at all: finishing or deleting one colours nothing', async () => {
    await open(async (data) => {
      const list = await data.createList('Garden')
      const a = await data.createTask({ list_id: list.id, text: 'Mow' })
      await data.updateTask(a.id, { is_completed: true })
    })
    expect(squares().at(-1)).toHaveAccessibleName('Today: 0 visits')
    expect(squares().every((s) => /bg-ink\/\[0\.07\]/.test(s.className))).toBe(true)
  })

  it('is the last six calendar months on a phone, the first of the oldest month to today, and still a year anywhere wider', async () => {
    expect(daysInLastMonths(6, new Date('2026-12-29T12:00:00Z'))).toBe(31 + 31 + 30 + 31 + 30 + 29) // 1 July to 29 December
    expect(daysInLastMonths(1, new Date('2026-12-29T12:00:00Z'))).toBe(29)
    expect(daysInLastMonths(6, new Date('2026-03-01T12:00:00Z'))).toBe(31 + 30 + 31 + 31 + 28 + 1) // 1 October to 1 March
    window.matchMedia = ((q: string) => ({ matches: q === '(max-width: 639px)', media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia
    await open()
    const list = screen.getByRole('list', { name: 'Check-ins each day, for the last 6 months' })
    const days = within(list).getAllByRole('listitem').filter((li) => li.hasAttribute('tabindex'))
    expect(days).toHaveLength(daysInLastMonths(6))
    expect(days.at(-1)).toHaveAccessibleName(/^Today: \d+ visits?$/)
    const card = screen.getByRole('region', { name: 'Activity' })
    expect([...card.querySelectorAll('div.mb-2[aria-hidden="true"] > span')].map((s) => s.textContent)).toHaveLength(6) // a name for each of the six months
  })

  it('follows a visit that is kept while it is open', async () => {
    const { data } = await open()
    expect(squares().at(-1)).toHaveAccessibleName('Today: 0 visits')
    await data.checkIn(ago(0))
    act(() => { window.dispatchEvent(new Event(CHECKED_IN)) })
    expect(await screen.findByLabelText('Today: 1 visit', {}, { timeout: 4000 })).toBeInTheDocument()
  })

  it('opens a day\'s date and visits when it is pointed at, tapped or reached by keyboard, and closes it again', async () => {
    const user = userEvent.setup()
    await open(async (data) => { await visit(data, ago(0), 3) })
    const last = (await screen.findByLabelText('Today: 3 visits', {}, { timeout: 4000 }))
    expect(last).toHaveAttribute('tabindex', '0')
    const tip = () => last.querySelector('[aria-hidden="true"]')
    expect(tip()).toBeNull() // nothing is drawn until it is asked for: a year of days stays light
    await user.hover(last)
    expect(tip()).toHaveTextContent(/^Today3 visits$/)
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
