import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react'
import { useStore } from '../../app/DataProvider'
import { Button } from '../../components/ui/Button'
import { Notice } from '../../components/ui/Notice'
import { PageHeader } from '../../components/ui/PageHeader'
import { useAction } from '../../hooks/useAction'
import { addDays, formatTime, longDate, sameDay, startOfDay, startOfWeek } from '../../lib/dates'
import { findConflicts } from '../../lib/plan'
import { cn } from '../../lib/cn'
import { EventDialog } from './EventDialog'

interface Entry {
  id: string
  at: string
  end?: string
  title: string
  kind: 'Appointment' | 'Time block' | 'Task due' | 'Reminder'
  /** Present when the entry can be deleted from here: appointments, time blocks and reminders. A task is deleted from My Tasks. */
  remove?: () => Promise<void>
  conflict?: boolean
}

export function SchedulePage() {
  const { schedule, tasks, reminders, deleteScheduleItem, deleteReminder, createScheduleItem } = useStore()
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()))
  const [adding, setAdding] = useState(false)
  const del = useAction()

  const days = useMemo(() => {
    const s = startOfWeek(anchor)
    return Array.from({ length: 7 }, (_, i) => addDays(s, i))
  }, [anchor])

  const conflictIds = useMemo(() => {
    const ids = new Set<string>()
    const withId = schedule.map((s) => ({ ...s }))
    for (const c of findConflicts(withId)) {
      withId.forEach((s) => { if (s.title === c.a.title && s.starts_at === c.a.starts_at) ids.add(s.id); if (s.title === c.b.title && s.starts_at === c.b.starts_at) ids.add(s.id) })
    }
    return ids
  }, [schedule])

  const entriesFor = (d: Date): Entry[] => {
    const out: Entry[] = []
    schedule.filter((s) => sameDay(new Date(s.starts_at), d)).forEach((s) =>
      out.push({ id: s.id, at: s.starts_at, end: s.ends_at, title: s.title, kind: s.kind === 'block' ? 'Time block' : 'Appointment', remove: () => deleteScheduleItem(s.id), conflict: conflictIds.has(s.id) }))
    tasks.filter((t) => !t.is_completed && t.due_at && sameDay(new Date(t.due_at), d)).forEach((t) =>
      out.push({ id: `t-${t.id}`, at: t.due_at!, title: t.text, kind: 'Task due' }))
    reminders.filter((r) => r.status === 'pending' && sameDay(new Date(r.remind_at), d)).forEach((r) =>
      out.push({ id: `r-${r.id}`, at: r.remind_at, title: r.title, kind: 'Reminder', remove: () => deleteReminder(r.id) }))
    return out.sort((a, b) => a.at.localeCompare(b.at))
  }

  const arrow = 'grid h-9 w-9 place-items-center rounded-control border border-line text-ink2 transition-colors duration-150 ease-calm hover:bg-raised'
  const thisYear = new Date().getFullYear()
  const years = Array.from({ length: 16 }, (_, i) => thisYear - 10 + i)
  const step = 7
  const rangeLabel = `${days[0].toLocaleDateString([], { month: 'short', day: 'numeric' })} to ${days[6].toLocaleDateString([], { month: 'short', day: 'numeric' })}`
  const today = new Date()

  return (
    <>
      <PageHeader title="My Schedule" sub={rangeLabel}
        actions={<Button size="sm" onClick={() => setAdding(true)}><Plus size={14} strokeWidth={1.5} />Add event</Button>} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button aria-label="Previous week" onClick={() => setAnchor(addDays(anchor, -step))} className={arrow}><ChevronLeft size={16} strokeWidth={1.5} /></button>
        <label className="sr-only" htmlFor="sch-month">Month</label>
        <select id="sch-month" value={anchor.getMonth()} onChange={(e) => setAnchor(new Date(anchor.getFullYear(), Number(e.target.value), 1))} className="h-9 rounded-control border border-line bg-card px-2 text-[13px] font-semibold">
          {Array.from({ length: 12 }, (_, m) => <option key={m} value={m}>{new Date(2000, m, 1).toLocaleDateString([], { month: 'long' })}</option>)}
        </select>
        <label className="sr-only" htmlFor="sch-year">Year</label>
        <select id="sch-year" value={anchor.getFullYear()} onChange={(e) => setAnchor(new Date(Number(e.target.value), anchor.getMonth(), 1))} className="h-9 rounded-control border border-line bg-card px-2 text-[13px] font-semibold">
          {(years.includes(anchor.getFullYear()) ? years : [...years, anchor.getFullYear()].sort()).map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <button aria-label="Next week" onClick={() => setAnchor(addDays(anchor, step))} className={arrow}><ChevronRight size={16} strokeWidth={1.5} /></button>
      </div>
      {del.error && <div className="mb-4"><Notice tone="error">{del.error}</Notice></div>}

      <div>
        <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {/* Only days that have something on them get a card. */}
          {days.map((d) => ({ d, entries: entriesFor(d) })).filter((x) => x.entries.length > 0).map(({ d, entries }) => {
            const isToday = sameDay(d, today)
            return (
              <section key={d.toISOString()} aria-label={longDate(d)} className="card overflow-hidden">
                <h2 className={cn('flex items-center justify-between border-b border-line px-4 py-2.5 text-[14px]', isToday && 'bg-accent-soft')}>
                  <span className="font-medium">{d.toLocaleDateString([], { weekday: 'long' })}</span>
                  <span className="meta">{d.toLocaleDateString([], { month: 'short', day: 'numeric' })}{isToday ? ' · today' : ''}</span>
                </h2>
                <ul className="ruled">
                    {entries.map((e) => (
                      <li key={e.id} className="flex min-h-14 items-center gap-2 px-4 py-2.5">
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-[14px] font-medium">{e.title}</span>
                          <span className={cn('meta tnum block', e.conflict && 'text-amber-800')}>{formatTime(e.at)}{e.end ? `–${formatTime(e.end)}` : ''} · {e.kind}{e.conflict ? ' · conflicts with another item' : ''}</span>
                        </span>
                        {e.remove && (
                          <button aria-label={`Remove ${e.title}`} onClick={() => void del.run(e.remove!)}
                            className="grid h-8 w-8 shrink-0 place-items-center rounded-control text-ink3 hover:bg-raised hover:text-danger"><Trash2 size={14} strokeWidth={1.5} /></button>
                        )}
                      </li>
                    ))}
                </ul>
              </section>
            )
          })}
        </div>
      </div>

      {adding && <EventDialog onClose={() => setAdding(false)} onSave={createScheduleItem} defaultStart={(() => { const d = new Date(anchor); d.setHours(10, 0, 0, 0); return d })()} />}
    </>
  )
}
