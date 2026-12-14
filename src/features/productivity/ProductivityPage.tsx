import { useMemo } from 'react'
import { useStore } from '../../app/DataProvider'
import { PageHeader } from '../../components/ui/PageHeader'
import { addDays, isOverdue, sameDay, startOfDay } from '../../lib/dates'

const DAYS = 7
const DONE_COLOR = '#5b57f5'
const ADDED_COLOR = '#b3c4e6'
const TICKS = 5
const PLOT_H = 240

/** Round the top of the scale up so the axis always has five even steps (0–5 for small counts). */
function scale(maxCount: number): { step: number; top: number } {
  const step = Math.max(1, Math.ceil(maxCount / TICKS))
  return { step, top: step * TICKS }
}

export function ProductivityPage() {
  const { tasks } = useStore()

  const m = useMemo(() => {
    const today = startOfDay(new Date())
    const series = Array.from({ length: DAYS }, (_, i) => {
      const day = addDays(today, i - (DAYS - 1))
      return {
        day,
        done: tasks.filter((t) => t.completed_at && sameDay(new Date(t.completed_at), day)).length,
        added: tasks.filter((t) => sameDay(new Date(t.created_at), day)).length,
      }
    })
    const done = tasks.filter((t) => t.is_completed).length
    const open = tasks.length - done
    const overdue = tasks.filter((t) => !t.is_completed && isOverdue(t.due_at)).length
    return { series, done, open, overdue, total: tasks.length }
  }, [tasks])

  const { step, top } = scale(Math.max(0, ...m.series.flatMap((s) => [s.done, s.added])))
  const rate = m.total ? Math.round((m.done / m.total) * 100) : 0
  const pct = (n: number) => `${(n / top) * 100}%`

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

      <section
        aria-label="Tasks per day"
        className="card mt-6 p-5 sm:p-7"
      >
        <h2 className="text-[22px] font-semibold leading-7">Tasks in the last {DAYS} days</h2>

        <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[15px] text-ink2">
          {[
            ['Completed', DONE_COLOR],
            ['Added', ADDED_COLOR],
          ].map(([name, color]) => (
            <li key={name} className="flex items-center gap-2.5">
              <span className="h-4 w-4 rounded-[5px]" style={{ background: color }} aria-hidden="true" />
              {name}
            </li>
          ))}
        </ul>

        {/* Top padding leaves room for the tooltip above the tallest bar. */}
        <div className="mt-2 flex gap-3 pt-[88px]">
          <div className="relative w-6 shrink-0" style={{ height: PLOT_H }} aria-hidden="true">
            {Array.from({ length: TICKS + 1 }, (_, i) => (
              <span key={i} className="tnum absolute right-0 translate-y-1/2 text-[14px] leading-none text-ink3" style={{ bottom: `${(i / TICKS) * 100}%` }}>
                {i * step}
              </span>
            ))}
          </div>

          <div className="min-w-0 flex-1">
            <div className="relative" style={{ height: PLOT_H }}>
              {Array.from({ length: TICKS + 1 }, (_, i) => (
                <div
                  key={i}
                  aria-hidden="true"
                  className={i === 0 ? 'absolute inset-x-0 border-t border-ink/20' : 'absolute inset-x-0 border-t border-dashed border-ink/10'}
                  style={{ bottom: `${(i / TICKS) * 100}%` }}
                />
              ))}

              <ul className="absolute inset-0 flex" aria-label={`Completed and added tasks for each of the last ${DAYS} days`}>
                {m.series.map((s, i) => {
                  const label = i === DAYS - 1 ? 'Today' : s.day.toLocaleDateString([], { weekday: 'long' })
                  const tallest = Math.max(s.done, s.added)
                  return (
                    <li
                      key={s.day.toISOString()}
                      tabIndex={0}
                      aria-label={`${label}: ${s.done} completed, ${s.added} added`}
                      className="group relative flex h-full flex-1 items-end justify-center gap-1 rounded-2xl outline-none sm:gap-1.5"
                    >
                      {/* Hover and focus highlight with the tooltip on top. */}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-1 right-1 z-0 rounded-2xl bg-ink/[0.05] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                        style={{ bottom: -10, height: `max(48px, calc(${pct(tallest)} + 20px))` }}
                      >
                        <span className="absolute bottom-full left-1/2 mb-2 flex -translate-x-1/2 flex-col gap-2 whitespace-nowrap rounded-xl bg-[#1f2937] px-3.5 py-2.5 text-[15px] leading-none text-white shadow-lg">
                          {[
                            [s.done, 'completed', DONE_COLOR],
                            [s.added, 'added', ADDED_COLOR],
                          ].map(([n, name, color]) => (
                            <span key={name as string} className="flex items-center gap-2.5">
                              <span className="h-4 w-4 rounded-[5px]" style={{ background: color as string }} />
                              <span className="tnum">{n}</span> {name}
                            </span>
                          ))}
                        </span>
                      </span>
                      <span className="relative z-10 w-3 rounded-lg sm:w-8 lg:w-10" style={{ height: pct(s.done), background: DONE_COLOR }} />
                      <span className="relative z-10 w-3 rounded-lg sm:w-8 lg:w-10" style={{ height: pct(s.added), background: ADDED_COLOR }} />
                    </li>
                  )
                })}
              </ul>
            </div>

            <ul className="mt-4 flex" aria-hidden="true">
              {m.series.map((s, i) => (
                <li key={s.day.toISOString()} className="flex-1 text-center text-[14px] text-ink3">
                  {i === DAYS - 1 ? 'Today' : s.day.toLocaleDateString([], { weekday: 'short' })}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </>
  )
}
