import { useMemo, useState } from 'react'
import { CircleStop, MapPin, Plus, Trash2 } from '../../components/ui/PixelIcons'
import { useStore } from '../../app/DataProvider'
import { Notice } from '../../components/ui/Notice'
import { PageHeader } from '../../components/ui/PageHeader'
import { PlainSelect } from '../../components/ui/PlainSelect'
import { useAction } from '../../hooks/useAction'
import { useNow } from '../../hooks/useNow'
import { addDays, atTime, atWall, dateText, formatTime, longDate, monthName, monthOf, sameDay, yearOf } from '../../lib/dates'
import { findConflicts } from '../../lib/plan'
import { isRunning } from '../../lib/running'
import { cn } from '../../lib/cn'
import { showOnCalendar } from '../dashboard/calendarFocus'
import { EventDialog } from './EventDialog'
import type { ScheduleItem } from '../../types'

/** One thing the person has put in their schedule: an appointment or a time block. Tasks and reminders have their own places. */
interface Entry {
  item: ScheduleItem
  kind: 'Appointment' | 'Time block'
  conflict: boolean
}

const sameMonth = (d: Date, m: { year: number; month: number }) => yearOf(d) === m.year && monthOf(d) === m.month

export function SchedulePage() {
  const { schedule, deleteScheduleItem, updateScheduleItem, createScheduleItem } = useStore()
  // The month and year that are chosen: every day of it that has something on it is shown, with all of what is on it.
  const [shown, setShown] = useState(() => { const now = new Date(); return { year: yearOf(now), month: monthOf(now) } })
  const [adding, setAdding] = useState(false)
  const [opened, setOpened] = useState<string | null>(null)
  const act = useAction() // removing or ending an event
  useNow(30_000) // shows the page again every half minute, so an event that has just started gets its End button
  const endNow = (id: string) => void act.run(() => updateScheduleItem(id, { ends_at: new Date().toISOString() }))

  const days = useMemo(() => {
    const out: Date[] = []
    for (let d = atWall(shown.year, shown.month, 1); monthOf(d) === shown.month; d = addDays(d, 1)) out.push(d)
    return out
  }, [shown])

  const conflictIds = useMemo(() => {
    const ids = new Set<string>()
    const withId = schedule.map((s) => ({ ...s }))
    for (const c of findConflicts(withId)) {
      withId.forEach((s) => { if (s.title === c.a.title && s.starts_at === c.a.starts_at) ids.add(s.id); if (s.title === c.b.title && s.starts_at === c.b.starts_at) ids.add(s.id) })
    }
    return ids
  }, [schedule])

  // Only what the person scheduled: no tasks (they are in My Tasks) and no reminders (they come through the bell).
  const entriesFor = (d: Date): Entry[] =>
    schedule
      .filter((s) => sameDay(new Date(s.starts_at), d))
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
      .map((s) => ({ item: s, kind: s.kind === 'block' ? 'Time block' : 'Appointment', conflict: conflictIds.has(s.id) }))

  const thisYear = yearOf(new Date())
  const years = Array.from({ length: 16 }, (_, i) => thisYear - 10 + i)
  const today = new Date()
  const first = days[0]
  const dayCards = days.map((d) => ({ d, entries: entriesFor(d) })).filter((x) => x.entries.length > 0)
  const open = opened ? schedule.find((s) => s.id === opened) : undefined

  return (
    <>
      <PageHeader title="My Schedule"
        actions={<button type="button" onClick={() => setAdding(true)} className="inline-flex h-8 items-center gap-1.5 rounded-control text-[13px] font-semibold text-accent transition-colors duration-150 ease-calm hover:text-accent-hover"><Plus size={14} strokeWidth={1.5} aria-hidden="true" />Add event</button>} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="sch-month">Month</label>
        <PlainSelect id="sch-month" value={shown.month} onChange={(e) => setShown({ ...shown, month: Number(e.target.value) })}>
          {Array.from({ length: 12 }, (_, m) => <option key={m} value={m}>{monthName(m)}</option>)}
        </PlainSelect>
        <label className="sr-only" htmlFor="sch-year">Year</label>
        <PlainSelect id="sch-year" value={shown.year} onChange={(e) => setShown({ ...shown, year: Number(e.target.value) })}>
          {(years.includes(shown.year) ? years : [...years, shown.year].sort()).map((y) => <option key={y} value={y}>{y}</option>)}
        </PlainSelect>
      </div>
      {act.error && <div className="mb-4"><Notice tone="error">{act.error}</Notice></div>}

      <div>
        {dayCards.length === 0 && <p className="rounded-card border border-dashed border-ink/[0.18] px-4 py-10 text-center text-ink2">Nothing scheduled in {monthName(shown.month)} {shown.year}.</p>}
        <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {/* Only days that have something on them get a card. */}
          {dayCards.map(({ d, entries }) => {
            const isToday = sameDay(d, today)
            return (
              <section key={d.toISOString()} aria-label={longDate(d)} className="card overflow-hidden">
                {/* The day's heading is a very light blue, the same in the light and the dark theme (with dark blue words); today's is a little stronger. */}
                <h2 className={cn('flex items-center justify-between border-b border-line px-4 py-2.5 text-[14px] text-[#1e3a8a]', isToday ? 'bg-[#d6e4ff]' : 'bg-[#eaf1ff]')}>
                  <span className="font-medium">{dateText(d, { weekday: 'long' })}</span>
                  <span className="meta text-[#3d5a99]">{dateText(d, { month: 'short', day: 'numeric' })}{isToday ? ' · today' : ''}</span>
                </h2>
                <ul className="ruled">
                  {entries.map(({ item, kind, conflict }) => (
                    <li key={item.id} className="flex min-h-14 items-center gap-2 px-4 py-2.5">
                      {/* An appointment or a time block opens its details when it is clicked. */}
                      <button type="button" onClick={() => { act.clear(); setOpened(item.id) }} className="-mx-2 min-w-0 flex-1 rounded-control px-2 py-1 text-left transition-colors duration-150 ease-calm hover:bg-raised">
                        <span className="block break-words text-[14px] font-medium">{item.title}</span>
                        <span className={cn('meta tnum block', conflict && 'text-amber-800')}>{formatTime(item.starts_at)}{item.ends_at ? `–${formatTime(item.ends_at)}` : ''} · {kind}{conflict ? ' · conflicts with another item' : ''}</span>
                        {item.venue && <span className="meta block break-words"><MapPin size={12} strokeWidth={1.5} className="mr-1 inline-block align-[-1px]" aria-hidden="true" />{item.venue}</span>}
                      </button>
                      {/* An event that is on now can be ended where it is (it stays in the schedule, with the time it ended); any event can be removed. */}
                      {isRunning(item, Date.now()) && (
                        <button aria-label={`End ${item.title} now`} title="End now" onClick={() => endNow(item.id)}
                          className="grid h-8 w-8 shrink-0 place-items-center rounded-control text-ink3 hover:bg-raised hover:text-ink"><CircleStop size={14} strokeWidth={1.5} /></button>
                      )}
                      <button aria-label={`Remove ${item.title}`} onClick={() => void act.run(() => deleteScheduleItem(item.id))}
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-control text-ink3 hover:bg-raised hover:text-danger"><Trash2 size={14} strokeWidth={1.5} /></button>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      </div>

      {adding && <EventDialog onClose={() => setAdding(false)} defaultStart={atTime(sameMonth(today, shown) ? today : first, 10)}
        onSave={async (input) => { const made = await createScheduleItem(input); showOnCalendar(input.starts_at); return made }} />}
      {open && (
        <EventDialog key={open.id} item={open} onClose={() => setOpened(null)}
          onSave={async ({ title, kind, starts_at, ends_at, venue }) => { await updateScheduleItem(open.id, { title, kind, starts_at, ends_at, venue }); showOnCalendar(starts_at) }}
          onDelete={() => deleteScheduleItem(open.id)}
          onEnd={() => updateScheduleItem(open.id, { ends_at: new Date().toISOString() })} />
      )}
    </>
  )
}
