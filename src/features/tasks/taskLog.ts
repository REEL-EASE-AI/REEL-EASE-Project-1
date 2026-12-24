import { addDays, wallOf } from '../../lib/dates'
import { loadDeleted } from './taskHistory'

/**
 * What the Progress chart needs beyond the tasks themselves. A deleted task is simply gone, and with it the day it was added and the day it
 * was completed. So that the chart can still show it, the app counts each task it deletes here: by the day it was deleted, and by the day it
 * was added and the day it was completed, because the chart still counts it as added (and as completed, if it was). Like the task history,
 * the counts are kept on this device (a task deleted on another device is not counted here), and only the last 400 days are kept.
 */
export interface TaskLog {
  /** How many tasks were deleted on each day ("2026-12-24"), whether they were done or not. */
  deleted: Record<string, number>
  /** How many of the tasks deleted since were added on each day: they were added, so the chart still counts them as added. */
  made: Record<string, number>
  /** How many of the tasks deleted since were completed on each day: they were completed, so the chart still counts them as completed. */
  done: Record<string, number>
  /** The deletions made before the counts were kept have been read from the task history once. */
  backfilled: boolean
}

/** What the log needs to know of a task. */
type Gone = { created_at: string; completed_at: string | null }

/** Sent on the window whenever the counts change, so a chart that is open stays current. */
export const TASK_LOG_CHANGED = 'taskflow:task-log'
const KEEP_DAYS = 400
const key = (userId: string) => `taskflow.task-log.${userId}`
const two = (n: number) => String(n).padStart(2, '0')

/** The day a moment falls on, in the zone in use, written "2026-12-24". */
export function dayKey(d: Date): string {
  const w = wallOf(d)
  return `${w.year}-${two(w.month + 1)}-${two(w.day)}`
}

function counts(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (raw && typeof raw === 'object') {
    for (const [day, n] of Object.entries(raw as Record<string, unknown>)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && typeof n === 'number' && Number.isFinite(n) && n >= 1) out[day] = Math.floor(n)
    }
  }
  return out
}

/** The counts, with a damaged or missing value reading as none. */
export function loadTaskLog(userId: string): TaskLog {
  try {
    // "cancelled" is what the first version called the tasks deleted before they were done: they are deleted tasks all the same.
    const raw = JSON.parse(localStorage.getItem(key(userId)) ?? '{}') as { deleted?: unknown; cancelled?: unknown; made?: unknown; done?: unknown; backfilled?: unknown } | null
    return { deleted: counts(raw?.deleted ?? raw?.cancelled), made: counts(raw?.made), done: counts(raw?.done), backfilled: raw?.backfilled === true }
  } catch {
    return { deleted: {}, made: {}, done: {}, backfilled: false }
  }
}

function write(userId: string, log: TaskLog) {
  const cutoff = dayKey(addDays(new Date(), -KEEP_DAYS))
  const keep = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).filter(([day, n]) => day >= cutoff && n > 0))
  const next = { deleted: keep(log.deleted), made: keep(log.made), done: keep(log.done), backfilled: log.backfilled }
  try {
    if (next.backfilled || Object.keys(next.deleted).length || Object.keys(next.made).length || Object.keys(next.done).length) localStorage.setItem(key(userId), JSON.stringify(next))
    else localStorage.removeItem(key(userId))
  } catch { /* private mode: the counts last until the page is closed, or are not kept */ }
  window.dispatchEvent(new Event(TASK_LOG_CHANGED))
}

const bump = (m: Record<string, number>, day: string) => { m[day] = (m[day] ?? 0) + 1 }

/**
 * Counts tasks as deleted, whether they were done or not, so every task the app deletes (from My Tasks, with its list, or at ORA's hand) can be
 * passed here as it is.
 */
export function recordDeletions(userId: string, tasks: Gone[], at = new Date()): number {
  if (!tasks.length) return 0
  const log = loadTaskLog(userId)
  const today = dayKey(at)
  for (const t of tasks) {
    bump(log.deleted, today)
    bump(log.made, dayKey(new Date(t.created_at)))
    if (t.completed_at) bump(log.done, dayKey(new Date(t.completed_at)))
  }
  write(userId, log)
  return tasks.length
}

/** For a deletion that was taken back: the task is a task again, so it was not deleted. */
export function forgetDeletions(userId: string, tasks: Gone[], at = new Date()) {
  if (!tasks.length) return
  const log = loadTaskLog(userId)
  const days = [dayKey(at), dayKey(addDays(at, -1))] // taken back within moments, so today, or yesterday when midnight came between
  const take = (m: Record<string, number>, day: string) => { if ((m[day] ?? 0) > 0) { m[day]! -= 1; return true } return false }
  for (const t of tasks) {
    if (!days.some((d) => take(log.deleted, d))) continue
    take(log.made, dayKey(new Date(t.created_at)))
    if (t.completed_at) take(log.done, dayKey(new Date(t.completed_at)))
  }
  write(userId, log)
}

/**
 * The tasks deleted before the counts were kept are in the task history of this device (what was deleted, and when), so the first time the chart
 * opens it reads them in, once. A day that already has more deletions counted keeps its count, so nothing is counted twice. The history does not
 * know when those tasks were added or completed, so they are counted as deleted only.
 */
export function ensureBackfilled(userId: string) {
  const log = loadTaskLog(userId)
  if (log.backfilled) return
  const byDay: Record<string, number> = {}
  for (const d of loadDeleted(userId)) {
    const when = new Date(d.at)
    if (!Number.isNaN(when.getTime())) bump(byDay, dayKey(when))
  }
  for (const [day, n] of Object.entries(byDay)) log.deleted[day] = Math.max(log.deleted[day] ?? 0, n)
  log.backfilled = true
  write(userId, log)
}
