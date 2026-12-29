import { memo, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '../../lib/cn'
import { levelOf, type Cell, type Count, type Grid, type Measure } from './series'

/** How dark each step is: none, then the brand blue in four strengths. */
const LEVEL = ['bg-ink/[0.07]', 'bg-accent/[0.28]', 'bg-accent/[0.5]', 'bg-accent/[0.75]', 'bg-accent'] as const

/** What a day's number is of, for one and for more: "3 tasks completed" when read out, "3 completed" in the tooltip. */
const NOUN: Record<Count, readonly [one: string, many: string]> = { added: ['task', 'tasks'], completed: ['task', 'tasks'], deleted: ['task', 'tasks'] }
const VERB: Record<Count, string> = { added: 'added', completed: 'completed', deleted: 'deleted' }
const said = (m: Count, n: number) => [NOUN[m][n === 1 ? 0 : 1], VERB[m]].join(' ')
/** What a day is called for a screen reader: its note when the grid is shaded by the grade of each day, else its number. */
const spoken = (c: Cell, m: Measure) => (m === 'activity' ? (c.note ?? '') : `${c.value} ${said(m, c.value)}`)

/** The days of the week named down the left, every other row, as a calendar does (the grid starts on a Monday). */
const WEEKDAYS = ['Mon', '', 'Wed', '', 'Fri', '', ''] as const
/** The width of the column of weekday names, in pixels. */
const NAMES_W = 28

/** The most a square is allowed to grow, and how wide the whole grid gets, so a few weeks do not turn into a wall of big squares. */
const MAX_CELL = 32
const MAX_WIDTH = 900
/** The least a square may shrink to. A year of weeks does not fit a phone at that size, so the grid scrolls sideways there, set on today. */
const MIN_CELL = 8

interface Props {
  grid: Grid
  measure: Measure
  /** What the list of days is called for a screen reader. */
  label: string
  /** The space between squares, in pixels. */
  gap?: number
  /** The most a square may grow to, in pixels (the page lets them grow more than a small picture does). */
  maxCell?: number
  /** Something under the grid, as wide as the grid is and centred with it (the key to the shades, for one). */
  footer?: ReactNode
  className?: string
}

interface SquareProps {
  cell: Cell
  level: 0 | 1 | 2 | 3 | 4
  measure: Measure
  /** Which side its words open to: as wide as they are, so by the edges they open inwards instead of off the screen. */
  side: string
  shown: boolean
  show: (key: string | null) => void
}

/** The same square again: its cell is a new object each time the grid is built, so it is compared by what is in it, and a year of days is not drawn again for nothing. */
const sameSquare = (a: SquareProps, b: SquareProps) =>
  a.cell.key === b.cell.key && a.cell.long === b.cell.long && a.cell.value === b.cell.value && a.cell.note === b.cell.note
  && a.level === b.level && a.measure === b.measure && a.side === b.side && a.shown === b.shown && a.show === b.show

/** One day. Its words are only there while it is pointed at, tapped or focused, so a year of days stays light. */
const Square = memo(function Square({ cell, level, measure, side, shown, show }: SquareProps) {
  return (
    <li tabIndex={0} aria-label={`${cell.long}: ${spoken(cell, measure)}`}
      onMouseEnter={() => show(cell.key)} onMouseLeave={() => show(null)} onFocus={() => show(cell.key)} onBlur={() => show(null)}
      className={cn('relative aspect-square cursor-default rounded-[3px] outline-none transition-shadow duration-150 hover:ring-1 hover:ring-ink/40 focus:ring-2 focus:ring-accent', LEVEL[level])}>
      {shown && (
        <span aria-hidden="true" className={cn('pointer-events-none absolute bottom-full z-20 mb-2 whitespace-nowrap rounded-xl bg-raised px-3 py-2 text-[12px] leading-none text-ink shadow-small', side)}>
          <span className="block text-ink2">{cell.long}</span>
          {measure === 'activity'
            ? <span className="mt-1.5 block font-medium">{cell.note}</span>
            : <span className="mt-1.5 block"><span className="tnum text-[14px] font-medium">{cell.value}</span> {VERB[measure]}</span>}
        </span>
      )}
    </li>
  )
}, sameSquare)

/**
 * The activity grid: a square for every day, a column for every week (Monday at the top), the months named along the top and Mon, Wed and Fri down
 * the side, and the brand blue darker for the days with more (for the activity map, the days where more was done). Pointing at a day, tapping it, or the keyboard opens its date and what it says above it.
 */
export const HeatGrid = memo(function HeatGrid({ grid, measure, label, gap = 3, maxCell = MAX_CELL, footer, className }: Props) {
  const n = grid.weeks.length
  const columns = `${NAMES_W}px repeat(${n}, minmax(0, 1fr))`
  const cell = Math.min(maxCell, Math.floor(MAX_WIDTH / Math.max(1, n)))
  const scroller = useRef<HTMLDivElement>(null)
  const [open, show] = useState<string | null>(null)
  useLayoutEffect(() => { const el = scroller.current; if (el) el.scrollLeft = el.scrollWidth }, [n]) // the latest weeks are the ones to see first
  return (
    // Centred in whatever it is in, when that is wider than the grid is allowed to grow.
    <div className="mx-auto w-full" style={{ maxWidth: NAMES_W + n * cell + n * gap }}>
    {/* The room above the squares is inside the scrolling box, so a tooltip opening over the top row is not cut off. */}
    <div ref={scroller} className={cn('no-scrollbar w-full overflow-x-auto pt-9', className)}>
      <div style={{ minWidth: NAMES_W + n * MIN_CELL + n * gap }}>
        <div aria-hidden="true" className="mb-2 grid h-4 text-[11px] leading-4 text-ink3" style={{ gridTemplateColumns: columns, columnGap: gap }}>
          {grid.months.map((m) => <span key={m.col} className="row-start-1 whitespace-nowrap" style={{ gridColumnStart: m.col + 2 }}>{m.name}</span>)}
        </div>
        <ul aria-label={label} className="grid grid-flow-col" style={{ gridTemplateColumns: columns, gridTemplateRows: 'repeat(7, auto)', gap }}>
          {WEEKDAYS.map((name, row) => <li key={row} aria-hidden="true" className="flex items-center text-[11px] leading-none text-ink3">{name}</li>)}
          {grid.weeks.flatMap((week, col) => week.map((c, row) => {
            if (!c) return <li key={`${col}-${row}`} aria-hidden="true" className="aspect-square" />
            const side = col < n / 4 ? 'left-0' : col >= (n * 3) / 4 ? 'right-0' : 'left-1/2 -translate-x-1/2'
            // The grade of a day is its shade; a count is shaded against the most of any day.
            const level = measure === 'activity' ? (c.value as 0 | 1 | 2 | 3 | 4) : levelOf(c.value, grid.max)
            return <Square key={c.key} cell={c} level={level} measure={measure} side={side} shown={open === c.key} show={show} />
          }))}
        </ul>
      </div>
    </div>
    {footer}
    </div>
  )
})

/** The key to the shades, as the activity maps of a code host have it: Less, the five steps, More. */
export function HeatLegend({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn('flex items-center gap-1 text-[11px] leading-4 text-ink3', className)}>
      <span className="mr-1">Less</span>
      {LEVEL.map((c) => <span key={c} className={cn('h-[10px] w-[10px] rounded-[3px]', c)} />)}
      <span className="ml-1">More</span>
    </div>
  )
}
