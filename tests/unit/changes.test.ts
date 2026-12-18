import { UNDO_WINDOW_MS, carryOut, undoChange } from '../../src/features/ai-assistant/changes'
import { backend } from '../../src/services'
import { executeAction } from '../../src/services/actions'
import { peekDemoCode } from '../../src/services/demoService'
import { ServiceError, type AssistantService, type DataService } from '../../src/services/types'
import type { AiAction, Snapshot } from '../../src/types'

/**
 * What ORA changes is made at once and can be taken back for 30 seconds. These run against the real demo data service, so what is
 * checked is what would really be stored: a change is made, and undoing it leaves the data as it was.
 */

const act = (kind: AiAction['kind'], payload: Record<string, unknown>, summary = 's'): AiAction => ({
  id: crypto.randomUUID(), kind, summary, payload, status: 'proposed', error: null, created_at: new Date().toISOString(),
})

async function signedIn() {
  localStorage.clear()
  await backend.auth.register('changes@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('changes@example.com', peekDemoCode('changes@example.com')!, '')
  const data = backend.data(me.id)
  const inbox = await data.createList('Inbox')
  /** An assistant whose only job here is to make a recorded change, the way the real ones do. */
  const assistant = (refuse: string[] = []): AssistantService => ({
    kind: 'ai', describe: '',
    send: async () => ({ reply: '', proposals: [] }),
    reject: async (id) => ({ id } as AiAction),
    markUndone: async () => [],
    apply: async (id, snap) => {
      const a = pending.get(id)!
      if (refuse.includes(id)) throw new ServiceError('That is not allowed right now', undefined, { ...a, status: 'failed', error: 'That is not allowed right now' })
      await executeAction(data, a, snap)
      return { ...a, status: 'applied' }
    },
  })
  const pending = new Map<string, AiAction>()
  const ask = (kind: AiAction['kind'], payload: Record<string, unknown>) => {
    const a = act(kind, payload)
    pending.set(a.id, a)
    return a
  }
  return { data, inbox, assistant, ask }
}

/** The data without its ids, so a copy that was made again can be compared with the original. */
function shape(s: Snapshot) {
  const list = (id: string) => s.lists.find((l) => l.id === id)?.name
  const task = (id: string | null) => (id ? s.tasks.find((t) => t.id === id)?.text ?? '?' : null)
  return {
    lists: s.lists.map((l) => l.name).sort(),
    tasks: s.tasks.map((t) => `${list(t.list_id)}|${t.text}|${t.is_completed}|${t.due_at}|${t.priority}`).sort(),
    schedule: s.schedule.map((x) => `${x.title}|${x.kind}|${x.starts_at}|${x.ends_at}|${task(x.task_id)}|${x.source}`).sort(),
    reminders: s.reminders.map((r) => `${r.title}|${r.remind_at}|${task(r.task_id)}|${r.status}`).sort(),
    hours: [s.settings.day_start, s.settings.day_end],
    zone: s.settings.preferences?.timeZone ?? null,
  }
}

/** Make a change, check it happened, take it back, and check the data is as it was. */
async function roundTrip(data: DataService, run: () => Promise<void>) {
  const before = await data.load()
  await run()
  const after = await data.load()
  expect(shape(after)).not.toEqual(shape(before)) // the change really happened
  await undoChange(data, before, after)
  expect(shape(await data.load())).toEqual(shape(before))
}

describe('making what was asked for, at once', () => {
  it('makes every change and says so, with a way to take them back for 30 seconds', async () => {
    const { data, inbox, assistant, ask } = await signedIn()
    const a = ask('create_tasks', { tasks: [{ list_id: inbox.id, text: 'Dance', due_at: null, priority: null }] })
    const b = ask('create_list', { name: 'Errands' })
    const t0 = Date.now()
    const made = await carryOut(assistant(), data, [a, b])
    expect(made.proposals.map((p) => p.status)).toEqual(['applied', 'applied'])
    const s = await data.load()
    expect(s.tasks.map((t) => t.text)).toContain('Dance')
    expect(s.lists.map((l) => l.name)).toContain('Errands')
    expect(made.undo).not.toBeNull()
    expect(made.undo!.ids).toEqual([a.id, b.id])
    expect(made.undo!.until).toBeGreaterThanOrEqual(t0 + UNDO_WINDOW_MS)
    expect(made.undo!.until).toBeLessThan(Date.now() + UNDO_WINDOW_MS + 1)
    expect(UNDO_WINDOW_MS).toBe(30_000)
  })

  it('deletes at once when asked, a task or a whole list, with nothing to confirm, and offers the same 30 seconds', async () => {
    const { data, inbox, assistant, ask } = await signedIn()
    const t = await data.createTask({ list_id: inbox.id, text: 'Old report' })
    const trip = await data.createList('Trip')
    await data.createTask({ list_id: trip.id, text: 'Book hotel' })
    const before = await data.load()
    const made = await carryOut(assistant(), data, [ask('delete_task', { task_id: t.id }), ask('delete_list', { list_id: trip.id })])
    expect(made.proposals.map((p) => p.status)).toEqual(['applied', 'applied'])
    const s = await data.load()
    expect(s.tasks).toHaveLength(0)
    expect(s.lists.map((l) => l.name)).toEqual(['Inbox'])
    expect(made.undo!.until).toBeLessThanOrEqual(Date.now() + UNDO_WINDOW_MS)
    await undoChange(data, made.undo!.before, made.undo!.after)
    expect(shape(await data.load())).toEqual(shape(before))
  })

  it('reports a change that was refused as not done, still makes the others, and only offers to undo what was made', async () => {
    const { data, inbox, assistant, ask } = await signedIn()
    const refused = ask('create_list', { name: 'Nope' })
    const fine = ask('create_tasks', { tasks: [{ list_id: inbox.id, text: 'Fine', due_at: null, priority: null }] })
    const made = await carryOut(assistant([refused.id]), data, [refused, fine])
    expect(made.proposals.map((p) => [p.status, p.error])).toEqual([['failed', 'That is not allowed right now'], ['applied', null]])
    expect((await data.load()).lists.map((l) => l.name)).not.toContain('Nope')
    expect(made.undo!.ids).toEqual([fine.id])
  })

  it('offers no undo when nothing was changed, and says why', async () => {
    const { data, assistant, ask } = await signedIn()
    const refused = ask('create_list', { name: 'Nope' })
    const made = await carryOut(assistant([refused.id]), data, [refused])
    expect(made.undo).toBeNull()
    expect(made.proposals[0]!.status).toBe('failed')
  })

  it('reports a change that threw without a record as failed with the reason, never as done', async () => {
    const { data, assistant, ask } = await signedIn()
    const a = ask('create_tasks', { tasks: [] }) // "Nothing to add"
    const made = await carryOut(assistant(), data, [a])
    expect(made.proposals[0]).toMatchObject({ status: 'failed', error: 'Nothing to add' })
    expect(made.undo).toBeNull()
  })

  it('does nothing, and does not read the data, when there is nothing to make', async () => {
    const { data, assistant } = await signedIn()
    const load = vi.spyOn(data, 'load')
    const made = await carryOut(assistant(), data, [])
    expect(made).toEqual({ proposals: [], undo: null, notes: [] })
    expect(load).not.toHaveBeenCalled()
  })

  it('still makes a time block that lands on something already booked, and says so', async () => {
    const { data, assistant, ask } = await signedIn()
    await data.createScheduleItem({ title: 'Dentist', kind: 'appointment', starts_at: '2030-05-06T09:00:00.000Z', ends_at: '2030-05-06T10:00:00.000Z' })
    const plan = ask('accept_plan', { blocks: [{ title: 'Deep work', kind: 'block', starts_at: '2030-05-06T09:30:00.000Z', ends_at: '2030-05-06T11:00:00.000Z' }] })
    const made = await carryOut(assistant(), data, [plan])
    expect(made.proposals[0]!.status).toBe('applied')
    expect((await data.load()).schedule.map((s) => s.title)).toContain('Deep work')
    expect(made.notes).toEqual(['Heads up: “Deep work” overlaps “Dentist”.'])
  })

  it('leaves changes that were already dealt with alone', async () => {
    const { data, assistant, ask } = await signedIn()
    const a = { ...ask('create_list', { name: 'Old' }), status: 'rejected' as const }
    const made = await carryOut(assistant(), data, [a])
    expect(made.proposals).toEqual([a])
    expect((await data.load()).lists.map((l) => l.name)).not.toContain('Old')
  })
})

describe('taking a change back', () => {
  it('removes tasks that were added', async () => {
    const { data, inbox } = await signedIn()
    await roundTrip(data, async () => { await executeAction(data, act('create_tasks', { tasks: [{ list_id: inbox.id, text: 'Dance' }, { list_id: inbox.id, text: 'Sing' }] }), await data.load()) })
  })

  it('brings back a deleted task as it was: list, date, priority and done', async () => {
    const { data, inbox } = await signedIn()
    const t = await data.createTask({ list_id: inbox.id, text: 'Pay rent', due_at: '2030-01-01T09:00:00.000Z', priority: 'high' })
    await data.updateTask(t.id, { is_completed: true })
    await roundTrip(data, async () => { await executeAction(data, act('delete_task', { task_id: t.id }), await data.load()) })
  })

  it('brings back a deleted list with its tasks, and the reminders and schedule entries that belonged to them', async () => {
    const { data } = await signedIn()
    const list = await data.createList('Trip')
    const open = await data.createTask({ list_id: list.id, text: 'Book hotel' })
    const done = await data.createTask({ list_id: list.id, text: 'Buy tickets', due_at: '2030-02-02T08:00:00.000Z' })
    await data.updateTask(done.id, { is_completed: true })
    await data.createReminder({ title: 'Hotel deadline', remind_at: '2030-02-01T08:00:00.000Z', task_id: open.id })
    await data.createScheduleItem({ title: 'Packing', kind: 'block', starts_at: '2030-02-03T08:00:00.000Z', ends_at: '2030-02-03T09:00:00.000Z', task_id: open.id })
    await roundTrip(data, async () => { await executeAction(data, act('delete_list', { list_id: list.id }), await data.load()) })
    // the tasks are inside the new copy of the list, and the reminder points at the new copy of its task
    const s = await data.load()
    const trip = s.lists.find((l) => l.name === 'Trip')!
    const book = s.tasks.find((t) => t.text === 'Book hotel')!
    expect(book.list_id).toBe(trip.id)
    expect(s.reminders.find((r) => r.title === 'Hotel deadline')!.task_id).toBe(book.id)
  })

  it('reopens a task that was completed, and completes one that was reopened', async () => {
    const { data, inbox } = await signedIn()
    const t = await data.createTask({ list_id: inbox.id, text: 'Water plants' })
    await roundTrip(data, async () => { await executeAction(data, act('complete_task', { task_id: t.id }), await data.load()) })
    expect((await data.load()).tasks.find((x) => x.id === t.id)!.is_completed).toBe(false)
    await data.updateTask(t.id, { is_completed: true })
    await roundTrip(data, async () => { await executeAction(data, act('reopen_task', { task_id: t.id }), await data.load()) })
    expect((await data.load()).tasks.find((x) => x.id === t.id)!.is_completed).toBe(true)
  })

  it('sets an edited task back: its words, date and priority', async () => {
    const { data, inbox } = await signedIn()
    const t = await data.createTask({ list_id: inbox.id, text: 'Call Sam', due_at: '2030-03-03T10:00:00.000Z', priority: 'low' })
    await roundTrip(data, async () => {
      await executeAction(data, act('update_task', { task_id: t.id, patch: { text: 'Call Samantha', due_at: null, priority: 'high' } }), await data.load())
    })
    expect((await data.load()).tasks.find((x) => x.id === t.id)).toMatchObject({ text: 'Call Sam', due_at: '2030-03-03T10:00:00.000Z', priority: 'low' })
  })

  it('sets a renamed list back, and removes one that was created', async () => {
    const { data, inbox } = await signedIn()
    await roundTrip(data, async () => { await executeAction(data, act('rename_list', { list_id: inbox.id, name: 'Chores' }), await data.load()) })
    await roundTrip(data, async () => { await executeAction(data, act('create_list', { name: 'Errands' }), await data.load()) })
  })

  it('removes reminders and schedule entries that were added, and brings back ones that were deleted', async () => {
    const { data, inbox } = await signedIn()
    await roundTrip(data, async () => {
      const snap = await data.load()
      await executeAction(data, act('create_reminder', { title: 'Call the bank', remind_at: '2030-04-04T09:00:00.000Z' }), snap)
      await executeAction(data, act('create_event', { events: [{ title: 'Lunch', kind: 'appointment', starts_at: '2030-04-04T12:00:00.000Z', ends_at: '2030-04-04T13:00:00.000Z' }] }), snap)
      await executeAction(data, act('accept_plan', { blocks: [{ title: 'Focus', kind: 'block', starts_at: '2030-04-04T14:00:00.000Z', ends_at: '2030-04-04T15:00:00.000Z' }] }), snap)
    })
    const t = await data.createTask({ list_id: inbox.id, text: 'Anchor' })
    const r = await data.createReminder({ title: 'Ping', remind_at: '2030-04-05T09:00:00.000Z', task_id: t.id })
    const e = await data.createScheduleItem({ title: 'Gym', kind: 'appointment', starts_at: '2030-04-05T07:00:00.000Z', ends_at: '2030-04-05T08:00:00.000Z', task_id: t.id })
    await roundTrip(data, async () => {
      const snap = await data.load()
      await executeAction(data, act('delete_reminder', { reminder_id: r.id }), snap)
      await executeAction(data, act('delete_event', { item_id: e.id }), snap)
    })
  })

  it('puts back a reminder that had already been sent, as sent', async () => {
    const { data, inbox } = await signedIn()
    const t = await data.createTask({ list_id: inbox.id, text: 'Anchor' })
    const r = await data.createReminder({ title: 'Ping', remind_at: '2030-04-05T09:00:00.000Z', task_id: t.id })
    await data.updateReminder(r.id, { status: 'sent' })
    await roundTrip(data, async () => { await executeAction(data, act('delete_task', { task_id: t.id }), await data.load()) })
    expect((await data.load()).reminders.find((x) => x.title === 'Ping')!.status).toBe('sent')
  })

  it('sets back the day hours and the time zone', async () => {
    const { data } = await signedIn()
    await roundTrip(data, async () => {
      await executeAction(data, act('update_settings', { patch: { day_start: '06:30', day_end: '15:00', time_zone: 'Pacific/Auckland' } }), await data.load())
    })
    expect((await data.load()).settings.day_start).not.toBe('06:30')
  })

  it('undoes several changes made together, in any mix', async () => {
    const { data, inbox } = await signedIn()
    const t = await data.createTask({ list_id: inbox.id, text: 'Keep me' })
    await roundTrip(data, async () => {
      const snap = await data.load()
      await executeAction(data, act('create_tasks', { tasks: [{ list_id: inbox.id, text: 'New one' }] }), snap)
      await executeAction(data, act('update_task', { task_id: t.id, patch: { text: 'Changed' } }), snap)
      await executeAction(data, act('create_list', { name: 'Fresh' }), snap)
    })
  })

  it('says how much it could not put back, and carries on with the rest, instead of claiming it is undone', async () => {
    const { data, inbox } = await signedIn()
    const before = await data.load()
    await executeAction(data, act('create_tasks', { tasks: [{ list_id: inbox.id, text: 'A' }, { list_id: inbox.id, text: 'B' }] }), before)
    const after = await data.load()
    const real = data.deleteTask.bind(data)
    let n = 0
    vi.spyOn(data, 'deleteTask').mockImplementation(async (id) => {
      n += 1
      if (n === 1) throw new ServiceError('storage is down')
      return real(id)
    })
    await expect(undoChange(data, before, after)).rejects.toThrow(/could not put back one part/)
    expect((await data.load()).tasks).toHaveLength(1) // the other one was still taken away
  })
})
