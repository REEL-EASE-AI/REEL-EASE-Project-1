import { cn } from '../../lib/cn'
import type { Bar } from './series'

interface Props {
  bars: ReadonlyArray<Bar>
  /** What the list of days is called for a screen reader. */
  label: string
  /** The height of the bars' area, in pixels. */
  height?: number
  /** The most a bar may grow to, in pixels wide (a bar is a little over half of the room its day has). */
  maxBar?: number
  /** The home page's tour (a picture the keyboard does not enter): every bar can be pointed at by name (data-t), and one can be held open. */
  tour?: { open: string | null }
  className?: string
}

/** The brand blue, strong at the top of a bar and fading down to the foot of it. */
const FILL = 'linear-gradient(to top, rgb(var(--accent) / 0.12), rgb(var(--accent)))'

/**
 * The bars of the Productivity page: a thin bar for every day, as tall as the tasks completed that day, in a blue that fades towards the
 * bottom, with the days numbered under them. Pointing at a bar, tapping it, or the keyboard opens its date and number above it.
 */
export function BarChart({ bars, label, height = 132, maxBar = 22, tour, className }: Props) {
  const n = bars.length
  const most = Math.max(1, ...bars.map((b) => b.value))
  // About ten names under the bars at most, counted back from today so that today is always named.
  const every = n <= 7 ? 1 : n <= 14 ? 2 : 3
  const slot = 'min-w-0 flex-1'
  return (
    <div className={cn('w-full', className)}>
      <ul aria-label={label} className="flex items-end" style={{ height }}>
        {bars.map((b, i) => {
          const tall = b.value ? Math.max(6, (b.value / most) * 100) : 0
          // As wide as its words, so by the edges it opens inwards instead of off the screen.
          const side = i < n / 4 ? 'left-0' : i >= (n * 3) / 4 ? 'right-0' : 'left-1/2 -translate-x-1/2'
          const shown = tour?.open === b.key
          return (
            <li key={b.key} {...(tour ? { 'data-t': `pt-${b.key}` } : { tabIndex: 0 })} aria-label={`${b.long}: ${b.value} ${b.value === 1 ? 'task' : 'tasks'} completed`}
              className={cn(slot, 'group relative flex h-full cursor-default items-end justify-center rounded-[4px] outline-none focus:ring-2 focus:ring-accent')}>
              {b.value
                ? <span aria-hidden="true" className="block w-[56%] rounded-t-[4px] transition-[filter] duration-150 group-hover:brightness-125 group-focus:brightness-125" style={{ height: `${tall}%`, maxWidth: maxBar, background: FILL }} />
                : <span aria-hidden="true" className="block h-[2px] w-[56%] rounded-full bg-ink/[0.12]" style={{ maxWidth: maxBar }} />}
              <span aria-hidden="true" style={{ bottom: `calc(${tall}% + 8px)` }}
                className={cn('pointer-events-none absolute z-20 whitespace-nowrap rounded-xl bg-raised px-3 py-2 text-[12px] leading-none text-ink opacity-0 shadow-small transition-opacity group-hover:opacity-100 group-focus:opacity-100', shown && 'opacity-100', side)}>
                <span className="block text-ink2">{b.long}</span>
                <span className="mt-1.5 block"><span className="tnum text-[14px] font-medium">{b.value}</span> completed</span>
              </span>
            </li>
          )
        })}
      </ul>
      <ul aria-hidden="true" className="mt-2 flex">
        {bars.map((b, i) => (
          <li key={b.key} className={cn(slot, 'text-center text-[11px] leading-4 text-ink3', b.today && 'font-semibold text-ink')}>
            <span className="whitespace-nowrap">{(n - 1 - i) % every === 0 ? b.label : '\u00a0'}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
