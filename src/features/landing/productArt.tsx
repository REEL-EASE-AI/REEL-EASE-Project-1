import { AlarmClock, Check, GRID, glyphOf, glyphPath } from '../../components/ui/PixelIcons'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { DiscordIcon, GoogleIcon } from '../../components/ui/BrandIcons'
import { cn } from '../../lib/cn'
import { addDays, startOfWeek } from '../../lib/dates'
import { LineChart } from '../productivity/LineChart'
import type { Day } from '../productivity/series'
import { dayKey } from '../tasks/taskLog'
import { LIGHT_BLUE_BLOCK, glow } from './styles'

// The four in "What is in it" can be played with (tick a task, pick a block, read a reminder, look at a day), with sample data that goes
// nowhere: they are real buttons, so they have names and can be reached by keyboard. The others are plain drawings, hidden from screen readers:
// the card's heading and sentence say what it is.
//
// The pictures at the foot of the cards on the home page (the three at the top, the four in "What is in it" and the two about staying in control): one plain drawing each, made of the app's own parts and colours (the
// purple appointments and light blue time blocks, the blue unread dot), over a soft glow that rises from the bottom edge. They are hidden
// from screen readers: the card's heading and sentence say what it is.

/** The picture at the foot of a card: it runs to the card's edges and is cut off there. */
const ART = '-mx-6 -mb-6 mt-auto h-[220px] overflow-hidden'

/** What the plain drawings do when the pointer is on their card: the picture lifts a little (not for someone who wants less motion). */
const LIFT = 'transition-transform duration-300 ease-calm motion-safe:group-hover/card:-translate-y-1'

/**
 * `grow`: for a card whose height is set by its neighbours. The picture takes what is left under the text, and no less than 250 px.
 * `label`: the picture can be played with, so it is a group with that name; without it the picture is hidden from screen readers.
 */
function Stage({ children, grow = false, label }: { children: ReactNode; grow?: boolean; label?: string }) {
  return (
    <div {...(label ? { role: 'group', 'aria-label': label } : { 'aria-hidden': 'true' as const })} className={cn(grow ? '-mx-6 -mb-6 mt-8 min-h-[250px] flex-1 overflow-hidden' : ART, 'relative')}>
      <div className="absolute inset-0" style={glow('50% 115%', '100% 100%')} />
      {children}
    </div>
  )
}

// ---------------------------------------------------------------------------------------------------------------------

/** My Tasks: three tasks. Click one to tick it off, or to put it back. */
export function TasksArt() {
  const rows = ['Buy a birthday card', 'Call Sandra', 'Visit the bank']
  const [done, setDone] = useState<Record<string, boolean>>({ 'Buy a birthday card': true })
  return (
    <Stage label="Sample tasks">
      <ul className="ruled absolute inset-x-6 top-9 rounded-xl border border-ink/[0.12] bg-card px-4 text-[13px] shadow-float">
        {rows.map((what) => {
          const on = !!done[what]
          return (
            <li key={what}>
              <button type="button" role="checkbox" aria-checked={on} onClick={() => setDone((d) => ({ ...d, [what]: !d[what] }))} className="group flex h-12 w-full cursor-pointer items-center gap-3 text-left">
                <span className={cn('grid h-5 w-5 shrink-0 place-items-center rounded-[6px] border transition-colors duration-200 group-hover:border-accent', on ? 'border-accent bg-accent' : 'border-ink/30')}>
                  <Check key={String(on)} size={13} strokeWidth={2.5} color="#fff" className={cn('tick-draw transition-opacity duration-200', on ? 'opacity-100' : 'opacity-0')} />
                </span>
                <span className={cn('truncate transition-colors duration-200', on && 'text-ink3 line-through')}>{what}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </Stage>
  )
}

// ---------------------------------------------------------------------------------------------------------------------

/** My Schedule: the week as columns, with three blocks on it: a time block and two appointments. Pick a block and its day is the one lit. */
export function ScheduleArt() {
  const blocks: Array<[number, number, string, string, string]> = [
    [0, 30, 'Pricing', '9:00', LIGHT_BLUE_BLOCK],
    [1, 74, 'Dentist', '13:00', '#6c4cf0'],
    [2, 118, 'Bank', '15:00', '#6c4cf0'],
  ]
  const [picked, setPicked] = useState('Dentist')
  const lit = blocks.find(([, , title]) => title === picked)?.[0]
  return (
    <Stage label="Sample week">
      <div className="absolute inset-x-5 inset-y-0 grid grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className={cn('border-l border-ink/[0.09] transition-colors duration-300', i === lit && 'bg-accent-soft', i === 3 && 'border-r')} />)}
      </div>
      {blocks.map(([col, top, title, time, colour]) => {
        const on = title === picked
        return (
          <button key={title} type="button" aria-pressed={on} aria-label={`${title}, ${time}`} onClick={() => setPicked(title)}
            className="group absolute w-1/4 cursor-pointer px-[3px] text-left" style={{ left: `calc(20px + ${col} * (100% - 40px) / 4)`, top }}>
            <span className={cn('block rounded-lg px-2 py-2 text-[11px] font-medium leading-4 text-white transition-[transform,opacity,box-shadow] duration-200 group-hover:-translate-y-0.5',
              on ? 'shadow-float' : 'opacity-70 group-hover:opacity-100')} style={{ background: colour }}>{title}<br />{time}</span>
          </button>
        )
      })}
    </Stage>
  )
}

// ---------------------------------------------------------------------------------------------------------------------

/** Reminders: two notifications, each with the blue dot of one not yet seen. Click one to read it, or to mark it unread again. */
export function RemindersArt() {
  const items: Array<[string, string]> = [['Call Sandra', '15:30'], ['Dentist', '13:00']]
  const [seen, setSeen] = useState<Record<string, boolean>>({})
  return (
    <Stage label="Sample reminders">
      <div className="absolute inset-x-6 top-10 grid gap-3">
        {items.map(([title, at]) => {
          const read = !!seen[title]
          return (
            <button key={title} type="button" aria-label={`${title}, reminder at ${at}, ${read ? 'read' : 'unread'}`} onClick={() => setSeen((s) => ({ ...s, [title]: !s[title] }))}
              className={cn('flex w-full cursor-pointer items-center gap-3 rounded-xl border border-ink/[0.12] bg-card p-3 text-left shadow-float transition-[transform,opacity] duration-200 hover:-translate-y-0.5', read && 'opacity-60 hover:opacity-100')}>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-accent"><AlarmClock size={18} strokeWidth={1.75} color="#fff" /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">{title}</span>
                <span className="meta mt-0.5 block">Reminder · {at}</span>
              </span>
              <span className={cn('h-2 w-2 shrink-0 rounded-full bg-accent transition-opacity duration-200', read ? 'opacity-0' : 'opacity-100')} />
            </button>
          )
        })}
      </div>
    </Stage>
  )
}

// ---------------------------------------------------------------------------------------------------------------------

/** A steady, made-up number from 0 to 1 for each day, so the sample is the same every time it is drawn. */
function noise(i: number): number {
  let x = Math.imul(i + 7, 0x9e3779b1) >>> 0
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b) >>> 0
  return ((x ^ (x >>> 13)) >>> 0) / 4294967296
}

/** Sixteen weeks of sample days, ending today: some days busy, some quiet, weekends lighter. */
export function sampleDays(now = new Date(), weeks = 16): Day[] {
  const first = addDays(startOfWeek(now), -(weeks - 1) * 7)
  const out: Day[] = []
  for (let i = 0; addDays(first, i).getTime() <= now.getTime(); i++) {
    const date = addDays(first, i)
    const weekend = i % 7 >= 5
    const done = Math.floor(noise(i) ** 1.4 * 6 * (weekend ? 0.45 : 1))
    out.push({ date, key: dayKey(date), completed: done, added: done + Math.floor(noise(i + 500) * 3), deleted: noise(i + 900) > 0.85 ? 1 : 0, visits: 0 })
  }
  return out
}

/**
 * Productivity: the lines of the Productivity page, with sample days. For each of fourteen days the tasks added (purple), completed (blue) and
 * deleted (red). Pointing at a day (or tapping it, or the keyboard) draws a line down it and opens its date and numbers above it, as on the page.
 */
export function ProductivityArt() {
  return (
    <Stage label="Sample of tasks added, completed and deleted each day">
      <div className="absolute inset-x-6 bottom-8">
        <LineChart days={sampleDays().slice(-14)} label="Tasks added, completed and deleted each day, for sample days" height={96} />
      </div>
    </Stage>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// The three cards under the headline.

/** Lists that stay put: the day as a notebook page, cut off at the card's foot. */
export function BriefingArt() {
  const rows: Array<[string, string, boolean]> = [['9:00', 'Finish the pricing page copy', true], ['11:30', 'Send the invoice to Marlow Studio', false], ['13:00', 'Dentist', false], ['15:30', 'Call Sandra about Friday', false]]
  return (
    <Stage grow>
      <div className={cn('absolute inset-x-6 top-6 rounded-xl border border-ink/[0.12] bg-card p-5 shadow-float', LIFT)}>
        <div className="flex items-baseline justify-between"><p className="meta">Daily briefing</p><p className="meta">Thursday</p></div>
        <p className="mt-1 text-[18px] font-medium leading-7">Four things need you today</p>
        <ul className="ruled mt-3 text-[14px]">
          {rows.map(([at, what, done]) => (
            <li key={what} className="flex h-11 items-center gap-4">
              <span className={cn('grid h-5 w-5 shrink-0 place-items-center rounded-[6px] border', done ? 'border-accent bg-accent' : 'border-ink/30')}>
                {done && <Check size={13} strokeWidth={2.5} color="#fff" className="tick-draw" />}
              </span>
              <span className="meta w-10 shrink-0">{at}</span>
              <span className={cn('truncate', done && 'text-ink3 line-through')}>{what}</span>
            </li>
          ))}
        </ul>
      </div>
    </Stage>
  )
}

/** An assistant that just does it: what was asked, and the change, made. */
export function DoneArt() {
  return (
    <Stage grow>
      <div className={cn('absolute inset-x-6 top-6 grid gap-3', LIFT)}>
        <p className="ml-auto max-w-[88%] rounded-[18px] rounded-br-md bg-accent px-3.5 py-2 text-[13px] leading-5 text-white">Add two tasks to Home and errands.</p>
        <div className="flex items-start gap-3 rounded-xl border border-ink/[0.12] bg-card p-3.5 shadow-float">
          <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent"><Check size={14} strokeWidth={2.75} color="#fff" /></span>
          <div className="min-w-0">
            <p className="meta">Done</p>
            <p className="mt-1 text-[13px] font-medium leading-5">Add 2 tasks to “Home and errands”</p>
            <p className="mt-1 text-[13px] leading-5 text-ink2">Visit the bank, tomorrow · Call the garage, no date</p>
          </div>
        </div>
      </div>
    </Stage>
  )
}

/** The shield's pixels that make the tick, as [column, row], in the order they light up: from the short stroke up to the tip of the long one. */
const TICK = [[2, 4], [3, 5], [4, 5], [5, 4], [6, 3], [7, 2]] as const
const SHIELD = glyphOf('ShieldCheck')
const OUTLINE = SHIELD.map((row, y) => [...row].map((c, x) => (TICK.some(([tx, ty]) => tx === x && ty === y) ? '.' : c)).join(''))
const SHIELD_AT = [Math.floor((GRID - SHIELD[0]!.length) / 2), Math.floor((GRID - SHIELD.length) / 2)] as const

/** The shield icon, drawn in two parts: its outline, and the tick, whose pixels light up one after another and go out again (.shield-tick in index.css). */
function ShieldTick({ size }: { size: number }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox={`0 0 ${GRID} ${GRID}`} fill="#fff" stroke="none" shapeRendering="crispEdges"
      aria-hidden="true" className="pixel-icon pixel-shield-check">
      <path d={glyphPath(OUTLINE)} />
      {TICK.map(([x, y], i) => <rect key={i} className="shield-tick" x={SHIELD_AT[0] + x} y={SHIELD_AT[1] + y} width="1" height="1" style={{ '--i': i } as CSSProperties} />)}
    </svg>
  )
}

/** Only yours: a shield in an ellipse at the middle of two rings. */
export function OnlyYoursArt() {
  return (
    <Stage grow>
      <div className="absolute inset-0 grid place-items-center">
        <div className="relative grid h-[210px] w-[210px] place-items-center">
          <span className="absolute inset-0 rounded-full border border-ink/[0.09]" />
          <span className="absolute inset-8 rounded-full border border-ink/[0.12]" />
          <span className="absolute inset-[60px] rounded-full bg-accent-soft transition-transform duration-500 ease-calm motion-safe:group-hover/card:scale-125" />
          <span className="relative grid h-14 w-[72px] place-items-center rounded-full bg-accent shadow-glow transition-transform duration-300 ease-calm motion-safe:group-hover/card:scale-110"><ShieldTick size={26} /></span>
        </div>
      </div>
    </Stage>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// The two wide cards about staying in control.

/** Sign in your way: the log-in form, and the three other ways in. */
export function SignInArt() {
  return (
    <Stage grow>
      <div className={cn('absolute inset-x-6 top-6 mx-auto grid max-w-[300px] gap-2.5 rounded-xl border border-ink/[0.12] bg-card p-4 shadow-float', LIFT)}>
        <div className="h-9 rounded-control border border-ink/[0.12] px-3 text-[12px] leading-9 text-ink3">Email</div>
        <div className="h-9 rounded-control border border-ink/[0.12] px-3 text-[12px] leading-9 text-ink3">Password</div>
        <div className="grid h-9 place-items-center rounded-md bg-accent text-[13px] font-medium text-white">Log in</div>
        <div className="grid grid-cols-2 gap-2 pt-1">
          {[GoogleIcon, DiscordIcon].map((Icon, i) => <div key={i} className="grid h-9 place-items-center rounded-md border border-ink/[0.12]"><Icon size={16} /></div>)}
        </div>
      </div>
    </Stage>
  )
}

/** You can take it back: three changes, each made, and the word that puts them back. */
export function UndoArt() {
  const changes = ['Add 2 tasks to “Home and errands”', 'Set a reminder: Call Sandra', 'Delete “Old task”']
  return (
    <Stage grow>
      <div className={cn('absolute inset-x-6 top-6 mx-auto grid max-w-[360px] gap-3', LIFT)}>
        <ul className="ruled rounded-xl border border-ink/[0.12] bg-card px-3.5 shadow-float">
          {changes.map((what) => (
            <li key={what} className="flex h-12 items-center gap-3 text-[13px]">
              <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-accent"><Check size={12} strokeWidth={2.75} color="#fff" /></span>
              <span className="min-w-0 flex-1 truncate">{what}</span>
              <span className="shrink-0 text-[12px] text-ink3">Done</span>
            </li>
          ))}
        </ul>
        <p className="ml-auto rounded-[18px] rounded-br-md bg-accent px-3.5 py-2 text-[13px] leading-5 text-white">undo</p>
      </div>
    </Stage>
  )
}
