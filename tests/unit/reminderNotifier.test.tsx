import { cleanup, render, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { useReminderNotifier } from '../../src/features/reminders/useReminderNotifier'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'
import type { UserSettings } from '../../src/types'

function Notifier() { useReminderNotifier(20); return null }

const shown = vi.fn()

/** Someone with one reminder that is already due, and these settings. */
async function dueReminder(settings: Partial<UserSettings>, permission: NotificationPermission = 'granted') {
  localStorage.clear()
  vi.stubGlobal('Notification', Object.assign(function Notification(title: string, o: { body: string }) { shown(title, o.body) }, { permission }))
  await backend.auth.register('rem@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('rem@example.com', peekDemoCode('rem@example.com')!, '')
  const data = backend.data(me.id)
  await data.saveSettings(settings)
  const r = await data.createReminder({ title: 'Call Sandra', remind_at: new Date(Date.now() - 60_000).toISOString() })
  render(<MemoryRouter><AuthProvider><DataProvider><Notifier /></DataProvider></AuthProvider></MemoryRouter>)
  return { me, r }
}
const status = async (id: string, rid: string) => (await backend.data(id).load()).reminders.find((x) => x.id === rid)!.status
const quiet = () => new Promise((r) => setTimeout(r, 300)) // long enough for several checks at this speed

beforeEach(() => shown.mockClear())
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('announcing a reminder that falls due', () => {
  it('shows it, and marks it sent, when push notifications are on and task reminders are on (the default)', async () => {
    const { me, r } = await dueReminder({ browser_notifications: true })
    await waitFor(() => expect(shown).toHaveBeenCalledWith('Taskflo', 'Call Sandra'))
    await waitFor(async () => expect(await status(me.id, r.id)).toBe('sent'))
    expect(shown).toHaveBeenCalledTimes(1)
  })

  it('stays quiet when task reminders are off, and leaves the reminder waiting', async () => {
    const { me, r } = await dueReminder({ browser_notifications: true, preferences: { reminderNotify: false } })
    await quiet()
    expect(shown).not.toHaveBeenCalled()
    expect(await status(me.id, r.id)).toBe('pending')
  })

  it('stays quiet when push notifications are off', async () => {
    const { me, r } = await dueReminder({ browser_notifications: false })
    await quiet()
    expect(shown).not.toHaveBeenCalled()
    expect(await status(me.id, r.id)).toBe('pending')
  })

  it('stays quiet when the browser has not given permission', async () => {
    const { me, r } = await dueReminder({ browser_notifications: true }, 'default')
    await quiet()
    expect(shown).not.toHaveBeenCalled()
    expect(await status(me.id, r.id)).toBe('pending')
  })
})

describe('a reminder that belongs to a task', () => {
  async function taskReminder(done: boolean) {
    localStorage.clear()
    vi.stubGlobal('Notification', Object.assign(function Notification(title: string, o: { body: string }) { shown(title, o.body) }, { permission: 'granted' as NotificationPermission }))
    await backend.auth.register('rem2@example.com', 'correct-horse-1', true)
    const me = await backend.auth.confirmEmail('rem2@example.com', peekDemoCode('rem2@example.com')!, '')
    const data = backend.data(me.id)
    await data.saveSettings({ browser_notifications: true })
    const task = await data.createTask({ list_id: (await data.createList('Inbox')).id, text: 'Pay rent' })
    if (done) await data.updateTask(task.id, { is_completed: true })
    const r = await data.createReminder({ title: 'Pay rent', remind_at: new Date(Date.now() - 60_000).toISOString(), task_id: task.id })
    render(<MemoryRouter><AuthProvider><DataProvider><Notifier /></DataProvider></AuthProvider></MemoryRouter>)
    return { me, r }
  }

  it('is announced when the task is still open', async () => {
    const { me, r } = await taskReminder(false)
    await waitFor(() => expect(shown).toHaveBeenCalledWith('Taskflo', 'Pay rent'))
    await waitFor(async () => expect(await status(me.id, r.id)).toBe('sent'))
  })

  it('is dropped, not announced, when the task was finished before it fell due', async () => {
    const { me, r } = await taskReminder(true)
    await waitFor(async () => expect(await status(me.id, r.id)).toBe('cancelled'))
    expect(shown).not.toHaveBeenCalled()
  })
})
