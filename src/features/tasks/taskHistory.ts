import type { Snapshot, Task } from '../../types'

/**
 * Tasks have no "cancelled" state, and a deleted task is simply gone. So that the history can show what was dropped, the app writes
 * each task it deletes (from My Tasks, or at Taskflo AI (ORA)'s hand) into a short list kept on this device. Completed tasks need no
 * such list: they are still tasks, and the history reads them from the data.
 */
export interface DeletedTask { id: string; text: string; list: string; at: string }

/** Sent on the window whenever the list changes, so a history that is open stays current. */
export const TASK_HISTORY_CHANGED = 'taskflow:task-history'
/** How many deleted tasks are kept on this device: far more than anyone deletes (a few hundred bytes each), but still within what the browser lets a page store. */
const MAX = 5000
const key = (userId: string) => `taskflow.task-history.${userId}`

/** The deleted tasks, newest first. A damaged or missing value reads as none. */
export function loadDeleted(userId: string): DeletedTask[] {
  try {
    const raw = JSON.parse(localStorage.getItem(key(userId)) ?? '[]') as unknown
    if (!Array.isArray(raw)) return []
    return raw.filter((d): d is DeletedTask => !!d && typeof d.id === 'string' && typeof d.text === 'string' && typeof d.list === 'string' && typeof d.at === 'string')
  } catch {
    return []
  }
}

function write(userId: string, list: DeletedTask[]) {
  try {
    if (list.length) localStorage.setItem(key(userId), JSON.stringify(list.slice(0, MAX)))
    else localStorage.removeItem(key(userId))
  } catch { /* private mode: the list lasts until the page is closed, or is not kept */ }
  window.dispatchEvent(new Event(TASK_HISTORY_CHANGED))
}

export function recordDeleted(userId: string, tasks: Array<{ id: string; text: string; list: string }>, at = new Date().toISOString()) {
  if (!tasks.length) return
  const now = tasks.map((t) => ({ id: t.id, text: t.text, list: t.list, at }))
  const ids = new Set(now.map((t) => t.id))
  write(userId, [...now, ...loadDeleted(userId).filter((d) => !ids.has(d.id))])
}

/** For a deletion that was taken back: the task is a task again, so it is not history. */
export function forgetDeleted(userId: string, ids: string[]) {
  if (!ids.length) return
  const drop = new Set(ids)
  const left = loadDeleted(userId).filter((d) => !drop.has(d.id))
  if (left.length !== loadDeleted(userId).length) write(userId, left)
}

export function clearDeleted(userId: string) {
  write(userId, [])
}

/** The same tasks as they were (the day each was added, whether it was done): what the Progress chart counts as deleted. */
export function deletedTasksBetween(before: Snapshot, after: Snapshot): Task[] {
  const still = new Set(after.tasks.map((t) => t.id))
  return before.tasks.filter((t) => !still.has(t.id))
}

/** The tasks that are in `before` and not in `after`: what a change deleted. */
export function deletedBetween(before: Snapshot, after: Snapshot): Array<{ id: string; text: string; list: string }> {
  const still = new Set(after.tasks.map((t) => t.id))
  const lists = new Map(before.lists.map((l) => [l.id, l.name]))
  return before.tasks.filter((t) => !still.has(t.id)).map((t) => ({ id: t.id, text: t.text, list: lists.get(t.list_id) ?? '' }))
}
