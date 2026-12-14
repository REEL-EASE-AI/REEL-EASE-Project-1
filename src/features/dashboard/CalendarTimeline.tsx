import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { EventDialog } from '../schedule/EventDialog'
import { useStore } from '../../app/DataProvider'
import { addDays, formatTime, sameDay, startOfDay } from '../../lib/dates'
import { cn } from '../../lib/cn'

const COL = 128 // px per day
const DAYS = 7
const BAR_H = 40
const GAP = 8
const INSET = 6 // keeps a bar fully inside its own day column

interface Bar { id: string; title: string; day: number; row: number; start: string; kind: 'appointment' | 'block' }

const KIND: Record<Bar['kind'], string> = {
  appointment: 'bg-[#6c4cf0] text-white',
  block: 'bg-[#2fbf71] text-white',
}
const LABEL: Record<Bar['kind'], string> = { appointment: 'Appointment', block: 'Time block' }

/** Week view: each day is a column and each event sits inside the column of its own day. */
export function CalendarTimeline() {
  const { schedule, createScheduleItem, deleteScheduleItem } = useStore()
  const [adding, setAdding] = useState<Date | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const del = useAction()
  const today = startOfDay(new Date())
  const [first, setFirst] = useState(() => addDays(today, -2))
  const mid = addDays(first, 3)
  const thisYear = today.getFullYear()
  const years = Array.from({ length: 16 }, (_, i) => thisYear - 10 + i)
  const jump = (year: number, month: number) => setFirst(new Date(year, month, 1))
  const atToday = sameDay(first, addDays(today, -2))
  const days = Array.from({ length: DAYS }, (_, i) => addDays(first, i))
  const winStart = first.getTime()
  const px = (ms: number) => ((ms - winStart) / 86_400_000) * COL

  // One bar per event, sitting inside the column of the day it happens on. Recomputed whenever the
  // visible week changes, so events from other days never show up here.
  const bars = useMemo(() => {
    const perDay: number[] = Array(DAYS).fill(0)
    return [...schedule]
      .sort((x, y) => x.starts_at.localeCompare(y.starts_at))
      .flatMap((e): Bar[] => {
        const day = Math.round((startOfDay(new Date(e.starts_at)).getTime() - winStart) / 86_400_000)
        if (day < 0 || day >= DAYS) return []
        return [{ id: e.id, title: e.title, day, row: perDay[day]++, start: e.starts_at, kind: e.kind }]
      })
  }, [schedule, winStart])

  const rows = Math.max(3, ...bars.map((b) => b.row + 1))
  const height = rows * (BAR_H + GAP) + GAP + 28
  const nowX = px(Date.now())

  const chosen = schedule.find((x) => x.id === selected)

  return (
    <section aria-label="Calendar" className="border-t border-line">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 sm:px-6 lg:px-8">
        <h2 className="border-b-2 border-ink py-4 text-[15px] font-semibold">Calendar</h2>
        <div className="flex flex-wrap items-center gap-2 py-2">
          <button aria-label="Previous week" onClick={() => setFirst(addDays(first, -7))} className="grid h-9 w-9 place-items-center rounded-control border border-line text-ink2 transition-colors duration-150 ease-calm hover:bg-raised"><ChevronLeft size={16} strokeWidth={1.5} /></button>
          <label className="sr-only" htmlFor="cal-month">Month</label>
          <select id="cal-month" value={mid.getMonth()} onChange={(e) => jump(mid.getFullYear(), Number(e.target.value))} className="h-9 rounded-control border border-line bg-card px-2 text-[13px] font-semibold">
            {Array.from({ length: 12 }, (_, m) => <option key={m} value={m}>{new Date(2000, m, 1).toLocaleDateString([], { month: 'long' })}</option>)}
          </select>
          <label className="sr-only" htmlFor="cal-year">Year</label>
          <select id="cal-year" value={mid.getFullYear()} onChange={(e) => jump(Number(e.target.value), mid.getMonth())} className="h-9 rounded-control border border-line bg-card px-2 text-[13px] font-semibold">
            {(years.includes(mid.getFullYear()) ? years : [...years, mid.getFullYear()].sort()).map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          <button aria-label="Next week" onClick={() => setFirst(addDays(first, 7))} className="grid h-9 w-9 place-items-center rounded-control border border-line text-ink2 transition-colors duration-150 ease-calm hover:bg-raised"><ChevronRight size={16} strokeWidth={1.5} /></button>
          <button onClick={() => setFirst(addDays(today, -2))} disabled={atToday} className="h-9 rounded-control px-3 text-[13px] font-semibold text-accent transition-colors duration-150 ease-calm hover:bg-accent/12 disabled:text-ink3 disabled:hover:bg-transparent">Today</button>
          <button onClick={() => { const x = new Date(); x.setHours(x.getHours() + 1, 0, 0, 0); setAdding(x) }} className="inline-flex h-9 items-center gap-1.5 rounded-control bg-accent px-3 text-[13px] font-semibold text-white transition-colors duration-150 ease-calm hover:bg-accent-hover"><Plus size={14} strokeWidth={1.75} aria-hidden="true" />Add event</button>
          <Link to="/app/schedule" className="hidden h-9 items-center px-2 text-[13px] font-semibold text-accent hover:underline sm:inline-flex">Open schedule</Link>
        </div>
      </div>
      <div className="no-scrollbar overflow-x-auto border-t border-line">
        <div style={{ width: COL * DAYS, minWidth: '100%' }}>
          <div className="relative flex border-b border-line bg-page/60" style={{ width: COL * DAYS }}>
            {days.map((d) => {
              const isToday = sameDay(d, today)
              return (
                <div key={d.toISOString()} style={{ width: COL }} className="py-3 text-center">
                  {(d.getDate() === 1 || d === days[0]) && <p className="text-[10px] font-semibold leading-3 text-ink3">{d.toLocaleDateString([], { month: 'short', year: d.getFullYear() !== today.getFullYear() ? 'numeric' : undefined })}</p>}
                  <p className={cn('tnum text-[16px] font-semibold leading-5', isToday ? 'text-accent' : 'text-ink')}>{d.getDate()}</p>
                  <p className={cn('text-[11px] leading-4', isToday ? 'font-semibold text-accent' : 'text-ink3')}>{d.toLocaleDateString([], { weekday: 'short' })}</p>
                </div>
              )
            })}
          </div>
          <div className="relative" style={{ width: COL * DAYS, height }}>
            {days.map((d, i) => (
              <button key={d.toISOString()} aria-label={`Add an event on ${d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}`}
                onClick={() => { const x = new Date(d); x.setHours(9, 0, 0, 0); setAdding(x) }}
                className="absolute bottom-0 top-0 border-l border-line transition-colors duration-150 ease-calm hover:bg-accent/5" style={{ left: i * COL, width: COL }} />
            ))}
            {bars.map((b) => (
              <button key={b.id} onClick={() => { setSelected(b.id); del.clear() }} title={`${b.title} · ${LABEL[b.kind]} · ${formatTime(b.start)}`}
                className={cn('absolute flex items-center rounded-control px-3 py-1 text-left text-[13px] leading-[16px] font-semibold shadow-small transition-opacity duration-150 ease-calm hover:opacity-90', KIND[b.kind])}
                style={{ left: b.day * COL + INSET, width: COL - INSET * 2, top: GAP + 28 + b.row * (BAR_H + GAP), height: BAR_H }}>
                <span className="min-w-0"><span className="block truncate">{b.title}</span><span className="tnum block text-[11px] font-normal leading-[14px] opacity-80">{formatTime(b.start)}</span></span>
              </button>
            ))}
            {nowX >= 0 && nowX <= COL * DAYS && <div aria-hidden="true" className="pointer-events-none absolute bottom-0 top-0 w-px bg-accent" style={{ left: nowX }}>
              <span className="tnum absolute -left-[26px] top-1 whitespace-nowrap rounded-md bg-accent px-2 py-0.5 text-[11px] font-semibold text-white">{formatTime(new Date().toISOString())}</span>
            </div>}
          </div>
        </div>
      </div>
      {adding && <EventDialog defaultStart={adding} onClose={() => setAdding(null)} onSave={createScheduleItem} />}
      {chosen && (
        <Dialog title={chosen.title} onClose={() => setSelected(null)}
          footer={<><Button variant="secondary" onClick={() => setSelected(null)}>Close</Button>
            <Button variant="danger" disabled={del.busy} onClick={async () => { const ok = await del.run(async () => { await deleteScheduleItem(chosen.id); return true }); if (ok) setSelected(null) }}><Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />Delete</Button></>}>
          <p className="text-ink2">{chosen.kind === 'block' ? 'Time block' : 'Appointment'}</p>
          <p className="mt-1">{new Date(chosen.starts_at).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p>
          <p className="tnum text-ink2">{formatTime(chosen.starts_at)} to {formatTime(chosen.ends_at)}</p>
          {del.error && <div className="mt-3"><Notice tone="error">{del.error}</Notice></div>}
        </Dialog>
      )}
    </section>
  )
}
