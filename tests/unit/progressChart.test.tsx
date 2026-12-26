import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { buildSeries, RANGES } from '../../src/features/productivity/series'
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

describe('what the chart draws', () => {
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

  it('has the last 7 days a day each, named S M T W T F S by their first letter, with today last', () => {
    const s = buildSeries('1w', tasks, log, NOW)
    expect(s.map((b) => b.label)).toEqual(['F', 'S', 'S', 'M', 'T', 'W', 'T']) // Fri 18 to Thu 24
    expect(s.map((b) => b.today ?? false)).toEqual([false, false, false, false, false, false, true])
    expect(s[6]!.long).toBe('Today')
    expect(s[5]!.long).toMatch(/Wednesday/)
    expect(s[6]).toMatchObject({ added: 2, completed: 2, deleted: 2 })
    expect(s[5]).toMatchObject({ added: 1, completed: 0, deleted: 0 }) // Wed 23: one task
    expect(s[4]).toMatchObject({ added: 0, completed: 0, deleted: 1 }) // Tue 22: one deleted
    expect(s[3]).toMatchObject({ added: 0, completed: 2, deleted: 0 }) // Mon 21: two completed that are deleted now: they were completed
    expect(s[2]).toMatchObject({ added: 1 + 3, completed: 0, deleted: 0 }) // Sun 20: one task, and three since deleted
    expect(s.reduce((n, b) => n + b.deleted, 0)).toBe(3)
  })

  it('has the last month as six stretches of five days, and counts every day of the 30 once', () => {
    const s = buildSeries('1m', tasks, log, NOW)
    expect(s).toHaveLength(6)
    expect(s.reduce((n, b) => n + b.deleted, 0)).toBe(3) // 24th: 2, 22nd: 1; the 10 November counts are outside
    expect(s.reduce((n, b) => n + b.completed, 0)).toBe(3 + 2) // three tasks completed, and two since deleted that were completed on the 21st
    expect(s.reduce((n, b) => n + b.added, 0)).toBe(5 + 3) // five tasks added since 25 November, and three deleted that were added on the 20th
    expect(s[5]!.long).toMatch(/to 24 Dec|Dec 24/)
  })

  it('has the last 14 days a day each, two weeks of S M T W T F S with today last, and counts every day once', () => {
    const s = buildSeries('2w', tasks, log, NOW)
    expect(s).toHaveLength(14)
    expect(s.map((b) => b.label)).toEqual(['F', 'S', 'S', 'M', 'T', 'W', 'T', 'F', 'S', 'S', 'M', 'T', 'W', 'T']) // Fri 11 to Thu 24
    expect(s.map((b) => b.today ?? false)).toEqual([...Array(13).fill(false), true])
    expect(s[13]!.long).toBe('Today')
    expect(s[12]!.long).toMatch(/Wednesday/)
    expect(s[13]).toMatchObject({ added: 2, completed: 2, deleted: 2 })
    expect(s.reduce((n, b) => n + b.deleted, 0)).toBe(3) // the 10 November counts are outside
    // the same days as the week, with the week before them added
    const week = buildSeries('1w', tasks, log, NOW)
    expect(s.slice(7).map(({ added, completed, deleted }) => ({ added, completed, deleted }))).toEqual(week.map(({ added, completed, deleted }) => ({ added, completed, deleted })))
  })

  it('has no 4 months or year any more', () => {
    expect(RANGES.map((r) => r.id)).toEqual(['1w', '2w', '1m'])
  })

  it('reads days in the zone in use, so a late evening in Lagos is still that day', () => {
    setTimeZone('Africa/Lagos') // UTC+1
    const s = buildSeries('1w', [task('2026-12-23T23:30:00Z')], EMPTY, NOW)
    expect(s[6]!.added).toBe(1) // 00:30 on the 24th there
    expect(s[5]!.added).toBe(0)
  })
})

describe('the Progress page', () => {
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
  const groups = () => within(screen.getByRole('list', { name: /^Added, completed and deleted tasks/ })).getAllByRole('listitem')

  it('lists Added, Completed and Deleted, in that order, and is a short card', async () => {
    await open()
    const card = screen.getByRole('region', { name: 'Tasks over time' })
    const legend = within(card).getAllByRole('listitem').slice(0, 3).map((li) => li.textContent)
    expect(legend).toEqual(['Added', 'Completed', 'Deleted'])
    expect(card.className).toMatch(/p-4/) // not the roomy card it was
    expect(card.querySelector('[style*="height: 132px"]')).not.toBeNull() // and a short plot
  })

  it('is headed "Task in the last", always, with the choice of period after it at the other end of the line', async () => {
    const { user } = await open()
    const heading = screen.getByRole('heading', { name: 'Task in the last' })
    expect(heading.nextElementSibling).toBe(screen.getByRole('radiogroup', { name: 'Period' })) // it reads as one line: Task in the last [1W 2W 1M]
    expect(heading.parentElement!.className).not.toMatch(/flex-wrap/) // and it is one line on every phone: the row never wraps
    expect(heading.parentElement!.className).toMatch(/justify-between/) // the words at the left edge of the card, the choice at the right
    expect(heading.className).toMatch(/whitespace-nowrap/)
    await user.click(screen.getByRole('radio', { name: 'Last month' }))
    expect(screen.getByRole('heading', { name: 'Task in the last' })).toBe(heading) // the same words whatever the period
    expect(screen.queryByRole('heading', { name: /last month|last 7 days|last 14 days/i })).not.toBeInTheDocument()
  })

  it('has 1W, 2W and 1M, on 1W to begin with, and the bars follow the choice', async () => {
    const { user } = await open()
    const radios = within(screen.getByRole('radiogroup', { name: 'Period' })).getAllByRole('radio')
    expect(radios.map((r) => r.textContent)).toEqual(['1W', '2W', '1M'])
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false'])
    expect(groups()).toHaveLength(7)
    await user.click(screen.getByRole('radio', { name: 'Last 14 days' }))
    expect(screen.getByRole('list', { name: 'Added, completed and deleted tasks, for the last 14 days' })).toBeInTheDocument()
    expect(groups()).toHaveLength(14)
    expect(screen.getByRole('radio', { name: 'Last 14 days' })).toHaveAttribute('aria-checked', 'true')
    await user.click(screen.getByRole('radio', { name: 'Last month' }))
    expect(screen.getByRole('list', { name: 'Added, completed and deleted tasks, for the last month' })).toBeInTheDocument()
    expect(groups()).toHaveLength(6)
    await user.click(screen.getByRole('radio', { name: 'Last 7 days' }))
    expect(screen.getByRole('radio', { name: 'Last 7 days' })).toHaveAttribute('aria-checked', 'true')
    expect(groups()).toHaveLength(7)
  })

  it('writes the 7 days as single letters with today in bold, and says everything in full for a screen reader', async () => {
    await open()
    const card = screen.getByRole('region', { name: 'Tasks over time' })
    const letters = [...card.querySelectorAll('ul[aria-hidden="true"] > li')].map((li) => li.textContent)
    expect(letters).toHaveLength(7)
    for (const l of letters) expect(l).toMatch(/^[SMTWF]$/)
    expect(card.querySelectorAll('ul[aria-hidden="true"] > li.font-semibold')).toHaveLength(1) // today
    expect(groups().at(-1)).toHaveAccessibleName(/^Today: \d+ added, \d+ completed, \d+ deleted$/)
  })

  it('draws what was added, completed and deleted today, and shows the numbers on focus', async () => {
    const { me, user } = await open(async (data, list) => {
      const a = await data.createTask({ list_id: list, text: 'Mow' })
      await data.updateTask(a.id, { is_completed: true })
      await data.createTask({ list_id: list, text: 'Rake' })
    })
    act(() => { recordDeletions(me.id, [{ created_at: new Date().toISOString(), completed_at: null }]) }) // the page reads it as it changes
    cleanup()
    page()
    await screen.findByRole('heading', { name: 'Task in the last' }, { timeout: 4000 })
    await screen.findByLabelText(/^Today: 3 added, 1 completed, 1 deleted$/, {}, { timeout: 4000 }) // two tasks, and the one deleted counts as added too
    const today = groups().at(-1)!
    await user.click(today.querySelector('span.pointer-events-auto')!) // a tap on a point focuses its day: the numbers open above the lines
    expect(today).toHaveFocus()
    expect(within(today).getByText('3')).toBeInTheDocument()
    expect(within(today).getByText(/^added$/)).toBeInTheDocument()
    expect(within(today).getByText(/^deleted$/)).toBeInTheDocument()
  })

  it('answers only to the points on the lines: the empty space around them takes no pointer, and a point does', async () => {
    await open(async (data, list) => { await data.createTask({ list_id: list, text: 'Rake' }) })
    const today = groups().at(-1)!
    expect(today).toHaveClass('pointer-events-none') // the column is not a target: empty space above or beside the lines does nothing
    const points = [...today.querySelectorAll('span.pointer-events-auto')]
    expect(points).toHaveLength(3) // Added, Completed, Deleted
    for (const point of points) expect(point).toHaveClass('pointer-events-auto') // each point is
    expect(today.querySelector('[aria-hidden="true"]')).toHaveClass('pointer-events-none') // and the line down from it, with its numbers, never catches it
    expect(today.tabIndex).toBe(0) // the keyboard still reaches each day
    expect(document.querySelector('svg.pointer-events-none')).not.toBeNull() // and the drawing of the lines itself takes no pointer either
  })

  it('draws a line with a soft fill under it for Added, Completed and Deleted, with no grid, and a point on each line for each day', async () => {
    await open(async (data, list) => { await data.createTask({ list_id: list, text: 'Rake' }) })
    const card = screen.getByRole('region', { name: 'Tasks over time' })
    const svg = card.querySelector('svg')!
    const lines = [...svg.querySelectorAll('path[fill="none"]')]
    expect(lines.map((p) => p.getAttribute('stroke'))).toEqual(['#8fb2f5', '#5b57f5', '#ee8a8f']) // the colours of the legend, in its order
    expect(svg.querySelectorAll('path[fill^="url(#"]')).toHaveLength(3) // each with a soft fill under it
    expect(svg.querySelectorAll('linearGradient')).toHaveLength(3)
    for (const l of lines) expect(l.getAttribute('d')!.split('L')).toHaveLength(7) // a point for each of the 7 days
    // today is the last point: one task added, so Added is above the bottom of the chart (a quarter up the 0 to 4 scale), and the others are on the bottom
    const last = (p: Element) => Number(p.getAttribute('d')!.split('L').at(-1)!.split(' ')[1])
    expect(last(lines[0]!)).toBe(75)
    expect(last(lines[1]!)).toBe(100)
    expect(last(lines[2]!)).toBe(100)
    expect(card.querySelectorAll('.border-dashed')).toHaveLength(0) // no grid lines
    expect(card.querySelectorAll('svg')).toHaveLength(1)
  })

  it('has a line with as many points as the period has groups, whichever period is chosen', async () => {
    const { user } = await open()
    const points = () => document.querySelector('svg path[fill="none"]')!.getAttribute('d')!.split('L').length
    expect(points()).toBe(7)
    await user.click(screen.getByRole('radio', { name: 'Last 14 days' }))
    expect(points()).toBe(14)
    await user.click(screen.getByRole('radio', { name: 'Last month' }))
    expect(points()).toBe(6)
  })

  it('shows a deleted task that was done too: it stays in Added and Completed, and is in Deleted', async () => {
    const { me } = await open()
    const at = new Date().toISOString()
    act(() => {
      recordDeletions(me.id, [{ created_at: at, completed_at: null }, { created_at: at, completed_at: at }])
    })
    await screen.findByLabelText(/^Today: 2 added, 1 completed, 2 deleted$/, {}, { timeout: 4000 })
  })

  it('shows the deletions made before, from this device\'s history, the first time it opens', async () => {
    const { me } = await open()
    recordDeleted(me.id, [{ id: 'old1', text: 'Old one', list: 'Garden' }, { id: 'old2', text: 'Old two', list: 'Garden' }], new Date().toISOString())
    localStorage.removeItem(`taskflow.task-log.${me.id}`) // as it was before the counts were kept
    cleanup()
    page()
    await screen.findByLabelText(/^Today: 0 added, 0 completed, 2 deleted$/, {}, { timeout: 4000 })
    expect(loadTaskLog(me.id).backfilled).toBe(true)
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
