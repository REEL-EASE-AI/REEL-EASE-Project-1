import { useMemo, useState } from 'react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { PageHeader } from '../../components/ui/PageHeader'
import { cn } from '../../lib/cn'
import { isOverdue } from '../../lib/dates'
import { LINES, LineChart } from './LineChart'
import { buildDays, RANGES, type Range } from './series'
import { useTaskLog } from './useTaskLog'

export function ProductivityPage() {
  const { tasks } = useStore()
  const { user } = useAuth()
  const log = useTaskLog(user?.id ?? '')
  const [range, setRange] = useState<Range>('1m')

  const m = useMemo(() => {
    const done = tasks.filter((t) => t.is_completed).length
    const open = tasks.length - done
    const overdue = tasks.filter((t) => !t.is_completed && isOverdue(t.due_at)).length
    return { done, open, overdue, total: tasks.length }
  }, [tasks])
  const period = RANGES.find((r) => r.id === range)!
  const days = useMemo(() => buildDays(period.days, tasks, log), [period.days, tasks, log])
  const rate = m.total ? Math.round((m.done / m.total) * 100) : 0

  return (
    <>
      <PageHeader title="Productivity" />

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
          {LINES.map((x) => (
            <li key={x.id} className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: x.color }} aria-hidden="true" />
              {x.name}
            </li>
          ))}
        </ul>

        {/* A little room above the lines for the tooltip, which opens over the card's own heading when a point is a high one. */}
        <div className="mt-1 pt-14">
          <LineChart days={days} label={`Tasks added, completed and deleted each day, for the ${period.long.toLowerCase()}`} />
        </div>
      </section>
    </>
  )
}
