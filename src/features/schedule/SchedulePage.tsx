import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/Dialog'
import { Notice } from '../../components/ui/Notice'
import { PageHeader } from '../../components/ui/PageHeader'
import { useAction } from '../../hooks/useAction'
import { listNameOf } from '../../lib/briefing'
import { addDays, atTime, atWall, dateText, formatTime, longDate, monthName, monthOf, sameDay, startOfDay, startOfWeek, yearOf } from '../../lib/dates'
import { findConflicts } from '../../lib/plan'
import { cn } from '../../lib/cn'
import { recordDeleted } from '../tasks/taskHistory'
import { EventDialog } from './EventDialog'

interface Entry {
  id: string
  at: string
  end?: string
  title: string
  kind: 'Appointment' | 'Time block' | 'Task due' | 'Reminder'
  /** Appointments, time blocks and reminders are removed at once. */
  remove?: () => Promise<void>
  /** A task due that day is a task: it is deleted for good, so it asks first, like My Tasks does, and goes into the task history. */
  task?: { id: string; text: string; list: string }
  conflict?: boolean
}

export function SchedulePage() {
  const { user } = useAuth()
  const { schedule, tasks, lists, reminders, deleteScheduleItem, deleteReminder, deleteTask, createScheduleItem } = useStore()
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()))
  const [adding, setAdding] = useState(false)
  const [asking, setAsking] = useState<Entry | null>(null)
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
      out.push({ id: `t-${t.id}`, at: t.due_at!, title: t.text, kind: 'Task due', task: { id: t.id, text: t.text, list: listNameOf(lists, t.list_id) } }))
    reminders.filter((r) => r.status === 'pending' && sameDay(new Date(r.remind_at), d)).forEach((r) =>
      out.push({ id: `r-${r.id}`, at: r.remind_at, title: r.title, kind: 'Reminder', remove: () => deleteReminder(r.id) }))
    return out.sort((a, b) => a.at.localeCompare(b.at))
  }

  const arrow = 'grid h-9 w-9 place-items-center rounded-control border border-line text-ink2 transition-colors duration-150 ease-calm hover:bg-raised'
  const thisYear = yearOf(new Date())
  const years = Array.from({ length: 16 }, (_, i) => thisYear - 10 + i)
  const step = 7
  const today = new Date()

  return (
    <>
      <PageHeader title="My Schedule"
        actions={<Button size="sm" onClick={() => setAdding(true)}><Plus size={14} strokeWidth={1.5} />Add event</Button>} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button aria-label="Previous week" onClick={() => setAnchor(addDays(anchor, -step))} className={arrow}><ChevronLeft size={16} strokeWidth={1.5} /></button>
        <label className="sr-only" htmlFor="sch-month">Month</label>
        <select id="sch-month" value={monthOf(anchor)} onChange={(e) => setAnchor(atWall(yearOf(anchor), Number(e.target.value), 1))} className="h-9 rounded-control border border-line bg-card px-2 text-[13px] font-semibold">
          {Array.from({ length: 12 }, (_, m) => <option key={m} value={m}>{monthName(m)}</option>)}
        </select>
        <label className="sr-only" htmlFor="sch-year">Year</label>
        <select id="sch-year" value={yearOf(anchor)} onChange={(e) => setAnchor(atWall(Number(e.target.value), monthOf(anchor), 1))} className="h-9 rounded-control border border-line bg-card px-2 text-[13px] font-semibold">
          {(years.includes(yearOf(anchor)) ? years : [...years, yearOf(anchor)].sort()).map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <button aria-label="Next week" onClick={() => setAnchor(addDays(anchor, step))} className={arrow}><ChevronRight size={16} strokeWidth={1.5} /></button>
      </div>
      {del.error && !asking && <div className="mb-4"><Notice tone="error">{del.error}</Notice></div>}

      <div>
        <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {/* Only days that have something on them get a card. */}
          {days.map((d) => ({ d, entries: entriesFor(d) })).filter((x) => x.entries.length > 0).map(({ d, entries }) => {
            const isToday = sameDay(d, today)
            return (
              <section key={d.toISOString()} aria-label={longDate(d)} className="card overflow-hidden">
                <h2 className={cn('flex items-center justify-between border-b border-line px-4 py-2.5 text-[14px]', isToday && 'bg-accent-soft')}>
                  <span className="font-medium">{dateText(d, { weekday: 'long' })}</span>
                  <span className="meta">{dateText(d, { month: 'short', day: 'numeric' })}{isToday ? ' · today' : ''}</span>
                </h2>
                <ul className="ruled">
                    {entries.map((e) => (
                      <li key={e.id} className="flex min-h-14 items-center gap-2 px-4 py-2.5">
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-[14px] font-medium">{e.title}</span>
                          <span className={cn('meta tnum block', e.conflict && 'text-amber-800')}>{formatTime(e.at)}{e.end ? `–${formatTime(e.end)}` : ''} · {e.kind}{e.conflict ? ' · conflicts with another item' : ''}</span>
                        </span>
                        {(e.remove || e.task) && (
                          <button aria-label={`${e.task ? 'Delete' : 'Remove'} ${e.title}`} onClick={() => { if (e.task) { del.clear(); setAsking(e) } else void del.run(e.remove!) }}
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

      {asking?.task && (
        <ConfirmDialog title="Delete this task?" confirmLabel="Delete task" busy={del.busy} error={del.error}
          body={<>“{asking.task.text}” will be removed for good.</>} onClose={() => setAsking(null)}
          onConfirm={() => void (async () => {
            const gone = asking.task!
            const ok = await del.run(async () => { await deleteTask(gone.id); return true })
            if (ok) { if (user) recordDeleted(user.id, [gone]); setAsking(null) }
          })()} />
      )}
      {adding && <EventDialog onClose={() => setAdding(false)} onSave={createScheduleItem} defaultStart={atTime(anchor, 10)} />}
    </>
  )
}
