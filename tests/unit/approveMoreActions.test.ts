import { executeAction } from '../../src/services/actions'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'
import type { AiAction } from '../../src/types'

/**
 * Approving what Taskflo AI (ORA) proposed, in demo mode: each approval goes through the same data service as the rest of the app,
 * so the result is what is really stored. These are the kinds added when ORA learned to do more than tasks.
 */

const act = (kind: AiAction['kind'], payload: Record<string, unknown>): AiAction => ({
  id: crypto.randomUUID(), kind, summary: 's', payload, status: 'proposed', error: null, created_at: new Date().toISOString(),
})

async function signedIn() {
  localStorage.clear()
  await backend.auth.register('approve@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('approve@example.com', peekDemoCode('approve@example.com')!, '')
  const data = backend.data(me.id)
  const run = async (a: AiAction) => executeAction(data, a, await data.load())
  return { data, run }
}

describe('approving more than tasks', () => {
  it('creates, renames and deletes a list', async () => {
    const { data, run } = await signedIn()
    await run(act('create_list', { name: 'Errands' }))
    let lists = (await data.load()).lists
    const made = lists.find((l) => l.name === 'Errands')
    expect(made).toBeDefined()
    await run(act('rename_list', { list_id: made!.id, name: 'Chores' }))
    lists = (await data.load()).lists
    expect(lists.map((l) => l.name)).toContain('Chores')
    expect(lists.map((l) => l.name)).not.toContain('Errands')
    await run(act('delete_list', { list_id: made!.id }))
    expect((await data.load()).lists.map((l) => l.name)).not.toContain('Chores')
  })

  it('adds appointments marked as ORA\'s, and removes one', async () => {
    const { data, run } = await signedIn()
    await run(act('create_event', { events: [{ title: 'Dentist', starts_at: '2026-12-21T09:00:00.000Z', ends_at: '2026-12-21T10:00:00.000Z', kind: 'event' }] }))
    const item = (await data.load()).schedule.find((i) => i.title === 'Dentist')
    expect(item).toBeDefined()
    expect(item!.source).toBe('ai')
    await run(act('delete_event', { item_id: item!.id }))
    expect((await data.load()).schedule.find((i) => i.title === 'Dentist')).toBeUndefined()
  })

  it('removes a reminder', async () => {
    const { data, run } = await signedIn()
    const r = await data.createReminder({ title: 'Call mum', remind_at: '2026-12-21T09:00:00.000Z' })
    await run(act('delete_reminder', { reminder_id: r.id }))
    expect((await data.load()).reminders.find((x) => x.id === r.id)).toBeUndefined()
  })

  it('changes the person\'s own settings, and keeps the other preferences when it sets the time zone', async () => {
    const { data, run } = await signedIn()
    await data.saveSettings({ preferences: { oraNotify: false } })
    await run(act('update_settings', { patch: { display_name: 'Ada', time_zone: 'Africa/Lagos' } }))
    const s = (await data.load()).settings
    expect(s.display_name).toBe('Ada')
    expect(s.preferences?.timeZone).toBe('Africa/Lagos')
    expect(s.preferences?.oraNotify).toBe(false) // what was set before is still set
  })

  it('refuses a proposal with nothing in it, rather than saying it worked', async () => {
    const { run } = await signedIn()
    await expect(run(act('create_event', { events: [] }))).rejects.toThrow(/Nothing to schedule/)
    await expect(run(act('create_tasks', { tasks: [] }))).rejects.toThrow(/Nothing to add/)
  })
})
