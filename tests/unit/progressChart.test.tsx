import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { buildBars, buildDays, buildGrid, levelOf, RANGES, YEAR } from '../../src/features/productivity/series'
import { ProductivityPage } from '../../src/features/productivity/ProductivityPage'
import { recordDeleted } from '../../src/features/tasks/taskHistory'
import { dayKey, ensureBackfilled, forgetDeletions, loadTaskLog, recordDeletions, TASK_LOG_CHANGED } from '../../src/features/tasks/taskLog'
import { TasksPage } from '../../src/features/tasks/TasksPage'
import { setTimeZone } from '../../src/lib/dates'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'

/**
 * The Progress chart: Added, Completed and Deleted for the last 7 days, 14 days or month. A deleted task is simply gone, so every task
 * that is deleted (done or not) is counted when it is deleted (on this device), by the day it was deleted, added and completed.
 */

const NOW = new Date('2026-12-24T15:00:00Z') // a Thursday
const EMPTY = { deleted: {}, made: {}, done: {}, backfilled: false }
beforeEach(() => { localStorage.clear(); setTimeZone('UTC') })
afterEach(() => { cleanup(); setTimeZone('') })

describe('the count of deleted tasks', () => {
  it('counts every deleted task by the day it was deleted, added and completed, whether it was done or not', () => {
    const n = recordDeletions('u1', [
      { created_at: '2026-12-20T09:00:00Z', completed_at: null },
      { created_at: '2026-12-20T18:00:00Z', completed_at: null },
      { created_at: '2026-12-01T09:00:00Z', completed_at: '2026-12-03T09:00:00Z' }, // done, and deleted all the same
    ], NOW)
    expect(n).toBe(3)
    expect(loadTaskLog('u1')).toEqual({ deleted: { '2026-12-24': 3 }, made: { '2026-12-20': 2, '2026-12-01': 1 }, done: { '2026-12-03': 1 }, backfilled: false })
    expect(recordDeletions('u1', [], NOW)).toBe(0)
  })

  it('belongs to one person, tells a chart that is open, and reads a damaged value as nothing', () => {
    let told = 0
    const on = () => { told++ }
    window.addEventListener(TASK_LOG_CHANGED, on)
    recordDeletions('u1', [{ created_at: '2026-12-23T09:00:00Z', completed_at: null }], NOW)
    window.removeEventListener(TASK_LOG_CHANGED, on)
    expect(told).toBe(1)
    expect(loadTaskLog('u2')).toEqual(EMPTY)
    localStorage.setItem('taskflow.task-log.u3', '{not json')
    expect(loadTaskLog('u3')).toEqual(EMPTY)
    localStorage.setItem('taskflow.task-log.u4', JSON.stringify({ deleted: { 'x': 3, '2026-12-01': -1, '2026-12-02': 'a', '2026-12-03': 2 }, made: 7 }))
    expect(loadTaskLog('u4')).toEqual({ ...EMPTY, deleted: { '2026-12-03': 2 } })
  })

  it('still reads what the first version kept as "cancelled": those are deleted tasks too', () => {
    localStorage.setItem('taskflow.task-log.u1', JSON.stringify({ cancelled: { '2026-12-22': 2 }, made: { '2026-12-20': 2 } }))
    expect(loadTaskLog('u1')).toEqual({ deleted: { '2026-12-22': 2 }, made: { '2026-12-20': 2 }, done: {}, backfilled: false })
  })

  it('is taken back when the deletion is: the task is a task again', () => {
    const task = { created_at: '2026-12-22T09:00:00Z', completed_at: '2026-12-23T09:00:00Z' }
    recordDeletions('u1', [task, task], NOW)
    forgetDeletions('u1', [task], NOW)
    expect(loadTaskLog('u1')).toEqual({ deleted: { '2026-12-24': 1 }, made: { '2026-12-22': 1 }, done: { '2026-12-23': 1 }, backfilled: false })
    forgetDeletions('u1', [task], NOW)
    forgetDeletions('u1', [task], NOW) // nothing left to take back: it stays at nothing, never below
    expect(loadTaskLog('u1')).toEqual(EMPTY)
    expect(localStorage.getItem('taskflow.task-log.u1')).toBeNull()
  })

  it('keeps every day, however long ago: nothing is dropped for being old', () => {
    recordDeletions('u1', [{ created_at: '2024-01-01T00:00:00Z', completed_at: '2024-01-01T12:00:00Z' }], new Date('2024-01-02T00:00:00Z'))
    expect(loadTaskLog('u1')).toEqual({ deleted: { '2024-01-02': 1 }, made: { '2024-01-01': 1 }, done: { '2024-01-01': 1 }, backfilled: false })
    recordDeletions('u1', [{ created_at: '2026-12-23T09:00:00Z', completed_at: null }])
    expect(loadTaskLog('u1').deleted[dayKey(new Date())]).toBe(1)
    expect(loadTaskLog('u1').deleted['2024-01-02']).toBe(1) // and the old day is still there
  })
})

describe('the deletions made before the counts were kept', () => {
  const gone = (id: string) => [{ id, text: `Task ${id}`, list: 'Garden' }]

  it('are read from this device\'s task history, once', () => {
    recordDeleted('u1', [...gone('a'), ...gone('b')], '2026-12-20T09:00:00Z')
    recordDeleted('u1', gone('c'), '2026-12-22T09:00:00Z')
    ensureBackfilled('u1')
    expect(loadTaskLog('u1')).toEqual({ deleted: { '2026-12-20': 2, '2026-12-22': 1 }, made: {}, done: {}, backfilled: true })
    recordDeleted('u1', gone('d'), '2026-12-23T09:00:00Z')
    ensureBackfilled('u1') // once: what is deleted from now on is counted as it happens
    expect(loadTaskLog('u1').deleted['2026-12-23']).toBeUndefined()
  })

  it('are not counted twice when a day already has them', () => {
    recordDeletions('u1', [{ created_at: '2026-12-23T09:00:00Z', completed_at: null }], NOW) // counted as it happened, and in the history too
    recordDeleted('u1', gone('a'), NOW.toISOString())
    recordDeleted('u1', gone('b'), '2026-12-22T09:00:00Z')
    ensureBackfilled('u1')
    expect(loadTaskLog('u1').deleted).toEqual({ '2026-12-24': 1, '2026-12-22': 1 })
  })

  it('leave an empty history as it is, and are still remembered as read', () => {
    ensureBackfilled('u1')
    expect(loadTaskLog('u1')).toEqual({ ...EMPTY, backfilled: true })
  })
})

describe('what the grid draws', () => {
  const task = (made: string, done: string | null = null) => ({ created_at: made, completed_at: done })
  const log = {
    deleted: { '2026-12-24': 2, '2026-12-22': 1, '2026-11-10': 4 },
    made: { '2026-12-20': 3, '2026-11-09': 4 },
    done: { '2026-12-21': 2, '2026-11-10': 1 },
    backfilled: false,
  }
  const tasks = [
    task('2026-12-24T08:00:00Z', '2026-12-24T09:00:00Z'), // added and completed today
    task('2026-12-24T10:00:00Z'),
    task('2026-12-23T08:00:00Z', '2026-12-24T12:00:00Z'),
    task('2026-12-20T08:00:00Z'),
    task('2026-11-30T23:30:00Z', '2026-12-01T00:30:00Z'),
  ]
  const byKey = (length: number) => new Map(buildDays(length, tasks, log, NOW).map((d) => [d.key, d]))

  it('has a day each for the length asked, in order, with today last: 7, 14 and 30 days for the bars, a year for the profile', () => {
    expect(YEAR).toBe(365)
    for (const n of [7, 14, 30, 91, 182, YEAR]) {
      const days = buildDays(n, tasks, log, NOW)
      expect(days, String(n)).toHaveLength(n)
      expect(days.at(-1)!.key).toBe('2026-12-24')
      expect(days.map((d) => d.key)).toEqual([...days.map((d) => d.key)].sort()) // one after another
      expect(new Set(days.map((d) => d.key)).size).toBe(n) // and none twice
    }
    expect(buildDays(30, tasks, log, NOW)[0]!.key).toBe('2026-11-25')
  })

  it('counts what was added, completed and deleted on each day, and a deleted task stays in Added and Completed', () => {
    const d = byKey(30)
    expect(d.get('2026-12-24')).toMatchObject({ added: 2, completed: 2, deleted: 2 })
    expect(d.get('2026-12-23')).toMatchObject({ added: 1, completed: 0, deleted: 0 })
    expect(d.get('2026-12-22')).toMatchObject({ added: 0, completed: 0, deleted: 1 }) // one deleted
    expect(d.get('2026-12-21')).toMatchObject({ added: 0, completed: 2, deleted: 0 }) // two completed that are deleted now: they were completed
    expect(d.get('2026-12-20')).toMatchObject({ added: 1 + 3, completed: 0, deleted: 0 }) // one task, and three since deleted
    const all = [...d.values()]
    expect(all.reduce((n, x) => n + x.deleted, 0)).toBe(3) // the 10 November counts are outside the month
    expect(all.reduce((n, x) => n + x.completed, 0)).toBe(3 + 2) // three tasks completed, and two since deleted that were completed on the 21st
    expect(all.reduce((n, x) => n + x.added, 0)).toBe(5 + 3) // five tasks added since 25 November, and three deleted that were added on the 20th
  })

  it('reaches further back for 3 and 6 months: the days of November count there', () => {
    expect([...byKey(91).values()].reduce((n, x) => n + x.deleted, 0)).toBe(3 + 4) // and the 10 November counts are inside
    expect(byKey(91).get('2026-11-10')).toMatchObject({ added: 0, completed: 1, deleted: 4 })
  })

  it('has 1W, 2W and 1M for the bars', () => {
    expect(RANGES.map((r) => r.id)).toEqual(['1w', '2w', '1m'])
    expect(RANGES.map((r) => r.label)).toEqual(['1W', '2W', '1M'])
    expect(RANGES.map((r) => r.days)).toEqual([7, 14, 30])
  })

  it('reads days in the zone in use, so a late evening in Lagos is still that day', () => {
    setTimeZone('Africa/Lagos') // UTC+1
    const days = buildDays(30, [task('2026-12-23T23:30:00Z')], EMPTY, NOW)
    expect(days.at(-1)).toMatchObject({ key: '2026-12-24', added: 1 }) // 00:30 on the 24th there
    expect(days.at(-2)!.added).toBe(0)
  })
})

describe('the bars', () => {
  const real = [{ created_at: '2026-12-24T08:00:00Z', completed_at: '2026-12-24T09:00:00Z' }, { created_at: '2026-12-22T08:00:00Z', completed_at: '2026-12-23T09:00:00Z' }, { created_at: '2026-12-20T08:00:00Z', completed_at: null }]

  it('is a bar for each day with the tasks completed that day, today last and named Today', () => {
    const bars = buildBars(buildDays(7, real, EMPTY, NOW), NOW)
    expect(bars).toHaveLength(7)
    expect(bars.map((b) => b.value)).toEqual([0, 0, 0, 0, 0, 1, 1]) // Fri 18 to Thu 24: one done on the 23rd, one on the 24th
    expect(bars.map((b) => b.today)).toEqual([false, false, false, false, false, false, true])
    expect(bars.at(-1)!.long).toBe('Today')
    expect(bars.at(-2)!.long).toMatch(/Wednesday/)
  })

  it('names a week by the first letter of each day, and a longer stretch by the day of the month', () => {
    expect(buildBars(buildDays(7, [], EMPTY, NOW), NOW).map((b) => b.label)).toEqual(['F', 'S', 'S', 'M', 'T', 'W', 'T'])
    const month = buildBars(buildDays(30, [], EMPTY, NOW), NOW)
    expect(month.at(-1)!.label).toBe('24')
    expect(month[0]!.label).toBe('25')
    for (const b of month) expect(b.label).toMatch(/^\d{1,2}$/)
  })

  it('counts a task that was completed and deleted afterwards, as it did before', () => {
    const bars = buildBars(buildDays(7, [], { ...EMPTY, done: { '2026-12-21': 2 } }, NOW), NOW)
    expect(bars.find((b) => b.key === '2026-12-21')!.value).toBe(2)
  })
})

describe('how the days lie in the grid', () => {
  const task = (made: string, done: string | null = null) => ({ created_at: made, completed_at: done })
  const days = buildDays(30, [], EMPTY, NOW) // Wed 25 Nov to Thu 24 Dec
  const grid = buildGrid(days, 'completed', NOW)

  it('is a column for every week, Monday at the top, with no place for the days outside the range', () => {
    expect(grid.weeks).toHaveLength(5) // Mon 23 Nov to Sun 27 Dec
    for (const w of grid.weeks) expect(w).toHaveLength(7)
    expect(grid.weeks[0]!.map((c) => !!c)).toEqual([false, false, true, true, true, true, true]) // the range starts on a Wednesday
    expect(grid.weeks[0]![2]!.key).toBe('2026-11-25')
    expect(grid.weeks[4]!.map((c) => !!c)).toEqual([true, true, true, true, false, false, false]) // and ends on a Thursday: nothing after today
    expect(grid.weeks[4]![3]).toMatchObject({ key: '2026-12-24', long: 'Today' })
    expect(grid.weeks.flat().filter(Boolean)).toHaveLength(30) // every day once
  })

  it('has the value of what is counted for each day, and the most of any day', () => {
    const real = buildDays(30, [task('2026-12-24T08:00:00Z', '2026-12-24T09:00:00Z'), task('2026-12-24T10:00:00Z', '2026-12-24T11:00:00Z'), task('2026-12-23T10:00:00Z')], EMPTY, NOW)
    const done = buildGrid(real, 'completed', NOW)
    expect(done.weeks[4]![3]!.value).toBe(2)
    expect(done.weeks[4]![2]!.value).toBe(0)
    expect(done.max).toBe(2)
    const added = buildGrid(real, 'added', NOW)
    expect(added.weeks[4]![2]!.value).toBe(1)
    expect(added.max).toBe(2)
    expect(buildGrid(days, 'added', NOW).max).toBe(1) // never less than 1: nothing divides by nothing
  })

  it('names a month over the first week that has it, and leaves out a name that would sit on the next', () => {
    expect(grid.months.map((m) => [m.col, m.name])).toEqual([[2, 'Dec']]) // Nov starts the first column, only two weeks before Dec: Dec wins
    const six = buildGrid(buildDays(182, [], EMPTY, NOW), 'completed', NOW)
    expect(six.months.map((m) => m.name)).toEqual(['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((n) => expect.stringContaining(n)))
    for (let i = 1; i < six.months.length; i++) expect(six.months[i]!.col - six.months[i - 1]!.col).toBeGreaterThanOrEqual(3)
  })

  it('has nothing for no days', () => {
    expect(buildGrid([], 'added', NOW)).toEqual({ weeks: [], months: [], max: 1 })
  })

  it('shades a day from none to four steps, by how near it is to the most', () => {
    expect([0, 1, 2, 3, 4].map((v) => levelOf(v, 4))).toEqual([0, 1, 2, 3, 4])
    expect([0, 1, 5, 6, 10].map((v) => levelOf(v, 10))).toEqual([0, 1, 2, 3, 4])
    expect(levelOf(1, 1)).toBe(4) // the only busy day is the darkest
    expect(levelOf(3, 0)).toBe(4) // and nothing breaks without a most
    expect(levelOf(-2, 5)).toBe(0)
  })
})

describe('the Productivity page', () => {
  const page = () => render(<MemoryRouter><AuthProvider><DataProvider><ProductivityPage /></DataProvider></AuthProvider></MemoryRouter>)
  async function open(seed?: (data: ReturnType<typeof backend.data>, listId: string) => Promise<void>) {
    await backend.auth.register('progress@example.com', 'correct-horse-1', true)
    const me = await backend.auth.confirmEmail('progress@example.com', peekDemoCode('progress@example.com')!, '')
    const data = backend.data(me.id)
    const list = await data.createList('Garden')
    await seed?.(data, list.id)
    page()
    await screen.findByRole('heading', { name: 'Task in the last' }, { timeout: 4000 })
    return { me, data, user: userEvent.setup() }
  }
  const chart = () => screen.getByRole('list', { name: /^Tasks added, completed and deleted each day/ })
  const days = () => within(chart()).getAllByRole('listitem').filter((li) => li.hasAttribute('tabindex'))
  const today = () => days().at(-1)!
  const TODAY = /^Today: \d+ added, \d+ completed, \d+ deleted$/

  it('is three smooth lines (added, completed and deleted) in the brand colours with a ringed dot where each ends, and no bars or squares', async () => {
    await open(async (data, list) => {
      const a = await data.createTask({ list_id: list, text: 'Mow' })
      await data.updateTask(a.id, { is_completed: true })
    })
    await screen.findByLabelText('Today: 1 added, 1 completed, 0 deleted', {}, { timeout: 4000 })
    const card = screen.getByRole('region', { name: 'Tasks over time' })
    const paths = [...card.querySelectorAll('svg path')]
    const strokes = paths.filter((p) => (p as SVGElement).style.stroke)
    expect(strokes).toHaveLength(3) // one line for each
    expect(strokes.map((p) => (p as SVGElement).style.stroke)).toEqual(['#8fb2f5', 'rgb(var(--accent))', '#e5484d'])
    for (const p of strokes) expect(p.getAttribute('d')).toMatch(/^M[\d. ]+( C[\d. -]+)+$/) // a curve, not a polyline
    expect(paths.filter((p) => p.getAttribute('fill')?.startsWith('url(#'))).toHaveLength(1) // the fade under the completed line
    expect(days()).toHaveLength(30) // the last 30 days to begin with
    const dots = [...today().querySelectorAll('[data-dot]')]
    expect(dots.map((d) => d.getAttribute('data-dot'))).toEqual(['added', 'completed', 'deleted'])
    for (const d of dots) expect(d.className).toMatch(/(^| )opacity-100( |$)/) // today's end of each line is always marked
    for (const d of days()[0]!.querySelectorAll('[data-dot]')) expect(d.className).toMatch(/(^| )opacity-0( |$)/) // the others only when pointed at
    expect(card.querySelectorAll('li[class*="aspect-square"]')).toHaveLength(0) // not the activity grid: that is on the profile
    expect(card.querySelectorAll('span[style*="linear-gradient"]')).toHaveLength(0) // and not the bars
  })

  it('names the three lines above the chart, in the same colours, and they are a key, not a choice', async () => {
    await open()
    const card = screen.getByRole('region', { name: 'Tasks over time' })
    const key = within(card).getAllByRole('list').find((l) => /Added/.test(l.textContent ?? '') && !l.hasAttribute('aria-label') && !l.hasAttribute('aria-hidden'))!
    expect([...key.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['Added', 'Completed', 'Deleted'])
    expect([...key.querySelectorAll('li > span')].map((s) => (s as HTMLElement).style.background)).toEqual(['rgb(143, 178, 245)', 'rgb(var(--accent))', 'rgb(229, 72, 77)'])
    expect(within(key).queryByRole('radio')).toBeNull()
    expect(within(key).queryByRole('button')).toBeNull()
    expect(screen.queryByRole('radiogroup', { name: 'Count' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('radiogroup', { name: 'Period' })).getAllByRole('radio')).toHaveLength(3) // the only choice is how far back
  })

  it('is headed "Task in the last", always, with the choice of period after it at the other end of the line', async () => {
    const { user } = await open()
    const heading = screen.getByRole('heading', { name: 'Task in the last' })
    expect(heading.nextElementSibling).toBe(screen.getByRole('radiogroup', { name: 'Period' })) // it reads as one line: Task in the last [1W 2W 1M]
    expect(heading.parentElement!.className).not.toMatch(/flex-wrap/) // and it is one line on every phone: the row never wraps
    expect(heading.parentElement!.className).toMatch(/justify-between/) // the words at the left edge of the card, the choice at the right
    expect(heading.className).toMatch(/whitespace-nowrap/)
    await user.click(screen.getByRole('radio', { name: 'Last 7 days' }))
    expect(screen.getByRole('heading', { name: 'Task in the last' })).toBe(heading) // the same words whatever the period
    expect(screen.queryByRole('heading', { name: /last 7 days|last 14 days|last 30 days/i })).not.toBeInTheDocument()
  })

  it('has 1W, 2W and 1M, on 1M to begin with, and the lines follow the choice', async () => {
    const { user } = await open()
    const radios = within(screen.getByRole('radiogroup', { name: 'Period' })).getAllByRole('radio')
    expect(radios.map((r) => r.textContent)).toEqual(['1W', '2W', '1M'])
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true'])
    expect(screen.getByRole('list', { name: 'Tasks added, completed and deleted each day, for the last 30 days' })).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Last 14 days' }))
    expect(screen.getByRole('list', { name: 'Tasks added, completed and deleted each day, for the last 14 days' })).toBeInTheDocument()
    expect(days()).toHaveLength(14)
    expect(screen.getByRole('radio', { name: 'Last 14 days' })).toHaveAttribute('aria-checked', 'true')
    await user.click(screen.getByRole('radio', { name: 'Last 7 days' }))
    expect(days()).toHaveLength(7)
    await user.click(screen.getByRole('radio', { name: 'Last 30 days' }))
    expect(days()).toHaveLength(30)
  })

  it('names the days under the lines, with today last and in bold, and says everything in full for a screen reader', async () => {
    const { user } = await open()
    const card = screen.getByRole('region', { name: 'Tasks over time' })
    const names = () => [...card.querySelectorAll('ul[aria-hidden="true"] > li')]
    expect(names()).toHaveLength(30)
    expect(names().filter((li) => li.textContent?.trim())).toHaveLength(10) // every third day, counted back from today
    const last = names().at(-1)!
    expect(last).toHaveClass('font-semibold') // today
    expect(last.textContent).toMatch(/^\d{1,2}$/)
    await user.click(screen.getByRole('radio', { name: 'Last 7 days' }))
    expect(names().map((li) => li.textContent)).toHaveLength(7)
    for (const li of names()) expect(li.textContent).toMatch(/^[SMTWF]$/) // a week: the first letter of each day
    expect(today()).toHaveAccessibleName(TODAY)
  })

  it('opens a day\'s date and its three numbers above it, with a line down it and a dot on each line, on focus, a tap or the pointer', async () => {
    const { user } = await open(async (data, list) => {
      const a = await data.createTask({ list_id: list, text: 'Mow' })
      await data.updateTask(a.id, { is_completed: true })
    })
    const mine = await screen.findByLabelText('Today: 1 added, 1 completed, 0 deleted', {}, { timeout: 4000 })
    expect(mine).toBe(today())
    expect(mine).toHaveAttribute('tabindex', '0')
    expect(mine.className).toContain('group')
    const tip = [...mine.querySelectorAll('span[aria-hidden="true"]')].find((s) => s.className.includes('z-20'))!
    expect(tip).toHaveTextContent('Today')
    expect([...tip.querySelectorAll('.tnum')].map((s) => s.textContent)).toEqual(['1', '1', '0']) // added, completed, deleted
    expect(tip.className).toContain('group-hover:opacity-100')
    expect(tip.className).toContain('group-focus:opacity-100')
    expect(tip).toHaveClass('pointer-events-none') // the words never catch the pointer
    const guide = [...mine.querySelectorAll('span[aria-hidden="true"]')].find((s) => s.className.includes('w-px'))!
    expect(guide.className).toContain('group-hover:opacity-100')
    await user.click(mine)
    expect(mine).toHaveFocus()
  })

  it('still counts a task that was completed and deleted afterwards, on the day it was completed, and not one that was never done', async () => {
    const { me } = await open()
    const at = new Date().toISOString()
    act(() => {
      recordDeletions(me.id, [{ created_at: at, completed_at: null }, { created_at: at, completed_at: at }])
    })
    expect(await screen.findByLabelText('Today: 2 added, 1 completed, 2 deleted', {}, { timeout: 4000 })).toBeInTheDocument() // only the one that was done is completed
  })

  it('shows the deletions made before, from this device\'s history, the first time it opens', async () => {
    const { me } = await open()
    recordDeleted(me.id, [{ id: 'old1', text: 'Old one', list: 'Garden' }, { id: 'old2', text: 'Old two', list: 'Garden' }], new Date().toISOString())
    localStorage.removeItem(`taskflow.task-log.${me.id}`) // as it was before the counts were kept
    cleanup()
    page()
    await screen.findByRole('heading', { name: 'Task in the last' }, { timeout: 4000 })
    expect(loadTaskLog(me.id).backfilled).toBe(true)
    expect(loadTaskLog(me.id).deleted[dayKey(new Date())]).toBe(2)
  })

  it('counts a task deleted from My Tasks as deleted, and a completed one too', async () => {
    localStorage.clear()
    await backend.auth.register('delete-count@example.com', 'correct-horse-1', true)
    const me = await backend.auth.confirmEmail('delete-count@example.com', peekDemoCode('delete-count@example.com')!, '')
    const data = backend.data(me.id)
    const list = await data.createList('Garden')
    await data.createTask({ list_id: list.id, text: 'Mow the lawn' })
    const done = await data.createTask({ list_id: list.id, text: 'Water the plants' })
    await data.updateTask(done.id, { is_completed: true })
    render(<MemoryRouter initialEntries={['/app/tasks']}><AuthProvider><DataProvider><TasksPage /></DataProvider></AuthProvider></MemoryRouter>)
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'My Tasks' }, { timeout: 4000 })
    await user.click(await screen.findByRole('button', { name: 'Delete Mow the lawn' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete task' }))
    const today = dayKey(new Date())
    expect(loadTaskLog(me.id)).toEqual({ deleted: { [today]: 1 }, made: { [today]: 1 }, done: {}, backfilled: false })
    await user.click(await screen.findByRole('button', { name: 'Delete Water the plants' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete task' }))
    expect(loadTaskLog(me.id)).toEqual({ deleted: { [today]: 2 }, made: { [today]: 2 }, done: { [today]: 1 }, backfilled: false }) // the done one is recorded too
  })
})
