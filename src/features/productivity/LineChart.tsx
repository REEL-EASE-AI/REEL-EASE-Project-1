import { useId } from 'react'
import { cn } from '../../lib/cn'
import { dateText, sameDay } from '../../lib/dates'
import { longOf, type Day, type Measure } from './series'

/** In the order they are drawn and listed: purple for what was added, the brand blue for what was done, and red for what was deleted. */
export const LINES: ReadonlyArray<{ id: Measure; name: string; color: string; glow: string }> = [
  { id: 'added', name: 'Added', color: '#b14bf4', glow: 'rgb(177 75 244 / 0.5)' },
  { id: 'completed', name: 'Completed', color: 'rgb(var(--accent))', glow: 'rgb(var(--accent) / 0.6)' },
  { id: 'deleted', name: 'Deleted', color: '#e5484d', glow: 'rgb(229 72 77 / 0.5)' },
]

/** The plot is drawn on a 100 by 100 sheet, with the lowest value on the floor and the highest a little under the top, so a glow is not cut off. */
const TOP = 8
const level = (v: number, most: number) => 100 - (v / most) * (100 - TOP)

/**
 * A smooth curve through the points that never swings past the highest or lowest of the ones either side (a day with none does not dip under the
 * floor, and a flat stretch stays flat).
 */
function smooth(pts: ReadonlyArray<readonly [number, number]>): string {
  const n = pts.length
  const f = (v: number) => v.toFixed(2)
  if (n === 1) return `M${f(pts[0]![0])} ${f(pts[0]![1])}`
  const slope = pts.slice(1).map((p, i) => (p[1] - pts[i]![1]) / (p[0] - pts[i]![0]))
  const tan = pts.map((_, i) => {
    if (i === 0) return slope[0]!
    if (i === n - 1) return slope[n - 2]!
    const a = slope[i - 1]!
    const b = slope[i]!
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  })
  let d = `M${f(pts[0]![0])} ${f(pts[0]![1])}`
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i]!
    const [x1, y1] = pts[i + 1]!
    const w = (x1 - x0) / 3
    d += ` C${f(x0 + w)} ${f(y0 + tan[i]! * w)} ${f(x1 - w)} ${f(y1 - tan[i + 1]! * w)} ${f(x1)} ${f(y1)}`
  }
  return d
}

/** What each line is, in colour and name: the row under the heading of the Productivity page (and of its pictures on the home page). */
export function LineLegend({ className }: { className?: string }) {
  return (
    <ul className={cn('flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink2', className)}>
      {LINES.map((x) => (
        <li key={x.id} className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: x.color }} aria-hidden="true" />
          {x.name}
        </li>
      ))}
    </ul>
  )
}

interface Props {
  days: ReadonlyArray<Day>
  /** What the list of days is called for a screen reader. */
  label: string
  /** The height of the plot, in pixels. */
  height?: number
  now?: Date
  /** The home page's tour (a picture the keyboard does not enter): every day can be pointed at by name (data-t), and one can be held open. */
  tour?: { open: string | null }
  className?: string
}

/**
 * The lines of the Productivity page: for every day, the tasks added, completed and deleted, as smooth lines in the brand colours with a soft glow,
 * a faded fill under the completed ones and a ringed dot where each ends, today. Pointing at a day, tapping it, or the keyboard draws a line
 * down it with a dot on each line, and opens its date and numbers above it.
 */
export function LineChart({ days, label, height = 180, now = new Date(), tour, className }: Props) {
  const fill = useId().replace(/:/g, '')
  const n = days.length
  const most = Math.max(1, ...days.flatMap((d) => [d.added, d.completed, d.deleted]))
  // A day sits in the middle of its column, over its name.
  const at = (i: number) => ((i + 0.5) / n) * 100
  const line = (id: Measure) => smooth(days.map((d, i) => [at(i), level(d[id], most)] as const))
  const area = (id: Measure) => `${line(id)} L${at(n - 1).toFixed(2)} 100 L${at(0).toFixed(2)} 100 Z`
  // About ten names under the plot at most, counted back from today so that today is always named.
  const every = n <= 7 ? 1 : n <= 14 ? 2 : 3
  const week = n <= 7
  const slot = 'min-w-0 flex-1'
  return (
    <div className={cn('w-full', className)}>
      <div className="relative" style={{ height }}>
        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
          <defs>
            <linearGradient id={fill} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="rgb(var(--accent))" stopOpacity="0.32" />
              <stop offset="1" stopColor="rgb(var(--accent))" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[TOP, TOP + 23, TOP + 46, TOP + 69].map((y) => (
            <line key={y} x1="0" x2="100" y1={y} y2={y} strokeWidth="2" strokeLinecap="round" strokeDasharray="0.1 7" vectorEffect="non-scaling-stroke" style={{ stroke: 'rgb(var(--ink) / 0.2)' }} />
          ))}
          <line x1="0" x2="100" y1="100" y2="100" strokeWidth="1" vectorEffect="non-scaling-stroke" style={{ stroke: 'rgb(var(--ink) / 0.22)' }} />
          <path d={area('completed')} fill={`url(#${fill})`} />
          {LINES.map((x) => (
            <path key={x.id} d={line(x.id)} fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"
              style={{ stroke: x.color, filter: `drop-shadow(0 0 4px ${x.glow})` }} />
          ))}
        </svg>

        <ul aria-label={label} className="absolute inset-0 flex">
          {days.map((d, i) => {
            const tallest = Math.max(d.added, d.completed, d.deleted)
            // As wide as its words, so by the edges it opens inwards instead of off the screen.
            const side = i < n / 4 ? 'left-0' : i >= (n * 3) / 4 ? 'right-0' : 'left-1/2 -translate-x-1/2'
            const long = longOf(d.date, now)
            const last = i === n - 1
            const shown = tour?.open === d.key
            return (
              <li key={d.key} {...(tour ? { 'data-t': `pt-${d.key}` } : { tabIndex: 0 })} aria-label={`${long}: ${d.added} added, ${d.completed} completed, ${d.deleted} deleted`}
                className={cn(slot, 'group relative h-full cursor-default rounded-[6px] outline-none focus-visible:ring-2 focus-visible:ring-accent')}>
                <span aria-hidden="true" className={cn('pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-ink/25 opacity-0 transition-opacity group-hover:opacity-100 group-focus:opacity-100', shown && 'opacity-100')} />
                {LINES.map((x) => (
                  <span key={x.id} aria-hidden="true" data-dot={x.id}
                    className={cn('pointer-events-none absolute left-1/2 z-10 h-[9px] w-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-card transition-opacity',
                      last || shown ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus:opacity-100')}
                    style={{ top: `${level(d[x.id], most)}%`, borderColor: x.color, boxShadow: `0 0 6px ${x.glow}` }} />
                ))}
                <span aria-hidden="true" style={{ bottom: `calc(${100 - level(tallest, most)}% + 12px)` }}
                  className={cn('pointer-events-none absolute z-20 whitespace-nowrap rounded-xl bg-raised px-3 py-2 text-[12px] leading-none text-ink opacity-0 shadow-small transition-opacity group-hover:opacity-100 group-focus:opacity-100', shown && 'opacity-100', side)}>
                  <span className="block text-ink2">{long}</span>
                  <span className="mt-1.5 flex items-center gap-3">
                    {LINES.map((x) => (
                      <span key={x.id} className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full" style={{ background: x.color }} />
                        <span className="tnum text-[14px] font-medium">{d[x.id]}</span>
                      </span>
                    ))}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      </div>

      <ul aria-hidden="true" className="mt-2 flex">
        {days.map((d, i) => (
          <li key={d.key} className={cn(slot, 'text-center text-[11px] leading-4 text-ink3', sameDay(d.date, now) && 'font-semibold text-ink')}>
            <span className="whitespace-nowrap">{(n - 1 - i) % every === 0 ? dateText(d.date, week ? { weekday: 'narrow' } : { day: 'numeric' }) : '\u00a0'}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
