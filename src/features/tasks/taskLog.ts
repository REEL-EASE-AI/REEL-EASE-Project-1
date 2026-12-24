import { addDays, wallOf } from '../../lib/dates'

/**
 * What the Progress chart needs beyond the tasks themselves. Tasks have no "cancelled" state: a task that is deleted before it is done is
 * simply gone, and with it the day it was added. So that the chart can still show it, the app counts each such task here, by the day it was
 * cancelled and by the day it was added. Like the task history, the counts are kept on this device (a task deleted on another device is not
 * counted here), and only the last 400 days are kept.
 */
export interface TaskLog {
  /** How many tasks were cancelled on each day ("2026-12-24"). */
  cancelled: Record<string, number>
  /** How many of the tasks cancelled since were added on each day: they were added, so the chart still counts them as added. */
  made: Record<string, number>
}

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
    const raw = JSON.parse(localStorage.getItem(key(userId)) ?? '{}') as { cancelled?: unknown; made?: unknown } | null
    return { cancelled: counts(raw?.cancelled), made: counts(raw?.made) }
  } catch {
    return { cancelled: {}, made: {} }
  }
}

function write(userId: string, log: TaskLog) {
  const cutoff = dayKey(addDays(new Date(), -KEEP_DAYS))
  const keep = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).filter(([day, n]) => day >= cutoff && n > 0))
  const next = { cancelled: keep(log.cancelled), made: keep(log.made) }
  try {
    if (Object.keys(next.cancelled).length || Object.keys(next.made).length) localStorage.setItem(key(userId), JSON.stringify(next))
    else localStorage.removeItem(key(userId))
  } catch { /* private mode: the counts last until the page is closed, or are not kept */ }
  window.dispatchEvent(new Event(TASK_LOG_CHANGED))
}

/**
 * Counts tasks as cancelled: deleted before they were done. A task that was done is not cancelled, and is left out, so every task the app
 * deletes can be passed here as it is.
 */
export function recordCancelled(userId: string, tasks: Array<{ created_at: string; is_completed: boolean }>, at = new Date()): number {
  const open = tasks.filter((t) => !t.is_completed)
  if (!open.length) return 0
  const log = loadTaskLog(userId)
  const today = dayKey(at)
  for (const t of open) {
    log.cancelled[today] = (log.cancelled[today] ?? 0) + 1
    const made = dayKey(new Date(t.created_at))
    log.made[made] = (log.made[made] ?? 0) + 1
  }
  write(userId, log)
  return open.length
}

/** For a deletion that was taken back: the task is a task again, so it was not cancelled. */
export function forgetCancelled(userId: string, tasks: Array<{ created_at: string; is_completed: boolean }>, at = new Date()) {
  const open = tasks.filter((t) => !t.is_completed)
  if (!open.length) return
  const log = loadTaskLog(userId)
  const days = [dayKey(at), dayKey(addDays(at, -1))] // taken back within moments, so today, or yesterday when midnight came between
  const take = (m: Record<string, number>, day: string) => { if ((m[day] ?? 0) > 0) { m[day]! -= 1; return true } return false }
  for (const t of open) {
    if (days.some((d) => take(log.cancelled, d))) take(log.made, dayKey(new Date(t.created_at)))
  }
  write(userId, log)
}
