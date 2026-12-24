import { addDays, atWall, dateText, startOfDay, wallOf } from '../../lib/dates'
import { dayKey, type TaskLog } from '../tasks/taskLog'

/** How far back the Progress chart looks. */
export type Range = '7d' | '1m' | '4m' | '1y'

export const RANGES: ReadonlyArray<{ id: Range; label: string; long: string; title: string }> = [
  { id: '7d', label: '7D', long: 'Last 7 days', title: 'Tasks in the last 7 days' },
  { id: '1m', label: '1M', long: 'Last month', title: 'Tasks in the last month' },
  { id: '4m', label: '4M', long: 'Last 4 months', title: 'Tasks in the last 4 months' },
  { id: '1y', label: '1Y', long: 'Last year', title: 'Tasks in the last year' },
]

/** One bar group: the tasks added, completed and cancelled in a stretch of days. */
export interface Bucket {
  key: string
  /** Under the bars. */
  label: string
  /** In the tooltip and for a screen reader. */
  long: string
  /** The last day of the last 7 days: it is marked under the bars. */
  today?: boolean
  added: number
  completed: number
  cancelled: number
}

interface Span { start: Date; end: Date; label: string; long: string; today?: boolean }

/**
 * The stretches of days the chart groups by, ending with today: the last 7 days a day each, named by the first letter of the day (S M T W T F S);
 * the last 30 days in six stretches of five; the last four and the last twelve months (this one included) a month each, so the bars are never too
 * thin to see.
 */
function spans(range: Range, now: Date): Span[] {
  const today = startOfDay(now)
  const day = (d: Date) => dateText(d, { day: 'numeric', month: 'short' })
  if (range === '7d') {
    return Array.from({ length: 7 }, (_, i) => {
      const start = addDays(today, i - 6)
      const last = i === 6
      return { start, end: addDays(start, 1), label: dateText(start, { weekday: 'narrow' }), today: last, long: last ? 'Today' : dateText(start, { weekday: 'long', day: 'numeric', month: 'short' }) }
    })
  }
  if (range === '1m') {
    const first = addDays(today, -29)
    return Array.from({ length: 6 }, (_, i) => {
      const start = addDays(first, i * 5)
      const end = addDays(start, 5)
      return { start, end, label: day(start), long: `${day(start)} to ${day(addDays(end, -1))}` }
    })
  }
  const months = range === '4m' ? 4 : 12
  const w = wallOf(now)
  return Array.from({ length: months }, (_, i) => {
    const back = months - 1 - i
    const start = atWall(w.year, w.month - back, 1)
    const end = atWall(w.year, w.month - back + 1, 1)
    // Twelve names do not fit under the bars on a phone, so a year is J F M A M J J A S O N D.
    return { start, end, label: dateText(start, { month: months === 12 ? 'narrow' : 'short' }), long: dateText(start, { month: 'long', year: 'numeric' }) }
  })
}

/**
 * What to draw. Added counts the tasks added in each stretch that are still tasks, and those cancelled since. Completed counts the tasks completed
 * in it, and Cancelled the tasks deleted before they were done (see taskLog).
 */
export function buildSeries(range: Range, tasks: ReadonlyArray<{ created_at: string; completed_at: string | null }>, log: TaskLog, now = new Date()): Bucket[] {
  const tomorrow = addDays(startOfDay(now), 1).getTime()
  return spans(range, now).map((s) => {
    const from = s.start.getTime()
    const to = s.end.getTime()
    const within = (iso: string | null) => { if (!iso) return false; const t = Date.parse(iso); return t >= from && t < to }
    let made = 0
    let cancelled = 0
    // The log counts by day; days to come have no counts, so a month that has not finished is read only up to today.
    for (let d = s.start; d.getTime() < Math.min(to, tomorrow); d = addDays(d, 1)) {
      const k = dayKey(d)
      made += log.made[k] ?? 0
      cancelled += log.cancelled[k] ?? 0
    }
    return {
      key: s.start.toISOString(),
      label: s.label,
      long: s.long,
      today: s.today,
      added: tasks.filter((t) => within(t.created_at)).length + made,
      completed: tasks.filter((t) => within(t.completed_at)).length,
      cancelled,
    }
  })
}
