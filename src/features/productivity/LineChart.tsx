import { useEffect, useId, useMemo, useReducer, useRef } from 'react'
import { cn } from '../../lib/cn'
import { dateText, sameDay } from '../../lib/dates'
import { longOf, type Count, type Day } from './series'

/** In the order they are drawn and listed: purple for what was added, the brand blue for what was done, and red for what was deleted. */
export const LINES: ReadonlyArray<{ id: Count; name: string; color: string; glow: string }> = [
  { id: 'added', name: 'Added', color: '#b14bf4', glow: 'rgb(177 75 244 / 0.5)' },
  { id: 'completed', name: 'Completed', color: 'rgb(var(--accent))', glow: 'rgb(var(--accent) / 0.6)' },
  { id: 'deleted', name: 'Deleted', color: '#e5484d', glow: 'rgb(229 72 77 / 0.5)' },
]

/** The plot is drawn on a 100 by 100 sheet, with the lowest value on the floor and the highest a little under the top, so a glow is not cut off. */
const TOP = 8
const level = (v: number, most: number) => 100 - (v / most) * (100 - TOP)

/** How long each line takes to come out when the chart is told to draw (see `draw`), in the order they are listed. */
export const DRAW_MS = [1100, 1100, 950] as const
/** When each line starts, in ms after the drawing began: one after the other, but each starts while the one before is still easing in to its end, so the pen never stops and starts again between them. */
export const DRAW_AT = [0, 650, 1300] as const
/** The whole drawing, from the first line starting to the last one ending. */
export const DRAW_TOTAL_MS = Math.max(...DRAW_MS.map((len, i) => DRAW_AT[i]! + len))
/** When `draw` turns off the lines stay this long before they go, so a chart that is fading out is not emptied first. */
export const CLEAR_AFTER_MS = 550
/** Slow at the start and at the end of a line, quick between, so the pen moves like a hand and not like a machine. */
const ease = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * x)
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
/** How far each line has come at `ms` after the drawing began (0 to 1): the first from the start, the second a little later, and so on. */
export function drawn(ms: number): number[] {
  return DRAW_MS.map((len, i) => ease(clamp01((ms - DRAW_AT[i]!) / len)))
}

/** One piece of the curve between two days, as a cubic Bézier: start, first handle, second handle, end. */
type Piece = readonly [number, number, number, number, number, number, number, number]

/**
 * A smooth curve through the points that never swings past the highest or lowest of the ones either side (a day with none does not dip under the
 * floor, and a flat stretch stays flat). Given as its start and its pieces, so it can be drawn as far as it has come.
 */
function curve(pts: ReadonlyArray<readonly [number, number]>): { start: readonly [number, number]; pieces: Piece[] } {
  const n = pts.length
  const start = pts[0]!
  if (n === 1) return { start, pieces: [] }
  const slope = pts.slice(1).map((p, i) => (p[1] - pts[i]![1]) / (p[0] - pts[i]![0]))
  const tan = pts.map((_, i) => {
    if (i === 0) return slope[0]!
    if (i === n - 1) return slope[n - 2]!
    const a = slope[i - 1]!
    const b = slope[i]!
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  })
  const pieces: Piece[] = []
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i]!
    const [x1, y1] = pts[i + 1]!
    const w = (x1 - x0) / 3
    pieces.push([x0, y0, x0 + w, y0 + tan[i]! * w, x1 - w, y1 - tan[i + 1]! * w, x1, y1])
  }
  return { start, pieces }
}

/**
 * The curve as far as `p` of the way along it (0 to 1) across the days, and the point it has come to. The days are evenly spaced and the handles a third of the way, so
 * the curve moves across at an even pace within each piece, and the piece that is part way is cut exactly (de Casteljau) at that fraction: no dashes, so it does not depend on how
 * the stroke is scaled, and the end is the line's own round end.
 */
function trace(c: ReturnType<typeof curve>, p: number): { d: string; end: readonly [number, number] } {
  const f = (v: number) => v.toFixed(2)
  const { start, pieces } = c
  let d = `M${f(start[0])} ${f(start[1])}`
  if (pieces.length === 0 || p <= 0) return { d, end: start }
  const whole = Math.min(1, p) * pieces.length
  const k = Math.min(pieces.length - 1, Math.floor(whole))
  const u = whole - k
  let end: readonly [number, number] = start
  for (let i = 0; i <= k; i++) {
    const [x0, y0, ax, ay, bx, by, x1, y1] = pieces[i]!
    const t = i < k || u >= 1 ? 1 : u
    if (t >= 1) { d += ` C${f(ax)} ${f(ay)} ${f(bx)} ${f(by)} ${f(x1)} ${f(y1)}`; end = [x1, y1]; continue }
    if (t <= 0) break
    const lerp = (a: number, b: number) => a + (b - a) * t
    const q1x = lerp(x0, ax), q1y = lerp(y0, ay), rx = lerp(ax, bx), ry = lerp(ay, by), sx = lerp(bx, x1), sy = lerp(by, y1)
    const q2x = lerp(q1x, rx), q2y = lerp(q1y, ry), tx = lerp(rx, sx), ty = lerp(ry, sy)
    const q3x = lerp(q2x, tx), q3y = lerp(q2y, ty)
    d += ` C${f(q1x)} ${f(q1y)} ${f(q2x)} ${f(q2y)} ${f(q3x)} ${f(q3y)}`
    end = [q3x, q3y]
  }
  return { d, end }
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
  /**
   * Left out, the chart is whole, as on the page. When it is given: while false the lines are not there; when it turns true they come out one after the other (Added, Completed,
   * Deleted), each drawn from the left to the day it ends on, the fill under Completed with it, and each line's ringed end dot comes in when the line is done. If it is true from the
   * start the chart is whole at once.
   */
  draw?: boolean
  className?: string
}

/**
 * The lines of the Productivity page: for every day, the tasks added, completed and deleted, as smooth lines in the brand colours with a soft glow,
 * a faded fill under the completed ones and a ringed dot where each ends, today. Pointing at a day, tapping it, or the keyboard draws a line
 * down it with a dot on each line, and opens its date and numbers above it.
 */
export function LineChart({ days, label, height = 180, now = new Date(), tour, draw, className }: Props) {
  const fill = useId().replace(/:/g, '')
  const n = days.length
  const most = Math.max(1, ...days.flatMap((d) => [d.added, d.completed, d.deleted]))
  // A day sits in the middle of its column, over its name.
  const at = (i: number) => ((i + 0.5) / n) * 100
  const curves = useMemo(() => LINES.map((x) => curve(days.map((d, i) => [at(i), level(d[x.id], most)] as const))), [days, n, most]) // eslint-disable-line react-hooks/exhaustive-deps
  // How far each line has come (0 to 1). Whole unless the chart was told to draw and has not yet. It is kept outside the state, and each frame moves the
  // lines themselves (their `d`) and does not draw the whole chart again; the chart is only drawn again when the markup changes: when a line starts or is done.
  const progress = useRef<number[]>(LINES.map(() => (draw === false ? 0 : 1)))
  const come = progress.current
  const [, redraw] = useReducer((k: number) => k + 1, 0)
  const was = useRef(draw)
  const pen = useRef<Array<SVGPathElement | null>>([])
  const under = useRef<SVGPathElement | null>(null)
  const traced = curves.map((c, i) => trace(c, come[i]!))
  const areaOf = (t: typeof traced) => `${t[1]!.d} L${t[1]!.end[0].toFixed(2)} 100 L${at(0).toFixed(2)} 100 Z`
  const area = areaOf(traced)
  const paint = useRef<(c: number[]) => void>(() => undefined)
  paint.current = (c) => {
    const t = curves.map((x, i) => trace(x, c[i]!))
    t.forEach((x, i) => pen.current[i]?.setAttribute('d', x.d))
    under.current?.setAttribute('d', areaOf(t))
  }
  useEffect(() => {
    if (draw === undefined) return
    const changed = was.current !== draw
    was.current = draw
    if (!draw) {
      const id = window.setTimeout(() => { progress.current = LINES.map(() => 0); redraw() }, CLEAR_AFTER_MS)
      return () => window.clearTimeout(id)
    }
    if (!changed) return // it was true when it appeared (or this is the second run in development): whole already
    const shape = (c: number[]) => c.map((v) => (v >= 1 ? 2 : v > 0 ? 1 : 0)).join('') // what the markup shows of it: not started, on the way, or done
    let frame = 0
    let began = -1
    const tick = (now: number) => {
      if (began < 0) began = now
      const ms = now - began
      const before = shape(progress.current)
      progress.current = drawn(ms)
      paint.current(progress.current)
      if (shape(progress.current) !== before) redraw()
      if (ms < DRAW_TOTAL_MS) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [draw])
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
          {come[1]! > 0 && <path ref={under} d={area} fill={`url(#${fill})`} />}
          {LINES.map((x, i) => (
            <path key={x.id} ref={(el) => { pen.current[i] = el }} d={traced[i]!.d} fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"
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
                {LINES.map((x, k) => (
                  <span key={x.id} aria-hidden="true" data-dot={x.id}
                    className={cn('pointer-events-none absolute left-1/2 z-10 h-[9px] w-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-card transition-opacity',
                      (last && come[k]! >= 1) || shown ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus:opacity-100')}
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
