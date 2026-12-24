import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { PageHeader } from '../../components/ui/PageHeader'
import { cn } from '../../lib/cn'
import { isOverdue } from '../../lib/dates'
import { ensureBackfilled, loadTaskLog, TASK_LOG_CHANGED, type TaskLog } from '../tasks/taskLog'
import { buildSeries, RANGES, type Range } from './series'

/** In the order they are drawn, and listed. */
const SERIES = [
  { id: 'added', name: 'Added', color: '#b3c4e6' },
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
  const dense = series.length > 8 // 14 days: the bars sit closer so each stays wide enough to see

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
              <span className="h-3 w-3 rounded-[4px]" style={{ background: s.color }} aria-hidden="true" />
              {s.name}
            </li>
          ))}
        </ul>

        {/* A little room above the bars for the tooltip, which opens over the card's own heading when the bar is tall. */}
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
              {Array.from({ length: TICKS + 1 }, (_, i) => (
                <div key={i} aria-hidden="true"
                  className={i === 0 ? 'absolute inset-x-0 border-t border-ink/20' : 'absolute inset-x-0 border-t border-dashed border-ink/10'}
                  style={{ bottom: `${(i / TICKS) * 100}%` }} />
              ))}

              <ul className="absolute inset-0 flex" aria-label={`Added, completed and deleted tasks, for the ${period}`}>
                {series.map((s, i) => {
                  const tallest = Math.max(s.added, s.completed, s.deleted)
                  // The tooltip is as wide as its words, so by the edges of the card it opens inwards instead of off the screen.
                  const side = i < series.length / 3 ? 'left-0' : i >= (series.length * 2) / 3 ? 'right-0' : 'left-1/2 -translate-x-1/2'
                  return (
                    <li key={s.key} tabIndex={0} aria-label={`${s.long}: ${s.added} added, ${s.completed} completed, ${s.deleted} deleted`}
                      className={cn('group pointer-events-none relative flex h-full min-w-0 flex-1 items-end justify-center rounded-xl outline-none', dense ? 'gap-px px-px' : 'gap-[2px] px-0.5 sm:gap-1')}>
                      {/* Pointing at a bar, tapping it, or the keyboard highlights the column and shows the numbers above it. Only the bars take the
                          pointer (the column itself does not), so the empty space around them does nothing. */}
                      <span aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-[-6px] z-0 rounded-xl bg-ink/[0.05] opacity-0 transition-opacity group-hover:opacity-100 group-focus:opacity-100"
                        style={{ height: `max(36px, calc(${pct(tallest)} + 12px))` }}>
                        <span className={cn('absolute bottom-full z-20 mb-2 flex flex-col gap-1.5 whitespace-nowrap rounded-xl bg-[#1f2937] px-3 py-2 text-[13px] leading-none text-white shadow-lg', side)}>
                          <span className="font-medium">{s.long}</span>
                          {SERIES.map((x) => (
                            <span key={x.id} className="flex items-center gap-2">
                              <span className="h-3 w-3 rounded-[4px]" style={{ background: x.color }} />
                              <span className="tnum">{s[x.id]}</span> {x.name.toLowerCase()}
                            </span>
                          ))}
                        </span>
                      </span>
                      {SERIES.map((x) => (
                        <span key={x.id} className="pointer-events-auto relative z-10 w-full max-w-6 rounded-md" style={{ height: pct(s[x.id]), minHeight: s[x.id] ? 3 : 0, background: x.color }} />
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
