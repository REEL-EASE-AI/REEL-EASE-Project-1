import type { ScheduleItem, Task, TaskList } from '../types'
import { isOverdue, sameDay, startOfDay } from './dates'

const RANK = { high: 0, medium: 1, low: 2 } as const

export interface Briefing {
  overdue: Task[]
  dueToday: Task[]
  appointmentsToday: ScheduleItem[]
  highPriority: Task[]
  suggestedOrder: Task[]
  openCount: number
  /** True when there is no schedule or due-date information to build a day from. */
  notEnoughInfo: boolean
}

function byUrgency(a: Task, b: Task): number {
  const pa = a.priority ? RANK[a.priority] : 3
  const pb = b.priority ? RANK[b.priority] : 3
  if (pa !== pb) return pa - pb
  const da = a.due_at ? new Date(a.due_at).getTime() : Infinity
  const db = b.due_at ? new Date(b.due_at).getTime() : Infinity
  return da - db
}

/** Facts only. Nothing here is invented: it reads tasks, due dates and schedule items. */
export function buildBriefing(tasks: Task[], schedule: ScheduleItem[], now = new Date()): Briefing {
  const open = tasks.filter((t) => !t.is_completed)
  const dayStart = startOfDay(now)
  const overdue = open.filter((t) => t.due_at && isOverdue(t.due_at, now) && !sameDay(new Date(t.due_at), now))
  const dueToday = open.filter((t) => t.due_at && sameDay(new Date(t.due_at), now))
  const appointmentsToday = schedule
    .filter((s) => sameDay(new Date(s.starts_at), now))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  const highPriority = open.filter((t) => t.priority === 'high')
  const suggestedOrder = [...new Set([...overdue, ...dueToday, ...highPriority])].sort(byUrgency)
  const hasDates = open.some((t) => t.due_at && new Date(t.due_at) >= dayStart) || appointmentsToday.length > 0 || overdue.length > 0
  return {
    overdue,
    dueToday,
    appointmentsToday,
    highPriority,
    suggestedOrder,
    openCount: open.length,
    notEnoughInfo: !hasDates && highPriority.length === 0,
  }
}

export function listNameOf(lists: TaskList[], id: string): string {
  return lists.find((l) => l.id === id)?.name ?? 'Unknown list'
}
