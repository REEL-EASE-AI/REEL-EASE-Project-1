import type { Task } from '../../types'

/** A task you tick off stays in the panel for this long, then slips away (it is still in My Tasks). */
export const DONE_STAYS_MS = 60_000
/** When each task was ticked in this browser. Module level so it survives switching tabs or pages. */
export const tickedAt = new Map<string, number>()
export const visibleUntil = (t: Task) => (tickedAt.get(t.id) ?? (t.completed_at ? new Date(t.completed_at).getTime() : 0)) + DONE_STAYS_MS

const dueAt = (t: Task) => (t.due_at ? Date.parse(t.due_at) : Infinity)

/**
 * What the panel lists: every open task, whatever day it is due and whether it has a date at all, however it was added (by hand, or
 * by Taskflo AI (ORA), which often sets a day for tomorrow or later), then tasks ticked off in the last minute. A task must never be
 * left out because of its date. Soonest first: overdue, then today, then later days; the ones with no date come last.
 */
export function panelTasks(tasks: Task[], now: Date): Task[] {
  return tasks
    .filter((t) => !t.is_completed || visibleUntil(t) > now.getTime())
    .sort((a, b) => (dueAt(a) < dueAt(b) ? -1 : dueAt(a) > dueAt(b) ? 1 : 0))
}
