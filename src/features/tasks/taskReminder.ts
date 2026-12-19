import type { Reminder } from '../../types'
import { fromLocalInput } from '../../lib/dates'

/** The reminder a task still has to come: the earliest one waiting. A reminder that was sent is over, so it does not count. */
export function pendingReminder(reminders: Reminder[], taskId: string): Reminder | undefined {
  return reminders.filter((r) => r.task_id === taskId && r.status === 'pending').sort((a, b) => a.remind_at.localeCompare(b.remind_at))[0]
}

export type ReminderCheck = { ok: true; iso: string | null } | { ok: false; error: string }

/**
 * What was typed in a "Remind me" box. Empty means no reminder. A time that has gone by is refused (it would go off at once), except
 * a reminder already set that is left as it is.
 */
export function checkReminderTime(value: string, current?: Reminder, now = Date.now()): ReminderCheck {
  if (!value) return { ok: true, iso: null }
  const iso = fromLocalInput(value)
  if (!iso) return { ok: false, error: 'Choose a date and time for the reminder' }
  if (iso === current?.remind_at) return { ok: true, iso }
  if (new Date(iso).getTime() <= now) return { ok: false, error: 'Choose a reminder time that has not passed yet' }
  return { ok: true, iso }
}

interface Reminders {
  reminders: Reminder[]
  createReminder(input: { title: string; remind_at: string; task_id?: string | null }): Promise<Reminder>
  updateReminder(id: string, patch: Partial<Pick<Reminder, 'remind_at' | 'status' | 'title'>>): Promise<void>
  deleteReminder(id: string): Promise<void>
}

/**
 * Makes the task's reminder what the person chose: set, moved, worded as the task now is, or removed. `whenIso` is the checked time,
 * or null for none.
 */
export async function syncTaskReminder(store: Reminders, task: { id: string; text: string }, whenIso: string | null): Promise<void> {
  const current = pendingReminder(store.reminders, task.id)
  if (!whenIso) {
    if (current) await store.deleteReminder(current.id)
    return
  }
  if (!current) {
    await store.createReminder({ title: task.text, remind_at: whenIso, task_id: task.id })
    return
  }
  if (current.remind_at !== whenIso || current.title !== task.text) await store.updateReminder(current.id, { remind_at: whenIso, title: task.text })
}
