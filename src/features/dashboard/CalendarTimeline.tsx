import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Plus } from '../../components/ui/PixelIcons'
import { ChevronLeft, ChevronRight } from '../../components/ui/DotArrows'
import { EventDialog } from '../schedule/EventDialog'
import { useStore } from '../../app/DataProvider'
import { PlainSelect } from '../../components/ui/PlainSelect'
import { addDays, atTime, atWall, dateText, dayOfMonth, formatTime, monthName, monthOf, nextFullHour, sameDay, startOfDay, yearOf } from '../../lib/dates'
import { cn } from '../../lib/cn'
import { calendarFocus, clearCalendarFocus } from './calendarFocus'

const MIN_COL = 128 // px per day, at the least: on a wider screen the days share the width, so nothing is left empty beside the last one
const DAYS = 7
const BAR_H = 40
const GAP = 8
const INSET = 6 // keeps a bar fully inside its own day column

interface Bar { id: string; title: string; day: number; row: number; start: string; kind: 'appointment' | 'block'; venue?: string | null }

const KIND: Record<Bar['kind'], string> = {
  appointment: 'bg-[#6c4cf0] text-white',
  block: 'bg-[#2fbf71] text-white',
}
const LABEL: Record<Bar['kind'], string> = { appointment: 'Appointment', block: 'Time block' }

/** Week view: each day is a column and each event sits inside the column of its own day. */
export function CalendarTimeline() {
  const { schedule, createScheduleItem, updateScheduleItem, deleteScheduleItem } = useStore()
  const [adding, setAdding] = useState<Date | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const today = startOfDay(new Date())
  const wrap = useRef<HTMLDivElement>(null)
  const [col, setCol] = useState(MIN_COL)
  useLayoutEffect(() => {
    const el = wrap.current
    if (!el) return
    const fit = () => setCol(Math.max(MIN_COL, Math.floor((el.clientWidth / DAYS) * 100) / 100))
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(fit)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  // Opens on the usual week (two days back, today third), or, when an event was just added or moved on My Schedule to a day outside that week, on the week of that day.
  const [first, setFirst] = useState(() => {
    const usual = addDays(today, -2)
    const want = calendarFocus()
    if (!want) return usual
    const at = Math.round((startOfDay(want).getTime() - usual.getTime()) / 86_400_000)
    return at >= 0 && at < DAYS ? usual : addDays(startOfDay(want), -2)
  })
  // ...and brings that day into view: on a phone the week is wider than the screen, so the day is scrolled to the middle of it.
  useLayoutEffect(() => {
    const want = calendarFocus()
    clearCalendarFocus()
    const el = wrap.current
    if (!want || !el) return
    const at = Math.round((startOfDay(want).getTime() - first.getTime()) / 86_400_000)
    if (at < 0 || at >= DAYS) return
    const c = Math.max(MIN_COL, Math.floor((el.clientWidth / DAYS) * 100) / 100)
    el.scrollLeft = Math.max(0, at * c - (el.clientWidth - c) / 2)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const mid = addDays(first, 3)
  const thisYear = yearOf(today)
  const years = Array.from({ length: 16 }, (_, i) => thisYear - 10 + i)
  const jump = (year: number, month: number) => setFirst(atWall(year, month, 1))
  const days = Array.from({ length: DAYS }, (_, i) => addDays(first, i))
  const winStart = first.getTime()
  const px = (ms: number) => ((ms - winStart) / 86_400_000) * col

  // One bar per event, sitting inside the column of the day it happens on. Recomputed whenever the
  // visible week changes, so events from other days never show up here.
  const bars = useMemo(() => {
    const perDay: number[] = Array(DAYS).fill(0)
    return [...schedule]
      .sort((x, y) => x.starts_at.localeCompare(y.starts_at))
      .flatMap((e): Bar[] => {
        const day = Math.round((startOfDay(new Date(e.starts_at)).getTime() - winStart) / 86_400_000)
        if (day < 0 || day >= DAYS) return []
        return [{ id: e.id, title: e.title, day, row: perDay[day]++, start: e.starts_at, kind: e.kind, venue: e.venue }]
      })
  }, [schedule, winStart])

  const rows = Math.max(3, ...bars.map((b) => b.row + 1))
  const height = rows * (BAR_H + GAP) + GAP + 28
  const nowX = px(Date.now())

  const chosen = schedule.find((x) => x.id === selected)

  return (
    <section aria-label="Calendar" className="border-t border-line lg:flex lg:flex-1 lg:flex-col">
      <div className="flex px-4 sm:px-6 lg:px-8">
        {/* The arrows, the month and the year start at the left edge, with no title above them, and only Add event is at the right edge. On a phone Add event is only its picture, so the month and the year have room to be read. */}
        <div className="flex w-full items-center gap-1.5 py-3 sm:flex-wrap sm:gap-2">
          <button aria-label="Previous week" onClick={() => setFirst(addDays(first, -7))} className="grid h-9 w-9 shrink-0 place-items-center rounded-control border border-line text-ink2 transition-colors duration-150 ease-calm hover:bg-raised"><ChevronLeft size={16} strokeWidth={1.5} /></button>
          <label className="sr-only" htmlFor="cal-month">Month</label>
          <PlainSelect id="cal-month" value={monthOf(mid)} onChange={(e) => jump(yearOf(mid), Number(e.target.value))} className="flex-1 sm:flex-none">
            {Array.from({ length: 12 }, (_, m) => <option key={m} value={m}>{monthName(m)}</option>)}
          </PlainSelect>
          <label className="sr-only" htmlFor="cal-year">Year</label>
          <PlainSelect id="cal-year" value={yearOf(mid)} onChange={(e) => jump(Number(e.target.value), monthOf(mid))} className="shrink-0">
            {(years.includes(yearOf(mid)) ? years : [...years, yearOf(mid)].sort()).map((y) => <option key={y} value={y}>{y}</option>)}
          </PlainSelect>
          <button aria-label="Next week" onClick={() => setFirst(addDays(first, 7))} className="grid h-9 w-9 shrink-0 place-items-center rounded-control border border-line text-ink2 transition-colors duration-150 ease-calm hover:bg-raised"><ChevronRight size={16} strokeWidth={1.5} /></button>
          <button onClick={() => setAdding(nextFullHour())} className="ml-auto inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-control text-[13px] font-semibold text-accent transition-colors duration-150 ease-calm hover:text-accent-hover sm:w-auto"><Plus size={16} strokeWidth={1.75} aria-hidden="true" /><span className="sr-only sm:not-sr-only">Add event</span></button>
        </div>
      </div>
      <div ref={wrap} className="no-scrollbar overflow-x-auto border-t border-line lg:flex lg:flex-1 lg:flex-col">
        <div className="lg:flex lg:flex-1 lg:flex-col" style={{ width: col * DAYS }}>
          <div className="relative flex border-b border-line bg-page/60 lg:shrink-0" style={{ width: col * DAYS }}>
            {days.map((d) => {
              const isToday = sameDay(d, today)
              return (
                <div key={d.toISOString()} style={{ width: col }} className="py-3 text-center">
                  {(dayOfMonth(d) === 1 || d === days[0]) && <p className="text-[10px] font-semibold leading-3 text-ink3">{dateText(d, { month: 'short', year: yearOf(d) !== yearOf(today) ? 'numeric' : undefined })}</p>}
                  <p className={cn('tnum text-[16px] font-semibold leading-5', isToday ? 'text-accent' : 'text-ink')}>{dayOfMonth(d)}</p>
                  <p className={cn('text-[11px] leading-4', isToday ? 'font-semibold text-accent' : 'text-ink3')}>{dateText(d, { weekday: 'short' })}</p>
                </div>
              )
            })}
          </div>
          <div className="relative lg:flex-1" style={{ width: col * DAYS, minHeight: height }}>
            {days.map((d, i) => (
              <button key={d.toISOString()} aria-label={`Add an event on ${dateText(d, { weekday: 'long', month: 'long', day: 'numeric' })}`}
                onClick={() => setAdding(atTime(d, 9))}
                className="absolute bottom-0 top-0 border-l border-line transition-colors duration-150 ease-calm hover:bg-accent/5" style={{ left: i * col, width: col }} />
            ))}
            {bars.map((b) => (
              <button key={b.id} onClick={() => setSelected(b.id)} title={`${b.title} · ${LABEL[b.kind]} · ${formatTime(b.start)}${b.venue ? ` · ${b.venue}` : ''}`}
                className={cn('absolute flex items-center rounded-control px-3 py-1 text-left text-[13px] leading-[16px] font-semibold shadow-small transition-opacity duration-150 ease-calm hover:opacity-90', KIND[b.kind])}
                style={{ left: b.day * col + INSET, width: col - INSET * 2, top: GAP + 28 + b.row * (BAR_H + GAP), height: BAR_H }}>
                <span className="min-w-0"><span className="block truncate">{b.title}</span><span className="tnum block text-[11px] font-normal leading-[14px] opacity-80">{formatTime(b.start)}</span></span>
              </button>
            ))}
            {nowX >= 0 && nowX <= col * DAYS && <div aria-hidden="true" className="pointer-events-none absolute bottom-0 top-0 w-px bg-accent" style={{ left: nowX }}>
              <span className="tnum absolute -left-[26px] top-1 whitespace-nowrap rounded-md bg-accent px-2 py-0.5 text-[11px] font-semibold text-white">{formatTime(new Date().toISOString())}</span>
            </div>}
          </div>
        </div>
      </div>
      {adding && <EventDialog defaultStart={adding} onClose={() => setAdding(null)} onSave={createScheduleItem} />}
      {chosen && (
        <EventDialog key={chosen.id} item={chosen} onClose={() => setSelected(null)}
          onSave={({ title, kind, starts_at, ends_at, venue }) => updateScheduleItem(chosen.id, { title, kind, starts_at, ends_at, venue })}
          onDelete={() => deleteScheduleItem(chosen.id)}
          onEnd={() => updateScheduleItem(chosen.id, { ends_at: new Date().toISOString() })} />
      )}
    </section>
  )
}
