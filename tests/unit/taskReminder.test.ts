import { describe, expect, it, vi } from 'vitest'
import { setTimeZone } from '../../src/lib/dates'
import { checkReminderTime, pendingReminder, syncTaskReminder } from '../../src/features/tasks/taskReminder'
import type { Reminder } from '../../src/types'

const rem = (id: string, task_id: string | null, remind_at: string, status: Reminder['status'] = 'pending'): Reminder => ({ id, task_id, title: `Reminder ${id}`, remind_at, status })
const NOW = Date.parse('2026-12-19T10:00:00.000Z')

describe('pendingReminder', () => {
  it('is the earliest reminder still to come for that task, and nothing for a task with none, or only ones sent or cancelled', () => {
    const all = [
      rem('late', 't1', '2026-12-25T09:00:00.000Z'),
      rem('soon', 't1', '2026-12-20T09:00:00.000Z'),
      rem('over', 't1', '2026-12-18T09:00:00.000Z', 'sent'),
      rem('gone', 't2', '2026-12-20T09:00:00.000Z', 'cancelled'),
      rem('free', null, '2026-12-20T09:00:00.000Z'),
    ]
    expect(pendingReminder(all, 't1')?.id).toBe('soon')
    expect(pendingReminder(all, 't2')).toBeUndefined()
    expect(pendingReminder(all, 't3')).toBeUndefined()
  })
})

describe('checkReminderTime', () => {
  beforeAll(() => setTimeZone('UTC'))
  afterAll(() => setTimeZone(''))

  it('means no reminder when empty', () => expect(checkReminderTime('', undefined, NOW)).toEqual({ ok: true, iso: null }))
  it('reads a time that is still to come as that moment', () => {
    expect(checkReminderTime('2026-12-19T10:01', undefined, NOW)).toEqual({ ok: true, iso: '2026-12-19T10:01:00.000Z' })
  })
  it('refuses a time that has passed, or is this very moment, because it would go off at once', () => {
    expect(checkReminderTime('2026-12-19T09:59', undefined, NOW)).toEqual({ ok: false, error: 'Choose a reminder time that has not passed yet' })
    expect(checkReminderTime('2026-12-19T10:00', undefined, NOW)).toMatchObject({ ok: false })
  })
  it('refuses something that is not a date and time', () => {
    expect(checkReminderTime('tomorrow', undefined, NOW)).toEqual({ ok: false, error: 'Choose a date and time for the reminder' })
  })
  it('lets a reminder that is already set stay as it is, even when its time is about to pass', () => {
    const current = rem('a', 't1', '2026-12-19T10:00:00.000Z')
    expect(checkReminderTime('2026-12-19T10:00', current, NOW)).toEqual({ ok: true, iso: '2026-12-19T10:00:00.000Z' })
    expect(checkReminderTime('2026-12-19T09:00', current, NOW)).toMatchObject({ ok: false }) // but a new time in the past is not
  })
})

describe('syncTaskReminder', () => {
  const store = (reminders: Reminder[]) => ({
    reminders,
    createReminder: vi.fn(async (i: { title: string; remind_at: string; task_id?: string | null }) => rem('new', i.task_id ?? null, i.remind_at)),
    updateReminder: vi.fn(async () => undefined),
    deleteReminder: vi.fn(async () => undefined),
  })
  const WHEN = '2026-12-20T09:00:00.000Z'

  it('makes a reminder for the task, worded as the task, when it had none', async () => {
    const s = store([])
    await syncTaskReminder(s, { id: 't1', text: 'Pay rent' }, WHEN)
    expect(s.createReminder).toHaveBeenCalledWith({ title: 'Pay rent', remind_at: WHEN, task_id: 't1' })
    expect(s.updateReminder).not.toHaveBeenCalled()
  })
  it('moves the one it has, and rewords it when the task was renamed', async () => {
    const s = store([rem('a', 't1', '2026-12-19T12:00:00.000Z')])
    await syncTaskReminder(s, { id: 't1', text: 'Pay the rent' }, WHEN)
    expect(s.updateReminder).toHaveBeenCalledWith('a', { remind_at: WHEN, title: 'Pay the rent' })
    expect(s.createReminder).not.toHaveBeenCalled()
  })
  it('changes nothing when it is already what was chosen', async () => {
    const s = store([{ ...rem('a', 't1', WHEN), title: 'Pay rent' }])
    await syncTaskReminder(s, { id: 't1', text: 'Pay rent' }, WHEN)
    expect(s.updateReminder).not.toHaveBeenCalled()
    expect(s.createReminder).not.toHaveBeenCalled()
    expect(s.deleteReminder).not.toHaveBeenCalled()
  })
  it('removes the reminder when the time is cleared, and does nothing when there was none', async () => {
    const s = store([rem('a', 't1', WHEN)])
    await syncTaskReminder(s, { id: 't1', text: 'Pay rent' }, null)
    expect(s.deleteReminder).toHaveBeenCalledWith('a')
    const none = store([])
    await syncTaskReminder(none, { id: 't1', text: 'Pay rent' }, null)
    expect(none.deleteReminder).not.toHaveBeenCalled()
  })
  it('makes a new reminder when the old one was already sent, and leaves that record alone', async () => {
    const s = store([rem('old', 't1', '2026-12-18T09:00:00.000Z', 'sent')])
    await syncTaskReminder(s, { id: 't1', text: 'Pay rent' }, WHEN)
    expect(s.createReminder).toHaveBeenCalledTimes(1)
    expect(s.updateReminder).not.toHaveBeenCalled()
    expect(s.deleteReminder).not.toHaveBeenCalled()
  })
})
