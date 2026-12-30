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

/** What a day counts: the tasks added, completed and deleted on it. */
export type Count = 'added' | 'completed' | 'deleted'

/** What a grid shades: one of those counts, or how brightly the day is lit by the tasks completed on it (`gradeOf`). */
export type Measure = Count | 'activity'

/** One day: the tasks added, completed and deleted on it, and the times Taskflo was opened on it, kept as a check-in (the days `buildDays` makes have none). */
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
  /** What the day says of itself when it is shaded by its grade (`noteOf`): "Opened, 2 added, 1 completed". */
  note?: string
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

/** The last `length` days, ending today, each with its tasks added, completed and deleted and the visits kept for it: what the activity map draws. */
export function buildActivityDays(length: number, tasks: ReadonlyArray<{ created_at: string; completed_at: string | null }>, log: TaskLog, visits: Readonly<Record<string, number>>, now = new Date()): Day[] {
  return buildDays(length, tasks, log, now).map((d) => ({ ...d, visits: visits[d.key] ?? 0 }))
}

/** The tasks completed in a day that make it the brightest blue on the activity map, and any more are the same. */
export const BRIGHTEST_AT = 10

/**
 * How brightly a day is lit, from 0 to 4, by the tasks completed on it. 0: none, plain. Then four steps up to `BRIGHTEST_AT`:
 * 1 to 3 tasks is the first blue, 4 to 6 the second, 7 to 9 the third, and 10 or more the brightest. Opening, adding and deleting tasks do not count.
 */
export function gradeOf(d: Day): 0 | 1 | 2 | 3 | 4 {
  if (d.completed <= 0) return 0
  const done = Math.min(d.completed, BRIGHTEST_AT)
  return Math.min(4, 1 + Math.floor((done * 3) / BRIGHTEST_AT)) as 1 | 2 | 3 | 4
}

/** What a day's tooltip says, and its name for a screen reader: "Opened, 2 added, 1 completed", or "No activity". Touching a task is opening Taskflo, so a day with tasks and no visit kept is not empty. */
export function noteOf(d: Day): string {
  if (d.visits <= 0 && d.added <= 0 && d.completed <= 0 && d.deleted <= 0) return 'No activity'
  return ['Opened', d.added > 0 && `${d.added} added`, d.completed > 0 && `${d.completed} completed`, d.deleted > 0 && `${d.deleted} deleted`].filter((x): x is string => !!x).join(', ')
}

/** The name of a day in a tooltip and for a screen reader: "Today", or "Wednesday 23 Dec". */
export function longOf(date: Date, now: Date): string {
  return sameDay(date, now) ? 'Today' : dateText(date, { weekday: 'long', day: 'numeric', month: 'short' })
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
      return measure === 'activity'
        ? { key: day.key, long: longOf(day.date, now), value: gradeOf(day), note: noteOf(day) }
        : { key: day.key, long: longOf(day.date, now), value: day[measure] }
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
