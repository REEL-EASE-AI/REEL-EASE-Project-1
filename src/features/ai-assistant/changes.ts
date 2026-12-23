import { conflictsWithExisting } from '../../lib/plan'
import type { AiAction, NewScheduleInput, Snapshot, TaskPatch, UserSettings } from '../../types'
import type { AssistantService, DataService } from '../../services/types'
import { ServiceError } from '../../services/types'

/** How long a change ORA has made can be taken back from the chat. After this it cannot be undone there. */
export const UNDO_WINDOW_MS = 30_000

/** What it takes to put things back: the data as it was before the change and as it was right after it. */
export interface Undoable {
  /** When the chance to undo ends (milliseconds since 1970). */
  until: number
  before: Snapshot
  after: Snapshot
  /** The activity entries that were made, so the log can say they were undone. */
  ids: string[]
}

export interface Made {
  /** The changes, as they now stand: done, or not done with the reason. */
  proposals: AiAction[]
  /** Set when something was changed and can be taken back. */
  undo: Undoable | null
  /** Things worth telling the person after the fact (a new time block that overlaps something already booked). */
  notes: string[]
}

/**
 * Makes what the assistant asked for, at once, and keeps what is needed to take it back for 30 seconds.
 * Each change goes through the same checked path as an approved one used to (ownership, validation, the server's own refusal while
 * ORA is paused), so a change that is refused is reported as not done, never as done.
 */
export async function carryOut(assistant: AssistantService, data: DataService, proposals: AiAction[]): Promise<Made> {
  const todo = proposals.filter((p) => p.status === 'proposed')
  if (!todo.length) return { proposals, undo: null, notes: [] }

  const before = await data.load()
  // A time block that lands on something already booked is still made, and the person is told, so they can undo it or move it.
  const notes: string[] = []
  for (const p of todo) {
    if (p.kind !== 'accept_plan') continue
    const blocks = ((p.payload as { blocks?: NewScheduleInput[] }).blocks ?? [])
    for (const c of conflictsWithExisting(blocks, before.schedule)) notes.push(`Heads up: “${c.a.title}” overlaps “${c.b.title}”.`)
  }

  const results = new Map<string, AiAction>()
  for (const p of todo) {
    try {
      results.set(p.id, await assistant.apply(p.id, before))
    } catch (e) {
      // Show what the server says really happened to it, or failed with the reason.
      results.set(p.id, e instanceof ServiceError && e.action
        ? e.action
        : { ...p, status: 'failed', error: e instanceof Error ? e.message : 'It did not go through' })
    }
  }
  const made = proposals.map((p) => results.get(p.id) ?? p)
  const ids = made.filter((p) => results.has(p.id) && p.status === 'applied').map((p) => p.id)
  if (!ids.length) return { proposals: made, undo: null, notes }

  let after: Snapshot
  try {
    after = await data.load()
  } catch {
    return { proposals: made, undo: null, notes } // done, but there is no way to say exactly what to put back
  }
  return { proposals: made, undo: { until: Date.now() + UNDO_WINDOW_MS, before, after, ids }, notes }
}

const byId = <T extends { id: string }>(xs: T[]) => new Map(xs.map((x) => [x.id, x]))

/**
 * Puts the data back as it was before a change, by comparing the two snapshots, so it works for every kind of change the same way.
 * What the change added is taken away. What it deleted is made again (as a new copy: the original cannot be given back its old id, and
 * a task keeps its list, a reminder its task). What it edited is set back.
 *
 * Anything else changed between the two snapshots by someone else in those seconds is put back too. It carries on after a part fails and
 * then says how many parts it could not put back, so it is never reported as undone when it was not.
 */
export async function undoChange(data: DataService, before: Snapshot, after: Snapshot): Promise<void> {
  const was = { lists: byId(before.lists), tasks: byId(before.tasks), schedule: byId(before.schedule), reminders: byId(before.reminders) }
  const is = { lists: byId(after.lists), tasks: byId(after.tasks), schedule: byId(after.schedule), reminders: byId(after.reminders) }
  let failed = 0
  const attempt = async (step: () => Promise<unknown>) => {
    try { await step() } catch { failed += 1 }
  }

  // What was deleted comes back first, so that what refers to it (a task to its list, a reminder to its task) has something to point at.
  const listMap = new Map<string, string>()
  const taskMap = new Map<string, string>()
  for (const l of before.lists) {
    if (is.lists.has(l.id)) continue
    await attempt(async () => { listMap.set(l.id, (await data.createList(l.name)).id) })
  }
  for (const t of before.tasks) {
    if (is.tasks.has(t.id)) continue
    const listId = listMap.get(t.list_id) ?? t.list_id
    await attempt(async () => {
      const made = await data.createTask({ list_id: listId, text: t.text, due_at: t.due_at, priority: t.priority })
      taskMap.set(t.id, made.id)
      if (t.is_completed) await data.updateTask(made.id, { is_completed: true })
    })
  }
  for (const s of before.schedule) {
    // One that is still there but belonged to a task that was deleted has lost that link (or points at the old, gone task). Schedule
    // entries cannot be edited, so it is made again, linked to the task's new copy.
    const relink = is.schedule.has(s.id) && s.task_id !== null && taskMap.has(s.task_id)
    if (is.schedule.has(s.id) && !relink) continue
    await attempt(async () => {
      if (relink) await data.deleteScheduleItem(s.id)
      await data.createScheduleItem({
        title: s.title, kind: s.kind, starts_at: s.starts_at, ends_at: s.ends_at, source: s.source, venue: s.venue ?? null,
        task_id: s.task_id ? taskMap.get(s.task_id) ?? s.task_id : null,
      })
    })
  }
  for (const r of before.reminders) {
    if (is.reminders.has(r.id)) continue
    await attempt(async () => {
      const made = await data.createReminder({ title: r.title, remind_at: r.remind_at, task_id: r.task_id ? taskMap.get(r.task_id) ?? r.task_id : null })
      if (r.status !== 'pending') await data.updateReminder(made.id, { status: r.status })
    })
  }

  // What was edited is set back.
  for (const l of before.lists) {
    const now = is.lists.get(l.id)
    if (now && now.name !== l.name) await attempt(() => data.renameList(l.id, l.name))
  }
  for (const t of before.tasks) {
    const now = is.tasks.get(t.id)
    if (!now) continue
    const patch: TaskPatch = {}
    if (now.text !== t.text) patch.text = t.text
    if (now.is_completed !== t.is_completed) patch.is_completed = t.is_completed
    if (now.due_at !== t.due_at) patch.due_at = t.due_at
    if (now.priority !== t.priority) patch.priority = t.priority
    if (now.list_id !== t.list_id) patch.list_id = listMap.get(t.list_id) ?? t.list_id
    if (Object.keys(patch).length) await attempt(() => data.updateTask(t.id, patch))
  }
  for (const r of before.reminders) {
    const now = is.reminders.get(r.id)
    if (!now) continue
    const patch: { title?: string; remind_at?: string; status?: typeof r.status } = {}
    if (now.title !== r.title) patch.title = r.title
    if (now.remind_at !== r.remind_at) patch.remind_at = r.remind_at
    if (now.status !== r.status) patch.status = r.status
    if (Object.keys(patch).length) await attempt(() => data.updateReminder(r.id, patch))
  }

  // What was added is taken away: the things that hang off a task first, then tasks, then lists.
  for (const s of after.schedule) if (!was.schedule.has(s.id)) await attempt(() => data.deleteScheduleItem(s.id))
  for (const r of after.reminders) if (!was.reminders.has(r.id)) await attempt(() => data.deleteReminder(r.id))
  for (const t of after.tasks) if (!was.tasks.has(t.id)) await attempt(() => data.deleteTask(t.id))
  for (const l of after.lists) if (!was.lists.has(l.id)) await attempt(() => data.deleteList(l.id))

  // The settings a change can reach.
  const patch: Record<string, unknown> = {}
  for (const k of ['display_name', 'day_start', 'day_end'] as const) {
    if (before.settings[k] !== after.settings[k]) patch[k] = before.settings[k]
  }
  if (JSON.stringify(before.settings.preferences ?? {}) !== JSON.stringify(after.settings.preferences ?? {})) {
    patch.preferences = before.settings.preferences ?? {}
  }
  if (Object.keys(patch).length) await attempt(() => data.saveSettings(patch as Partial<UserSettings>))

  if (failed) {
    throw new ServiceError(`I could not put back ${failed === 1 ? 'one part' : `${failed} parts`} of that. Please check your tasks.`)
  }
}
