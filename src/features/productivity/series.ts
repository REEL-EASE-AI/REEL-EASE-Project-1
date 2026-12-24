import { addDays, dateText, startOfDay } from '../../lib/dates'
import { dayKey, type TaskLog } from '../tasks/taskLog'

/** How far back the Progress chart looks. */
export type Range = '1w' | '2w' | '1m'

export const RANGES: ReadonlyArray<{ id: Range; label: string; long: string }> = [
  { id: '1w', label: '1W', long: 'Last 7 days' },
  { id: '2w', label: '2W', long: 'Last 14 days' },
  { id: '1m', label: '1M', long: 'Last month' },
]

/** One bar group: the tasks added, completed and deleted in a stretch of days. */
export interface Bucket {
  key: string
  /** Under the bars. */
  label: string
  /** In the tooltip and for a screen reader. */
  long: string
  /** The last day of the days shown a day each: it is marked under the bars. */
  today?: boolean
  added: number
  completed: number
  deleted: number
}

interface Span { start: Date; end: Date; label: string; long: string; today?: boolean }

/**
 * The stretches of days the chart groups by, ending with today: the last 7 or 14 days a day each, named by the first letter of the day (S M T W T F S);
 * the last 30 days in six stretches of five, so the bars are never too thin to see.
 */
function spans(range: Range, now: Date): Span[] {
  const today = startOfDay(now)
  const day = (d: Date) => dateText(d, { day: 'numeric', month: 'short' })
  if (range === '1w' || range === '2w') {
    const days = range === '1w' ? 7 : 14
    return Array.from({ length: days }, (_, i) => {
      const start = addDays(today, i - (days - 1))
      const last = i === days - 1
      return { start, end: addDays(start, 1), label: dateText(start, { weekday: 'narrow' }), today: last, long: last ? 'Today' : dateText(start, { weekday: 'long', day: 'numeric', month: 'short' }) }
    })
  }
  const first = addDays(today, -29)
  return Array.from({ length: 6 }, (_, i) => {
    const start = addDays(first, i * 5)
    const end = addDays(start, 5)
    return { start, end, label: day(start), long: `${day(start)} to ${day(addDays(end, -1))}` }
  })
}

/**
 * What to draw. Added counts the tasks added in each stretch that are still tasks, and those deleted since. Completed counts the tasks completed
 * in it, again with those deleted since, and Deleted the tasks deleted in it, done or not (see taskLog).
 */
export function buildSeries(range: Range, tasks: ReadonlyArray<{ created_at: string; completed_at: string | null }>, log: TaskLog, now = new Date()): Bucket[] {
  const tomorrow = addDays(startOfDay(now), 1).getTime()
  return spans(range, now).map((s) => {
    const from = s.start.getTime()
    const to = s.end.getTime()
    const within = (iso: string | null) => { if (!iso) return false; const t = Date.parse(iso); return t >= from && t < to }
    let made = 0
    let done = 0
    let deleted = 0
    // The log counts by day; days to come have no counts, so a month that has not finished is read only up to today.
    for (let d = s.start; d.getTime() < Math.min(to, tomorrow); d = addDays(d, 1)) {
      const k = dayKey(d)
      made += log.made[k] ?? 0
      done += log.done[k] ?? 0
      deleted += log.deleted[k] ?? 0
    }
    return {
      key: s.start.toISOString(),
      label: s.label,
      long: s.long,
      today: s.today,
      added: tasks.filter((t) => within(t.created_at)).length + made,
      completed: tasks.filter((t) => within(t.completed_at)).length + done,
      deleted,
    }
  })
}
