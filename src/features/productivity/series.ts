import { addDays, atWall, dateText, monthOf, sameDay, startOfDay, startOfWeek, wallOf } from '../../lib/dates'
import { dayKey, type TaskLog } from '../tasks/taskLog'

/** How far back the bars of the Productivity page look. */
export type Range = '1w' | '2w' | '1m'

export const RANGES: ReadonlyArray<{ id: Range; label: string; long: string; days: number }> = [
  { id: '1w', label: '1W', long: 'Last 7 days', days: 7 },
  { id: '2w', label: '2W', long: 'Last 14 days', days: 14 },
  { id: '1m', label: '1M', long: 'Last 30 days', days: 30 },
]

/** The activity grid on the profile covers a year, and on a phone the last six months. */
export const YEAR = 365
export const PHONE_MONTHS = 6

/** The days in the last `months` calendar months, the current one so far: from the 1st of the month `months - 1` back, through today. */
export function daysInLastMonths(months: number, now = new Date()): number {
  const w = wallOf(now)
  const first = atWall(w.year, w.month - (months - 1), 1)
  return Math.round((startOfDay(now).getTime() - first.getTime()) / 86_400_000) + 1
}

/** What a day counts: the tasks added, completed and deleted on it, and the times Taskflo was opened on it (a check-in). */
export type Measure = 'added' | 'completed' | 'deleted' | 'visits'

/** One day: the tasks added, completed and deleted on it, and the visits kept for it (the days `buildDays` makes have none: see `buildVisitDays`). */
export interface Day {
  date: Date
  key: string
  added: number
  completed: number
  deleted: number
  visits: number
}

/** One square of the grid. */
export interface Cell {
  key: string
  /** In the tooltip and for a screen reader: "Today", or "Wednesday 23 Dec". */
  long: string
  value: number
}

export interface Grid {
  /** One column for each week, Monday first, with seven places each: a place is empty before the first day shown and after today. */
  weeks: Array<Array<Cell | null>>
  /** The name of a month, over the first column it has. */
  months: Array<{ col: number; name: string }>
  /** The most any day has: the darkest square. At least 1. */
  max: number
}

/**
 * What to draw: every day of the last `length` days, ending today. Added counts the tasks added that day that are still tasks, and those deleted since. Completed counts
 * the tasks completed that day, again with those deleted since, and Deleted the tasks deleted that day, done or not (see taskLog). Days are read in the
 * zone in use, so a late evening in Lagos is still that day.
 */
export function buildDays(length: number, tasks: ReadonlyArray<{ created_at: string; completed_at: string | null }>, log: TaskLog, now = new Date()): Day[] {
  const made = new Map<string, number>()
  const done = new Map<string, number>()
  const bump = (m: Map<string, number>, iso: string | null) => {
    if (!iso) return
    const t = new Date(iso)
    if (Number.isNaN(t.getTime())) return
    const k = dayKey(t)
    m.set(k, (m.get(k) ?? 0) + 1)
  }
  for (const t of tasks) { bump(made, t.created_at); bump(done, t.completed_at) }
  const first = addDays(startOfDay(now), -(length - 1))
  return Array.from({ length }, (_, i) => {
    const date = addDays(first, i)
    const key = dayKey(date)
    return { date, key, added: (made.get(key) ?? 0) + (log.made[key] ?? 0), completed: (done.get(key) ?? 0) + (log.done[key] ?? 0), deleted: log.deleted[key] ?? 0, visits: 0 }
  })
}

/** The last `length` days, ending today, each with the visits kept for it: what the activity map draws. */
export function buildVisitDays(length: number, visits: Readonly<Record<string, number>>, now = new Date()): Day[] {
  const first = addDays(startOfDay(now), -(length - 1))
  return Array.from({ length }, (_, i) => {
    const date = addDays(first, i)
    const key = dayKey(date)
    return { date, key, added: 0, completed: 0, deleted: 0, visits: visits[key] ?? 0 }
  })
}

/** The name of a day in a tooltip and for a screen reader: "Today", or "Wednesday 23 Dec". */
export function longOf(date: Date, now: Date): string {
  return sameDay(date, now) ? 'Today' : dateText(date, { weekday: 'long', day: 'numeric', month: 'short' })
}

/** One bar: the tasks completed on a day. */
export interface Bar {
  key: string
  /** Under the bar: the first letter of the day for a week, the day of the month for longer. */
  label: string
  long: string
  value: number
  today: boolean
}

export function buildBars(days: ReadonlyArray<Day>, now = new Date()): Bar[] {
  const week = days.length <= 7
  return days.map((d) => ({
    key: d.key,
    label: dateText(d.date, week ? { weekday: 'narrow' } : { day: 'numeric' }),
    long: longOf(d.date, now),
    value: d.completed,
    today: sameDay(d.date, now),
  }))
}

/** The days laid out as the grid: weeks across, the days of the week down, the months named along the top. */
export function buildGrid(days: ReadonlyArray<Day>, measure: Measure, now = new Date()): Grid {
  if (!days.length) return { weeks: [], months: [], max: 1 }
  const byKey = new Map(days.map((d) => [d.key, d]))
  const last = days[days.length - 1]!.date
  const weeks: Grid['weeks'] = []
  for (let monday = startOfWeek(days[0]!.date); monday.getTime() <= last.getTime(); monday = addDays(monday, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, j) => {
      const day = byKey.get(dayKey(addDays(monday, j)))
      if (!day) return null
      return { key: day.key, long: longOf(day.date, now), value: day[measure] }
    }))
  }
  // A month is named over the first column that has one of its days, unless the name would sit on the one before it.
  const months: Grid['months'] = []
  let lastMonth = -1
  weeks.forEach((week, col) => {
    const first = week.findIndex((c) => c)
    const date = days.find((d) => d.key === week[first]!.key)!.date
    const month = monthOf(date)
    if (month === lastMonth) return
    lastMonth = month
    const before = months[months.length - 1]
    if (before && col - before.col < 3) months.pop() // too close: the later month wins, as the earlier one is mostly out of the picture
    months.push({ col, name: dateText(date, { month: 'short' }) })
  })
  return { weeks, months, max: Math.max(1, ...weeks.flat().map((c) => c?.value ?? 0)) }
}

/** From 0 (none) to 4 (the most of any day): how dark a square is. */
export function levelOf(value: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (value <= 0) return 0
  return Math.min(4, Math.max(1, Math.ceil((value / Math.max(1, max)) * 4))) as 1 | 2 | 3 | 4
}
