import { buildBriefing } from '../../src/lib/briefing'
import { findConflicts } from '../../src/lib/plan'
import type { Task } from '../../src/types'

const now = new Date(2026, 11, 14, 10, 0)
const task = (o: Partial<Task>): Task => ({
  id: crypto.randomUUID(), list_id: 'l', text: 't', is_completed: false, completed_at: null, due_at: null, priority: null, created_at: '', ...o,
})

describe('daily briefing', () => {
  it('does not invent a plan when there are no dates or priorities', () => {
    const b = buildBriefing([task({}), task({})], [], now)
    expect(b.notEnoughInfo).toBe(true)
    expect(b.suggestedOrder).toHaveLength(0)
  })
  it('separates overdue from due today and orders by priority then date', () => {
    const overdue = task({ text: 'old', due_at: new Date(2026, 11, 12, 9).toISOString() })
    const today = task({ text: 'today', due_at: new Date(2026, 11, 14, 15).toISOString(), priority: 'high' })
    const done = task({ text: 'done', is_completed: true, due_at: new Date(2026, 11, 13).toISOString() })
    const b = buildBriefing([overdue, today, done], [], now)
    expect(b.overdue.map((t) => t.text)).toEqual(['old'])
    expect(b.dueToday.map((t) => t.text)).toEqual(['today'])
    expect(b.suggestedOrder.map((t) => t.text)).toEqual(['today', 'old'])
    expect(b.notEnoughInfo).toBe(false)
  })
})

describe('conflict detection', () => {
  it('flags overlapping items and ignores back-to-back ones', () => {
    const at = (h: number, m = 0) => new Date(2026, 11, 14, h, m).toISOString()
    const c = findConflicts([
      { title: 'A', starts_at: at(9), ends_at: at(10) },
      { title: 'B', starts_at: at(9, 30), ends_at: at(10, 30) },
      { title: 'C', starts_at: at(10, 30), ends_at: at(11) },
    ])
    expect(c).toHaveLength(1)
    expect(c[0].a.title).toBe('A')
  })
})
