import { AlarmClock, Check, Mic } from '../../components/ui/PixelIcons'
import type { ReactNode } from 'react'
import { DOTS, glow } from '../landing/styles'
import { LineChart } from '../productivity/LineChart'
import type { Day } from '../productivity/series'
import { dayKey } from '../tasks/taskLog'
import type { Post } from './posts'

// Pictures for the large card at the top of the blog, and inside each article. They are drawings made of the app's own parts (the notebook
// page, the time blocks, the confirmation chip), so they are hidden from screen readers: the title and the text say what it is about.

const GLOW = glow('100% 0%', '0% 100%')

/** The frame: a soft blue glow in two corners over a faint grid of dots. */
function Stage({ children }: { children: ReactNode }) {
  return (
    <div aria-hidden="true" className="relative h-[240px] overflow-hidden rounded-xl border border-ink/[0.12] bg-page sm:h-[260px]">
      <div className="absolute inset-0" style={GLOW} />
      <div className="absolute inset-0" style={DOTS} />
      {children}
    </div>
  )
}

const CARD_BOX = 'absolute rounded-xl border border-ink/[0.12] bg-card'
const BLOCK = 'whitespace-nowrap rounded-md bg-accent px-2 py-1.5 text-[11px] font-medium leading-4 text-white'

/** A planned day: the list on a notebook page, the same tasks as time blocks, and the note that the plan was added. A phone has room for the blocks and the note only. */
function PlanArt() {
  const tasks: Array<[string, boolean]> = [['Write the report', true], ['Dentist', false], ['Call Sandra', false]]
  const blocks: Array<[string, string, string]> = [['Write the report', '9:00', 'w-[88%]'], ['Dentist', '13:00', 'ml-[12%] w-[84%]'], ['Call Sandra', '15:30', 'ml-[4%] w-[78%]']]
  return (
    <Stage>
      <div className={`${CARD_BOX} left-[6%] top-[12%] hidden w-[56%] -rotate-1 p-4 shadow-small sm:block`}>
        <div className="flex items-baseline justify-between"><p className="meta">Today</p><p className="meta">3 things</p></div>
        <ul className="ruled mt-2 text-[13px]">
          {tasks.map(([what, done]) => (
            <li key={what} className="flex h-9 items-center gap-3">
              <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-[6px] border ${done ? 'border-accent bg-accent' : 'border-ink/30'}`}>{done && <Check size={13} strokeWidth={2.5} color="#fff" className="tick-draw" />}</span>
              <span className={`truncate ${done ? 'text-ink3 line-through' : ''}`}>{what}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className={`${CARD_BOX} bottom-[8%] left-1/2 w-[78%] -translate-x-1/2 rotate-1 p-3 shadow-float sm:left-auto sm:right-[5%] sm:w-[52%] sm:translate-x-0`}>
        <p className="meta mb-2">Schedule</p>
        <div className="grid gap-1.5">
          {blocks.map(([what, at, place], i) => (
            <span key={what} className={`${BLOCK} ${place} ${i === 0 ? 'shadow-glow' : ''}`}>{what}<span className="text-white/70"> · {at}</span></span>
          ))}
        </div>
      </div>

      <div className="absolute left-[8%] top-[10%] flex items-center gap-2 rounded-full border border-ink/[0.14] bg-card py-1.5 pl-2 pr-3.5 text-[12px] shadow-small sm:left-auto sm:right-[6%] sm:top-[9%]">
        <span className="grid h-5 w-5 place-items-center rounded-full bg-accent"><Check size={12} strokeWidth={3} color="#fff" /></span>Plan added
      </div>
    </Stage>
  )
}

/** For an article with no drawing of its own: its icon in a glowing tile, with the section and the reading time beside it. */
function IconArt({ post }: { post: Post }) {
  return (
    <Stage>
      <div className="absolute inset-0 grid place-items-center">
        <span className="grid h-20 w-20 place-items-center rounded-3xl border border-accent/30 bg-card shadow-glow"><post.Icon size={34} strokeWidth={1.5} className="text-accent" /></span>
      </div>
      <p className="absolute left-[7%] top-[11%] rounded-full border border-ink/[0.14] bg-card px-3 py-1.5 text-[12px] shadow-small">{post.category}</p>
      <p className="absolute bottom-[11%] right-[7%] rounded-full border border-ink/[0.14] bg-card px-3 py-1.5 text-[12px] shadow-small">{post.minutes} min read</p>
    </Stage>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// One simple picture for each of the other articles, shown inside the article after its first paragraph (and on its card, if it is the
// newest). The same parts and words as the app's own screens.

const PANEL = 'rounded-xl border border-ink/[0.12] bg-card'
const BUBBLE = 'rounded-[18px] rounded-br-md bg-accent px-3.5 py-2 text-[13px] leading-5 text-white'

/** What Taskflo AI (ORA) answers with: a tick, what it did, and a little detail. */
function Result({ label = 'Done', title, detail, className = '' }: { label?: string; title: string; detail?: string; className?: string }) {
  return (
    <div className={`${PANEL} flex items-start gap-3 p-3 shadow-float ${className}`}>
      <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent"><Check size={14} strokeWidth={2.75} color="#fff" /></span>
      <div className="min-w-0">
        <p className="meta">{label}</p>
        <p className="mt-0.5 text-[13px] font-medium leading-5">{title}</p>
        {detail && <p className="text-[13px] leading-5 text-ink2">{detail}</p>}
      </div>
    </div>
  )
}

/** Say it, don't type it: the microphone, what was said, and the reminder it made. The microphone is left out on a phone. */
function SayArt() {
  return (
    <Stage>
      <div className="absolute left-[8%] top-1/2 hidden h-[60px] w-[60px] -translate-y-1/2 place-items-center rounded-full bg-accent shadow-glow sm:grid">
        <span className="absolute -inset-5 rounded-full border border-accent/30" />
        <span className="absolute -inset-10 rounded-full border border-accent/15" />
        <Mic size={24} strokeWidth={1.75} color="#fff" />
      </div>
      <div className="absolute inset-x-[6%] top-6 grid gap-3 sm:left-[32%]">
        <p className={`${BUBBLE} ml-auto max-w-[92%]`}>Remind me to call Sandra on Friday at 3.</p>
        <Result title="Set a reminder" detail="Call Sandra · Friday, 15:00" />
      </div>
    </Stage>
  )
}

/** Act first, undo after: a change made, the word that takes it back, and the confirmation. */
function UndoArt() {
  return (
    <Stage>
      <div className="absolute inset-x-[6%] top-5 grid gap-3">
        <Result className="w-[88%]" title="Add 2 tasks to “Home and errands”" />
        <p className={`${BUBBLE} ml-auto`}>undo</p>
        <Result className="w-[88%]" label="Undone" title="Add 2 tasks to “Home and errands”" />
      </div>
    </Stage>
  )
}

/** One list or many: three lists, one picked, and its tasks with their dates. */
function ListsArt() {
  const lists: Array<[string, string, boolean]> = [['All lists', '6', false], ['Website launch', '3', false], ['Home and errands', '3', true]]
  const tasks: Array<[string, string]> = [['Call Sandra about Friday dinner', '19/12/2026'], ['Visit the bank', '20/12/2026'], ['Book the car service', 'No date']]
  return (
    <Stage>
      <div className="absolute inset-x-[6%] top-6">
        <div className="flex flex-wrap gap-2 text-[12px]">
          {lists.map(([name, n, on]) => (
            <span key={name} className={`inline-flex h-7 items-center gap-1.5 rounded-full border bg-card px-3 ${on ? 'border-accent text-accent' : 'border-ink/[0.14] text-ink2'}`}>{name}<span className="text-ink3">{n}</span></span>
          ))}
        </div>
        <ul className={`ruled mt-4 ${PANEL} px-4 text-[13px] shadow-small`}>
          {tasks.map(([what, due]) => (
            <li key={what} className="flex h-10 items-center justify-between gap-3"><span className="truncate">{what}</span><span className="shrink-0 text-ink3">{due}</span></li>
          ))}
        </ul>
      </div>
    </Stage>
  )
}

/** A reminder you will not ignore: two notifications, each with the blue dot of one not yet seen. */
function ReminderArt() {
  const items: Array<[string, string]> = [['Call Sandra', '15:30'], ['Dentist', '13:00']]
  return (
    <Stage>
      <div className="absolute inset-x-[8%] top-1/2 grid -translate-y-1/2 gap-3 sm:inset-x-[20%]">
        {items.map(([title, at]) => (
          <div key={title} className={`${PANEL} flex items-center gap-3 p-3 shadow-float`}>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-accent"><AlarmClock size={18} strokeWidth={1.75} color="#fff" /></span>
            <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-medium">{title}</p><p className="meta mt-0.5">Reminder · {at}</p></div>
            <span className="h-2 w-2 shrink-0 rounded-full bg-accent" />
          </div>
        ))}
      </div>
    </Stage>
  )
}

/** Time blocks and appointments: a week of five days, two time blocks (green) and two appointments (purple) placed by the hour. */
function WeekArt() {
  const blocks: Array<[number, number, string, string, string]> = [
    [0, 40, 'Launch', '9:00', '#2fbf71'],
    [1, 92, 'Invoice', '11:30', '#2fbf71'],
    [2, 124, 'Dentist', '13:00', '#6c4cf0'],
    [3, 168, 'Bank', '15:00', '#6c4cf0'],
  ]
  return (
    <Stage>
      <div className="absolute inset-x-[6%] inset-y-0 grid grid-cols-5">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((d, i) => <div key={d} className={`border-l border-ink/[0.09] pt-3 text-center text-[11px] text-ink3 ${i === 4 ? 'border-r' : ''}`}>{d}</div>)}
      </div>
      {blocks.map(([col, top, title, time, colour]) => (
        <div key={title} className="absolute w-[17.6%] px-[3px]" style={{ left: `calc(6% + ${col} * 88% / 5)`, top }}>
          <div className="truncate rounded-lg px-1.5 py-1.5 text-[11px] font-medium leading-4 text-white" style={{ background: colour }}>{title}<br />{time}</div>
        </div>
      ))}
    </Stage>
  )
}

/** A week of made-up days, Monday 21 to Sunday 27 December 2026: what was added, completed and deleted on each. Thursday is the best one. */
const WEEK_END = new Date(2026, 11, 27, 12)
const WEEK: Day[] = ([[4, 3, 0], [6, 5, 1], [5, 4, 0], [9, 8, 1], [7, 6, 0], [3, 2, 1], [5, 4, 0]] as const).map(([added, completed, deleted], i) => {
  const date = new Date(2026, 11, 21 + i, 12)
  return { date, key: dayKey(date), added, completed, deleted, visits: 0 }
})

/** Read your week: the three lines of tasks added, completed and deleted over seven days, the best day picked out with its numbers. */
function ProgressArt() {
  return (
    <Stage>
      <div className="absolute inset-x-[8%] bottom-5">
        <LineChart days={WEEK} label="Tasks added, completed and deleted each day, for a sample week" height={120} now={WEEK_END} tour={{ open: WEEK[3]!.key }} />
      </div>
    </Stage>
  )
}

const DRAWINGS: Record<string, () => JSX.Element> = {
  'plan-your-day-in-five-minutes': PlanArt,
  'say-it-dont-type-it': SayArt,
  'act-first-undo-after': UndoArt,
  'one-list-or-many': ListsArt,
  'a-reminder-you-will-not-ignore': ReminderArt,
  'time-blocks-and-appointments': WeekArt,
  'read-your-week-from-what-you-finished': ProgressArt,
}

/** The picture for an article: its own drawing if it has one. */
export function PostArt({ post }: { post: Post }) {
  const Drawing = DRAWINGS[post.slug]
  return Drawing ? <Drawing /> : <IconArt post={post} />
}
