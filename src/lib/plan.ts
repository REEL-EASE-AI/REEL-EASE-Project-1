import type { NewScheduleInput, ScheduleItem } from '../types'

export interface Conflict {
  a: { title: string; starts_at: string; ends_at: string }
  b: { title: string; starts_at: string; ends_at: string }
}

type Span = { title: string; starts_at: string; ends_at: string }

function overlaps(a: Span, b: Span): boolean {
  return new Date(a.starts_at) < new Date(b.ends_at) && new Date(b.starts_at) < new Date(a.ends_at)
}

/** Overlaps between items in one list. */
export function findConflicts(items: Span[]): Conflict[] {
  const out: Conflict[] = []
  const sorted = [...items].sort((x, y) => x.starts_at.localeCompare(y.starts_at))
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      if (new Date(sorted[j].starts_at) >= new Date(sorted[i].ends_at)) break
      if (overlaps(sorted[i], sorted[j])) out.push({ a: sorted[i], b: sorted[j] })
    }
  }
  return out
}

/** Which proposed blocks collide with what is already scheduled, or with each other. */
export function conflictsWithExisting(proposed: NewScheduleInput[], existing: ScheduleItem[]): Conflict[] {
  const hits: Conflict[] = []
  for (const p of proposed) {
    for (const e of existing) if (overlaps(p, e)) hits.push({ a: p, b: e })
  }
  hits.push(...findConflicts(proposed))
  return hits
}
