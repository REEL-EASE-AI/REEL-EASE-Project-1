import { useEffect, useId, useMemo, useState } from 'react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { PageHeader } from '../../components/ui/PageHeader'
import { cn } from '../../lib/cn'
import { isOverdue } from '../../lib/dates'
import { ensureBackfilled, loadTaskLog, TASK_LOG_CHANGED, type TaskLog } from '../tasks/taskLog'
import { buildSeries, RANGES, type Range } from './series'

/** In the order they are drawn, and listed. */
const SERIES = [
  { id: 'added', name: 'Added', color: '#8fb2f5' },
  { id: 'completed', name: 'Completed', color: '#5b57f5' },
  { id: 'deleted', name: 'Deleted', color: '#ee8a8f' },
] as const
const TICKS = 4
const PLOT_H = 132

/** Round the top of the scale up so the axis always has even steps (0 to 4 for small counts). */
function scale(maxCount: number): { step: number; top: number } {
  const step = Math.max(1, Math.ceil(maxCount / TICKS))
  return { step, top: step * TICKS }
}

/** The counts of deleted tasks kept on this device, read again whenever they change (here, in another tab, or by ORA). */
function useTaskLog(userId: string): TaskLog {
  const [log, setLog] = useState(() => loadTaskLog(userId))
  useEffect(() => {
    const read = () => setLog(loadTaskLog(userId))
    if (userId) ensureBackfilled(userId) // the deletions made before the counts were kept, read in once
    read()
    window.addEventListener(TASK_LOG_CHANGED, read)
    window.addEventListener('storage', read)
    return () => { window.removeEventListener(TASK_LOG_CHANGED, read); window.removeEventListener('storage', read) }
  }, [userId])
  return log
}

export function ProductivityPage() {
  const { tasks } = useStore()
  const { user } = useAuth()
  const log = useTaskLog(user?.id ?? '')
  const [range, setRange] = useState<Range>('1w')

  const m = useMemo(() => {
    const done = tasks.filter((t) => t.is_completed).length
    const open = tasks.length - done
    const overdue = tasks.filter((t) => !t.is_completed && isOverdue(t.due_at)).length
    return { done, open, overdue, total: tasks.length }
  }, [tasks])
  const series = useMemo(() => buildSeries(range, tasks, log), [range, tasks, log])
  const period = RANGES.find((r) => r.id === range)!.long.toLowerCase()

  const { step, top } = scale(Math.max(0, ...series.flatMap((s) => [s.added, s.completed, s.deleted])))
  const rate = m.total ? Math.round((m.done / m.total) * 100) : 0
  const pct = (n: number) => `${(n / top) * 100}%`
  const gradient = useId().replace(/:/g, '')
  // Each series is one line across the days, with a soft fill under it. A day sits in the middle of its column, under its letter.
  const n = series.length
  const at = (i: number) => ((i + 0.5) / n) * 100
  const level = (v: number) => 100 - (v / top) * 100
  const line = (id: (typeof SERIES)[number]['id']) => series.map((d, i) => `${i ? 'L' : 'M'}${at(i).toFixed(2)} ${level(d[id]).toFixed(2)}`).join(' ')
  const area = (id: (typeof SERIES)[number]['id']) => `${line(id)} L${at(n - 1).toFixed(2)} 100 L${at(0).toFixed(2)} 100 Z`

  return (
    <>
      <PageHeader title="Productivity" sub="Based on the tasks you have actually completed" />

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ['Completed', m.done, `of ${m.total} tasks`],
          ['Completion rate', `${rate}%`, 'of all tasks'],
          ['Open', m.open, 'still to do'],
          ['Overdue', m.overdue, 'past their due time'],
        ].map(([label, value, note]) => (
          <div key={label as string} className="card p-4">
            <dt className="text-[13px] leading-5 text-ink2">{label}</dt>
            <dd className="tnum mt-2 text-[30px] font-medium leading-none">{value}</dd>
            <p className="meta mt-2">{note}</p>
          </div>
        ))}
      </dl>

      <section aria-label="Tasks over time" className="card mt-6 p-4 sm:p-5">
        {/* One line on every screen: the heading at the left and the choice of period at the right never wrap (the choice is a little smaller on a phone to fit beside it). */}
        <div className="flex items-center justify-between gap-x-2 sm:gap-x-3">
          <h2 className="whitespace-nowrap text-[16px] font-semibold leading-6 sm:text-[17px]">Task in the last</h2>
          <div role="radiogroup" aria-label="Period" className="flex shrink-0 rounded-control bg-raised p-0.5">
            {RANGES.map((r) => {
              const on = r.id === range
              return (
                <button key={r.id} type="button" role="radio" aria-checked={on} aria-label={r.long} onClick={() => setRange(r.id)}
                  className={cn('h-7 min-w-[1.875rem] rounded-[8px] px-1.5 text-[12px] font-medium transition-colors duration-150 ease-calm sm:min-w-[2.5rem] sm:px-2.5',
                    on ? 'bg-card text-ink shadow-small' : 'text-ink3 hover:text-ink')}>
                  {r.label}
                </button>
              )
            })}
          </div>
        </div>

        <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink2">
          {SERIES.map((s) => (
            <li key={s.id} className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} aria-hidden="true" />
              {s.name}
            </li>
          ))}
        </ul>

        {/* A little room above the lines for the tooltip, which opens over the card's own heading when a point is high. */}
        <div className="mt-1 flex gap-2 pt-5">
          <div className="relative w-5 shrink-0" style={{ height: PLOT_H }} aria-hidden="true">
            {Array.from({ length: TICKS + 1 }, (_, i) => (
              <span key={i} className="tnum absolute right-0 translate-y-1/2 text-[12px] leading-none text-ink3" style={{ bottom: `${(i / TICKS) * 100}%` }}>
                {i * step}
              </span>
            ))}
          </div>

          <div className="min-w-0 flex-1">
            <div className="relative" style={{ height: PLOT_H }}>
              {/* The lines and the soft fill under them: no grid, only the figures at the left. */}
              <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
                <defs>
                  {SERIES.map((x) => (
                    <linearGradient key={x.id} id={`${gradient}-${x.id}`} x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0" stopColor={x.color} stopOpacity="0.3" />
                      <stop offset="1" stopColor={x.color} stopOpacity="0" />
                    </linearGradient>
                  ))}
                </defs>
                {SERIES.map((x) => <path key={`${x.id}-area`} d={area(x.id)} fill={`url(#${gradient}-${x.id})`} />)}
                {SERIES.map((x) => (
                  <path key={x.id} d={line(x.id)} fill="none" stroke={x.color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                ))}
              </svg>

              <ul className="absolute inset-0 flex" aria-label={`Added, completed and deleted tasks, for the ${period}`}>
                {series.map((s, i) => {
                  const tallest = Math.max(s.added, s.completed, s.deleted)
                  // The tooltip is as wide as its words, so by the edges of the card it opens inwards instead of off the screen.
                  const side = i < series.length / 3 ? 'left-0' : i >= (series.length * 2) / 3 ? 'right-0' : 'left-1/2 -translate-x-1/2'
                  return (
                    <li key={s.key} tabIndex={0} aria-label={`${s.long}: ${s.added} added, ${s.completed} completed, ${s.deleted} deleted`}
                      className="group pointer-events-none relative h-full min-w-0 flex-1 rounded-xl outline-none">
                      {/* Pointing at a point on a line, tapping it, or the keyboard draws a line down from the highest point of that day, with a dot on each
                          line, and shows the numbers above it. Only the points take the pointer (the column itself does not), so the empty space does nothing. */}
                      <span aria-hidden="true"
                        className="pointer-events-none absolute bottom-0 left-1/2 z-0 w-px -translate-x-1/2 bg-ink/35 opacity-0 transition-opacity group-hover:opacity-100 group-focus:opacity-100"
                        style={{ height: pct(tallest) }}>
                        <span className={cn('absolute bottom-full z-20 mb-3 flex flex-col gap-2 whitespace-nowrap rounded-2xl bg-raised px-4 py-3 text-[13px] leading-none text-ink shadow-small', side)}>
                          <span className="text-ink2">{s.long}</span>
                          {SERIES.map((x) => (
                            <span key={x.id} className="flex items-center gap-2">
                              <span className="h-2.5 w-2.5 rounded-full" style={{ background: x.color }} />
                              <span className="tnum text-[16px] font-medium">{s[x.id]}</span> {x.name.toLowerCase()}
                            </span>
                          ))}
                        </span>
                      </span>
                      {SERIES.map((x) => (
                        <span key={x.id} className="pointer-events-auto absolute left-1/2 z-10 grid h-6 w-6 -translate-x-1/2 translate-y-1/2 place-items-center rounded-full" style={{ bottom: pct(s[x.id]) }}>
                          <span className="h-3 w-3 rounded-full opacity-0 ring-[3px] ring-card transition-opacity group-hover:opacity-100 group-focus:opacity-100" style={{ background: x.color }} />
                        </span>
                      ))}
                    </li>
                  )
                })}
              </ul>
            </div>

            <ul className="mt-2 flex" aria-hidden="true">
              {series.map((s) => (
                <li key={s.key} className={cn('min-w-0 flex-1 text-center text-[12px] text-ink3', s.today && 'font-semibold text-ink')}>{s.label}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </>
  )
}
