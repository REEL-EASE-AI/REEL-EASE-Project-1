import { AlarmClock, ArrowUp, Bell, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, EllipsisVertical, History, ListChecks, Mic, MoreHorizontal, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { cn } from '../../../lib/cn'
import { useDemo, type Stage } from './engine'
import { Box, blueButton, Caret, DemoWindow, Labelled, Modal, PageHeading, plainButton, Shell } from './frame'

// Four scenes, one for each place in the app. What is drawn is the app's own: its screens as they are today, its demo lists and tasks, and
// the words Taskflo AI (ORA) really uses ("Done", "Ok, I’ve undone that."). Each scene is a picture that plays itself; it does nothing,
// and nothing in it can be clicked. The day in the pictures is Thursday 24 December 2026, at eight in the morning.

export interface SceneProps {
  /** Whether it plays: false while it is off screen. */
  play: boolean
  /** The person asked for less motion: show the finished picture and do not move. */
  still: boolean
}

const WEB = 'Website launch'
const HOME = 'Home and errands'
const patcher = <S,>(set: (f: (s: S) => S) => void) => (p: Partial<S>) => set((s) => ({ ...s, ...p }))

/** The room round a page's content: the app's page padding, smaller on a phone. */
const pad = (compact: boolean) => (compact ? 'px-4 pt-4' : 'px-6 pt-5')

// ---------------------------------------------------------------------------------------------------------------------
// My Tasks: open a list, add a task with the plus, tick one off.

interface TasksState { filter: 'all' | 'home'; menu: boolean; dialog: boolean; text: string; focus: boolean; added: boolean; flash: boolean; ticked: boolean }
const TASKS_START: TasksState = { filter: 'all', menu: false, dialog: false, text: '', focus: false, added: false, flash: false, ticked: false }
const TASKS_END: TasksState = { ...TASKS_START, filter: 'home', added: true, ticked: true }

interface Row { id: string; text: string; list: string; due: string; late?: boolean; done?: boolean; remind?: string }
const BASE: Row[] = [
  { id: 'invoice', text: 'Send the invoice to Marlow Studio', list: WEB, due: '15hr Late', late: true },
  { id: 'pricing', text: 'Finish the pricing page copy', list: WEB, due: '24/12/2026', remind: 'Today, 14:30' },
  { id: 'sandra', text: 'Call Sandra about Friday dinner', list: HOME, due: '24/12/2026' },
  { id: 'bank', text: 'Visit the bank', list: HOME, due: '25/12/2026' },
  { id: 'review', text: 'Review analytics setup', list: WEB, due: '26/12/2026' },
  { id: 'car', text: 'Book the car service', list: HOME, due: 'No date' },
  { id: 'card', text: 'Buy a birthday card', list: HOME, due: 'No date', done: true },
]
const MILK: Row = { id: 'milk', text: 'Buy milk', list: HOME, due: 'No date' }

export function TasksScene({ play, still }: SceneProps) {
  const canvas = useRef<HTMLDivElement>(null)
  const small = useRef(false) // whether the picture is the phone's: there the list's choices are behind the three dots
  const [s, set] = useState<TasksState>(still ? TASKS_END : TASKS_START)
  const patch = patcher<TasksState>(set)
  const { pointer, pulse } = useDemo(canvas, {
    reset: () => set(TASKS_START),
    run: async (g) => {
      await g.move('pill-home'); await g.click(); patch({ filter: 'home' })
      await g.wait(500)
      if (small.current) {
        await g.move('dots'); await g.click(); patch({ menu: true })
        await g.wait(350)
        await g.move('menu-plus'); await g.click(); patch({ menu: false, dialog: true })
      } else {
        await g.move('plus'); await g.click(); patch({ dialog: true })
      }
      await g.wait(500)
      await g.move('nt-text'); await g.click(); patch({ focus: true })
      await g.type('Buy milk', (text) => patch({ text }))
      await g.wait(450)
      await g.move('nt-add'); await g.click(); patch({ dialog: false, added: true, text: '', focus: false, flash: true })
      await g.wait(1300); patch({ flash: false })
      await g.move('tick-bank'); await g.click(); patch({ ticked: true })
    },
  }, play && !still)

  // Open tasks first, then the ones ticked off (the one just ticked at the top of those), as the table sorts them.
  const bank = BASE.find((r) => r.id === 'bank')!
  const openRows = [...BASE.filter((r) => !r.done && !(r.id === 'bank' && s.ticked)), ...(s.added ? [MILK] : [])]
  const doneRows = [...(s.ticked ? [{ ...bank, done: true }] : []), ...BASE.filter((r) => r.done)]
  const everything = [...openRows, ...doneRows]
  const rows = s.filter === 'home' ? everything.filter((r) => r.list === HOME) : everything
  const open = (list?: string) => openRows.filter((r) => !list || r.list === list).length

  return (
    <DemoWindow canvas={canvas} pointer={still ? null : pointer} pulse={pulse}>
      {(compact) => {
        small.current = compact
        const pill = (on: boolean) => cn('inline-flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-[12px] transition-colors duration-300', on ? 'border-accent bg-accent/12 font-semibold text-accent' : 'border-line text-ink2')
        const choice = (Icon: typeof Plus, tag?: string, danger?: boolean) => (
          <span data-t={tag} className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-full', danger ? 'text-danger' : 'text-ink2')}><Icon size={16} strokeWidth={1.5} /></span>
        )
        const cols = 'grid-cols-[48px_minmax(0,1fr)_150px_150px]'
        return (
          <Shell place="tasks" list={s.filter === 'home' ? HOME : undefined} compact={compact}>
            <div className={pad(compact)}>
              <PageHeading title="My Tasks" sub={s.filter === 'home' ? `${open(HOME)} unfinished in ${HOME}` : `${open()} unfinished across 2 lists`}>
                <span className="grid h-10 w-10 place-items-center rounded-full border border-line bg-card"><History size={18} strokeWidth={1.5} /></span>
              </PageHeading>
              <div className="card relative mt-3.5 overflow-hidden">
                <div className="flex gap-2 border-b border-line p-2.5">
                  <div className="flex h-9 min-w-0 flex-1 items-center rounded-control border border-line bg-card px-3 text-[13px] text-ink3">Add a list</div>
                  <span className={blueButton('h-9')}><Plus size={16} strokeWidth={1.75} />{!compact && 'Add'}</span>
                </div>
                <div className="relative flex items-center gap-2 border-b border-line px-3 py-2">
                  <span className={pill(s.filter === 'all')}>All lists<span className="tnum text-[11px] opacity-75">{open()}</span></span>
                  <span className={pill(false)}>{WEB}<span className="tnum text-[11px] opacity-75">{open(WEB)}</span></span>
                  <span data-t="pill-home" className={pill(s.filter === 'home')}>{HOME}<span className="tnum text-[11px] opacity-75">{open(HOME)}</span></span>
                  {compact ? (
                    <span data-t="dots" className={cn('ml-auto grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink2', s.menu && 'bg-raised text-ink')}><EllipsisVertical size={16} strokeWidth={1.75} /></span>
                  ) : (
                    <span className="ml-1 flex items-center gap-0.5">{choice(Plus, 'plus')}{s.filter === 'home' && <>{choice(Pencil)}{choice(Trash2, undefined, true)}</>}</span>
                  )}
                  {compact && s.menu && (
                    <div className="absolute right-3 top-[42px] z-20 flex animate-rise gap-1 rounded-card border border-line bg-card p-1.5 shadow-float">
                      {[[Plus, 'menu-plus'], [Pencil, undefined], [Trash2, undefined]].map(([Icon, tag], i) => (
                        <span key={i} data-t={tag as string | undefined} className={cn('grid h-10 w-10 place-items-center rounded-control', i === 2 ? 'text-danger' : 'text-ink')}>{(() => { const I = Icon as typeof Plus; return <I size={20} strokeWidth={1.5} /> })()}</span>
                      ))}
                    </div>
                  )}
                </div>
                {!compact && (
                  <div className={cn('grid h-8 items-center border-b border-line bg-page/60 text-[12px] font-medium text-ink3', cols)}><span /><span>Task</span><span>List</span><span>Due</span></div>
                )}
                {rows.map((r) => {
                  const late = r.late && !r.done
                  const reminder = r.remind && !r.done ? <span className="mt-0.5 flex items-center gap-1 text-[12px] text-ink3"><Bell size={12} strokeWidth={1.5} />{r.remind}</span> : null
                  const flash = r.id === 'milk' && s.flash
                  const box = <Box done={r.done} data-t={r.id === 'bank' ? 'tick-bank' : undefined} />
                  const text = <p className={cn('text-[13px] leading-5', r.done && 'text-ink3 line-through')}>{r.text}</p>
                  return compact ? (
                    <div key={r.id} className={cn('flex items-start gap-3 border-t border-line px-4 py-1.5 transition-colors duration-700 first:border-t-0', flash && 'bg-accent/10')}>
                      <span className="pt-0.5">{box}</span>
                      <div className="min-w-0 flex-1">{text}
                        <p className="meta mt-0.5 flex flex-wrap items-center gap-x-3"><span>{r.list}</span><span className={cn(late && 'text-danger')}>{r.due}</span>{reminder}</p>
                      </div>
                    </div>
                  ) : (
                    <div key={r.id} className={cn('grid items-start border-t border-line px-0 py-1.5 transition-colors duration-700 first:border-t-0', cols, flash && 'bg-accent/10')}>
                      <span className="pl-3.5 pt-px">{box}</span>
                      {text}
                      <p className="pr-3 text-[12px] leading-5 text-ink2">{r.list}</p>
                      <div className={cn('text-[12px] leading-5', late ? 'text-danger' : r.due === 'No date' ? 'text-ink3' : 'text-ink2')}>{r.due}{reminder}</div>
                    </div>
                  )
                })}
              </div>
            </div>

            {s.dialog && (
              <Modal compact={compact} title="New task" footer={<><span className={plainButton}>Cancel</span><span data-t="nt-add" className={blueButton('h-10')}>Add task</span></>}>
                <div className="space-y-3">
                  <Labelled label="Task" tag="nt-text" focus={s.focus}>{s.text ? <span className="min-w-0 truncate">{s.text}<Caret /></span> : s.focus ? <Caret /> : <span />}</Labelled>
                  <div className="grid grid-cols-2 gap-3">
                    <Labelled label="List"><span className="min-w-0 truncate">{HOME}</span><ChevronDown size={14} className="shrink-0 text-ink3" /></Labelled>
                    <Labelled label="Due"><span className="text-ink3">Not set</span><CalendarDays size={14} className="shrink-0 text-ink3" /></Labelled>
                  </div>
                  <Labelled label="Remind me"><span className="text-ink3">Not set</span><Bell size={14} className="shrink-0 text-ink3" /></Labelled>
                </div>
              </Modal>
            )}
          </Shell>
        )
      }}
    </DemoWindow>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// My Schedule: add an event.

interface ScheduleState { open: boolean; title: string; focus: boolean; added: boolean; flash: boolean }
const SCHEDULE_START: ScheduleState = { open: false, title: '', focus: false, added: false, flash: false }
const SCHEDULE_END: ScheduleState = { ...SCHEDULE_START, added: true }

interface Item { t: string; m: string; fresh?: boolean; tag?: string }

/** A day with something on it, as the schedule draws it: a very light blue heading (a little stronger for today) and one row for each event. */
function DayCard({ day, date, today, items }: { day: string; date: string; today?: boolean; items: Item[] }) {
  return (
    <section className="card self-start overflow-hidden">
      <h4 className={cn('flex items-center justify-between border-b border-line px-4 py-2.5 text-[14px] text-[#1e3a8a]', today ? 'bg-[#d6e4ff]' : 'bg-[#eaf1ff]')}>
        <span className="font-medium">{day}</span><span className="meta text-[#3d5a99]">{date}{today && ' · today'}</span>
      </h4>
      <ul className="ruled">
        {items.map((i, n) => (
          <li key={`${i.t}${n}`} data-t={i.tag} className={cn('flex min-h-14 items-center gap-2 px-4 py-2.5 transition-colors duration-700', i.fresh && 'bg-accent/10')}>
            <div className="min-w-0 flex-1"><p className="break-words text-[14px] font-medium">{i.t}</p><p className="meta tnum">{i.m}</p></div>
            <span className="grid h-8 w-8 shrink-0 place-items-center text-ink3"><Trash2 size={14} strokeWidth={1.5} /></span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function ScheduleScene({ play, still }: SceneProps) {
  const canvas = useRef<HTMLDivElement>(null)
  const [s, set] = useState<ScheduleState>(still ? SCHEDULE_END : SCHEDULE_START)
  const patch = patcher<ScheduleState>(set)
  const { pointer, pulse } = useDemo(canvas, {
    reset: () => set(SCHEDULE_START),
    run: async (g) => {
      await g.move('add-event'); await g.click(); patch({ open: true })
      await g.wait(600)
      await g.move('ev-title'); await g.click(); patch({ focus: true })
      await g.type('Lunch with Sandra', (title) => patch({ title }))
      await g.wait(500)
      await g.move('ev-save'); await g.click(); patch({ open: false, focus: false, added: true, flash: true })
      await g.wait(400)
      await g.move('new-event', [40, 24]) // and the pointer goes to see it, away from the bin
      await g.wait(1100); patch({ flash: false })
    },
  }, play && !still)

  const thursday: Item[] = [
    ...(s.added ? [{ t: 'Lunch with Sandra', m: '12:30–13:30 · Appointment', fresh: s.flash, tag: 'new-event' }] : []),
    { t: 'Dentist', m: '13:00–14:00 · Appointment' },
  ]
  const select = (text: string) => <span className="flex h-9 items-center gap-3 rounded-control border border-line bg-card px-2 text-[13px] font-semibold">{text}<ChevronDown size={12} className="text-ink3" /></span>

  return (
    <DemoWindow canvas={canvas} pointer={still ? null : pointer} pulse={pulse}>
      {(compact) => (
        <Shell place="schedule" compact={compact}>
          <div className={pad(compact)}>
            <PageHeading title="My Schedule">
              <span data-t="add-event" className={blueButton()}><Plus size={14} strokeWidth={1.5} />Add event</span>
            </PageHeading>
            <div className="mt-4 flex items-center gap-2">{select('December')}{select('2026')}</div>
            <div className="mt-4 grid grid-cols-2 items-start gap-4">
              <DayCard day="Thursday" date="24 Dec" today items={thursday} />
              <DayCard day="Friday" date="25 Dec" items={[{ t: 'Call with Marlow Studio', m: '14:00–14:30 · Appointment' }]} />
            </div>
          </div>

          {s.open && (
            <Modal compact={compact} title="Add event" footer={<><span className={plainButton}>Cancel</span><span data-t="ev-save" className={blueButton('h-10')}>Add event</span></>}>
              <div className="space-y-3">
                <Labelled label="Title" tag="ev-title" focus={s.focus}>{s.title ? <span className="min-w-0 truncate">{s.title}<Caret /></span> : s.focus ? <Caret /> : <span className="text-ink3">Dentist</span>}</Labelled>
                <Labelled label="Type"><span>Appointment</span><ChevronDown size={14} className="text-ink3" /></Labelled>
                <div className="grid grid-cols-2 gap-3">
                  <Labelled label="Starts"><span className="truncate">Thu 24 Dec, 12:30</span></Labelled>
                  <Labelled label="Ends"><span className="truncate">Thu 24 Dec, 13:30</span></Labelled>
                </div>
                <Labelled label="Venue"><span className="text-ink3">Where is it? (optional)</span></Labelled>
              </div>
            </Modal>
          )}
        </Shell>
      )}
    </DemoWindow>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// Taskflo AI (ORA): ask for a plan, see it appear, take it back.

/** 0 nothing yet · 1 asked, thinking · 2 plan made · 3 asked to undo, thinking · 4 undone. */
interface OraState { text: string; focus: boolean; stage: 0 | 1 | 2 | 3 | 4 }
const ORA_START: OraState = { text: '', focus: false, stage: 0 }
const ORA_STILL: OraState = { ...ORA_START, stage: 2 } // the picture for someone who wants no motion: the plan, made

const ASK = 'Plan my day around the dentist at 1.'
const SUGGESTIONS: Array<[string, typeof CalendarDays]> = [
  ['What do I have today?', CalendarDays], ['Which tasks are overdue?', AlarmClock], ['What should I work on first?', ListChecks], ['Help me plan my week', CalendarDays],
]

/** A list on the dashboard: a colour, the name, how far along it is, how many things are left and the next day something is due. */
function ListCard({ color, name, when }: { color: string; name: string; when: string }) {
  return (
    <div className="relative h-[116px] overflow-hidden rounded-card p-4 text-white" style={{ background: color }}>
      <svg aria-hidden="true" viewBox="0 0 232 116" className="absolute inset-0 h-full w-full" preserveAspectRatio="none">
        <path d="M0 42 C70 14 120 82 232 36 L232 0 L0 0 Z" fill="#fff" fillOpacity="0.07" />
        <path d="M0 82 C80 54 140 116 232 76 L232 116 L0 116 Z" fill="#fff" fillOpacity="0.05" />
      </svg>
      <p className="relative pr-8 text-[16px] font-semibold leading-6">{name}</p>
      <MoreHorizontal size={18} strokeWidth={1.5} className="absolute right-4 top-4 text-white/90" />
      <div className="relative mt-2.5 flex justify-between text-[11px] opacity-90"><span>Progress</span><span className="tnum">40%</span></div>
      <div className="relative mt-1 grid grid-cols-5 gap-1">{[0, 1, 2, 3, 4].map((i) => <span key={i} className={cn('h-1 rounded-full', i < 2 ? 'bg-white' : 'bg-white/35')} />)}</div>
      <div className="relative mt-3 flex justify-between text-[11px] opacity-90"><span className="tnum">3 Activities</span><span className="flex items-center gap-1.5"><CalendarDays size={13} strokeWidth={1.5} />{when}</span></div>
    </div>
  )
}

const BAR_H = 34
const BAR_GAP = 6
const BAR_TOP = 26 // room above the bars for the label on the line that is now

/** One event on the week: a bar inside the column of its day, in a row of its own. Appointments are purple and time blocks green, as the app colours them. */
function Bar({ day, row, colour, title, time, fresh }: { day: number; row: number; colour: string; title: string; time: string; fresh?: boolean }) {
  return (
    <div className={cn('absolute flex flex-col justify-center rounded-control px-2.5 text-white shadow-small transition-[top] duration-500 ease-calm', fresh && 'animate-rise')}
      style={{ left: `calc(${day * 20}% + 6px)`, width: 'calc(20% - 12px)', top: BAR_TOP + BAR_GAP + row * (BAR_H + BAR_GAP), height: BAR_H, background: colour }}>
      <span className="truncate text-[12px] font-semibold leading-4">{title}</span>
      <span className="tnum text-[10px] leading-3 opacity-80">{time}</span>
    </div>
  )
}

const WEEK: Array<[string, string]> = [['22', 'Tue'], ['23', 'Wed'], ['24', 'Thu'], ['25', 'Fri'], ['26', 'Sat']]

/** The calendar under the lists: the arrows, the month and the year, Add event at the right, and the week with a bar for each event. */
function Calendar({ planned }: { planned: boolean }) {
  const ctl = 'grid h-8 w-8 shrink-0 place-items-center rounded-control border border-line text-ink2'
  const sel = 'flex h-8 items-center gap-3 rounded-control border border-line bg-card px-2 text-[12px] font-semibold'
  const rows = planned ? 3 : 1
  return (
    <section className="border-t border-line bg-card">
      <div className="flex items-center gap-2 px-5 py-2.5">
        <span className={ctl}><ChevronLeft size={15} strokeWidth={1.5} /></span>
        <span className={sel}>December<ChevronDown size={11} className="text-ink3" /></span>
        <span className={sel}>2026<ChevronDown size={11} className="text-ink3" /></span>
        <span className={ctl}><ChevronRight size={15} strokeWidth={1.5} /></span>
        <span className={cn(blueButton('h-8'), 'ml-auto')}><Plus size={14} strokeWidth={1.75} />Add event</span>
      </div>
      <div className="flex border-y border-line bg-page/60">
        {WEEK.map(([n, name], i) => (
          <div key={n} className="flex-1 py-2 text-center">
            {i === 0 && <p className="text-[10px] font-semibold leading-3 text-ink3">Dec</p>}
            <p className={cn('tnum text-[15px] font-semibold leading-5', n === '24' ? 'text-accent' : 'text-ink')}>{n}</p>
            <p className={cn('text-[11px] leading-4', n === '24' ? 'font-semibold text-accent' : 'text-ink3')}>{name}</p>
          </div>
        ))}
      </div>
      <div className="relative" style={{ height: BAR_TOP + BAR_GAP + 3 * (BAR_H + BAR_GAP) }}>
        {WEEK.map(([n], i) => <span key={n} className="absolute inset-y-0 border-l border-line" style={{ left: `${i * 20}%` }} />)}
        {planned && <Bar day={2} row={0} colour="#2fbf71" title="Finish the pricing page copy" time="9:00" fresh />}
        {planned && <Bar day={2} row={1} colour="#2fbf71" title="Send the invoice to Marlow Studio" time="11:30" fresh />}
        <Bar day={2} row={rows - 1} colour="#6c4cf0" title="Dentist" time="13:00" />
        <Bar day={3} row={0} colour="#6c4cf0" title="Call with Marlow Studio" time="14:00" />
        <span aria-hidden="true" className="absolute inset-y-0 w-px bg-accent" style={{ left: 'calc(40% + 20% / 3)' }}>
          <span className="tnum absolute -left-[22px] top-1 rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-white">08:00</span>
        </span>
      </div>
    </section>
  )
}

/** The day panel at the right of the dashboard: the tasks for today, with the ones that are late. */
function DayPanel() {
  const card = (name: string, list: string, due: string, late?: boolean) => (
    <div className="rounded-card border border-line bg-card px-3.5 pt-3 shadow-small">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="text-[13px] font-semibold leading-5">{name}</p><p className="meta truncate">{list}</p></div>
        <span className="mt-0.5 h-5 w-5 shrink-0 rounded-full border-2 border-ink/20" />
      </div>
      <p className={cn('mt-2.5 border-t border-line py-2 text-[11px]', late ? 'text-danger' : 'text-ink3')}>{due}</p>
    </div>
  )
  return (
    <div className="flex w-[252px] shrink-0 flex-col border-l border-line bg-card">
      <div className="flex border-b border-line px-3 text-[12px]">
        <span className="-mb-px flex-1 border-b-2 border-ink py-3 text-center font-semibold">Your Tasks</span>
        <span className="flex-1 py-3 text-center text-ink3">Last Activity</span>
      </div>
      <div className="p-4">
        <div className="flex justify-end"><span className="inline-flex h-8 items-center gap-1.5 rounded-control bg-accent/12 px-3 text-[12px] font-semibold text-accent"><Plus size={13} strokeWidth={1.75} />New Task</span></div>
        <div className="mt-3 flex gap-1 text-[12px]">
          {[['All', 3, true], ['List', 2, false], ['Closed', 0, false]].map(([label, n, on]) => (
            <span key={label as string} className={cn('inline-flex h-7 items-center gap-1.5 rounded-full px-2.5', on ? 'bg-accent font-semibold text-white' : 'text-ink3')}>{label}<span className={cn('tnum rounded-full px-1.5 text-[10px] leading-4', on ? 'bg-transparent' : 'bg-raised')}>{n}</span></span>
          ))}
        </div>
        <div className="mt-3 space-y-2.5">
          {card('Send the invoice to Marlow Studio', WEB, 'Overdue · Yesterday, 17:00', true)}
          {card('Finish the pricing page copy', WEB, 'Today, 15:00')}
          {card('Call Sandra about Friday dinner', HOME, 'Today, 18:00')}
        </div>
      </div>
    </div>
  )
}

function Chat({ s, compact }: { s: OraState; compact: boolean }) {
  const thinking = s.stage === 1 || s.stage === 3
  const undone = s.stage >= 4
  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent text-[9px] font-bold text-white">ORA</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium">{s.stage ? ASK : 'New conversation'}</p>
          {thinking && <p className="text-[11px] leading-3 text-ink3">Thinking</p>}
        </div>
        <Plus size={15} className="text-ink2" /><History size={15} className="text-ink2" /><span className="text-ink2"><X className="x-turn" size={15} /></span>
      </div>

      {s.stage === 0 ? (
        <div className="flex flex-1 flex-col justify-center gap-3 px-6">
          <p className={cn('mb-3 text-center font-medium', compact ? 'text-[22px]' : 'text-[19px]')}>Ready when you are</p>
          {SUGGESTIONS.map(([text, Icon]) => <p key={text} className="flex items-center gap-3 text-[13px] text-ink2"><Icon size={14} strokeWidth={1.5} className="text-ink3" />{text}</p>)}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col justify-end gap-3 overflow-hidden px-4 pb-3">
          <p className="ml-auto max-w-[88%] rounded-[18px] bg-raised px-3.5 py-2 text-[13px]">{ASK}</p>
          {s.stage >= 2 && (
            <div className="animate-rise rounded-card border border-line bg-card p-3.5 shadow-small">
              <p className="meta">{undone ? 'Undone' : 'Done'}</p>
              <p className="mt-1 text-[13px] font-medium">Add a plan to your schedule</p>
              <ul className="ruled mt-2 text-[12px]">
                <li className="flex justify-between gap-3 py-1.5"><span className="truncate">Finish the pricing page copy</span><span className="meta shrink-0">9:00 to 10:30</span></li>
                <li className="flex justify-between gap-3 py-1.5"><span className="truncate">Send the invoice to Marlow Studio</span><span className="meta shrink-0">11:30 to 12:30</span></li>
              </ul>
            </div>
          )}
          {s.stage >= 3 && <p className="ml-auto max-w-[88%] rounded-[18px] bg-raised px-3.5 py-2 text-[13px]">undo</p>}
          {undone && <p className="animate-rise text-[13px] leading-5 text-ink2">Ok, I’ve undone that. Anything else?</p>}
          {thinking && <p className="flex gap-1 py-1" aria-hidden="true">{[0, 1, 2].map((i) => <span key={i} className="h-1.5 w-1.5 animate-pulse rounded-full bg-ink3" style={{ animationDelay: `${i * 160}ms` }} />)}</p>}
        </div>
      )}

      <div data-t="chat-input" className={cn('mx-3 mb-3 flex h-11 shrink-0 items-center gap-2 rounded-full border bg-card pl-4 pr-1.5 text-[13px] transition-shadow', s.focus ? 'border-accent ring-2 ring-accent/20' : 'border-ink/20')}>
        <span className="min-w-0 flex-1 truncate">{s.text ? <>{s.text}<Caret /></> : <span className="text-ink3">Ask ORA</span>}</span>
        <Mic size={15} className="shrink-0 text-ink3" />
        <span data-t="send" className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-full text-white transition-colors', s.text ? 'bg-accent' : 'bg-accent/40')}><ArrowUp size={15} /></span>
      </div>
    </div>
  )
}

export function OraScene({ play, still }: SceneProps) {
  const canvas = useRef<HTMLDivElement>(null)
  const [s, set] = useState<OraState>(still ? ORA_STILL : ORA_START)
  const patch = patcher<OraState>(set)
  const { pointer, pulse } = useDemo(canvas, {
    reset: () => set(ORA_START),
    run: async (g) => {
      await g.move('chat-input'); await g.click(); patch({ focus: true })
      await g.type(ASK, (text) => patch({ text }), 55)
      await g.wait(300)
      await g.move('send'); await g.click(); patch({ text: '', focus: false, stage: 1 })
      await g.wait(1100); patch({ stage: 2 })
      await g.wait(2800)
      await g.move('chat-input'); await g.click(); patch({ focus: true })
      await g.type('undo', (text) => patch({ text }), 110)
      await g.wait(250)
      await g.move('send'); await g.click(); patch({ text: '', focus: false, stage: 3 })
      await g.wait(800); patch({ stage: 4 })
    },
  }, play && !still)

  const planned = s.stage === 2 || s.stage === 3
  return (
    <DemoWindow canvas={canvas} pointer={still ? null : pointer} pulse={pulse}>
      {(compact) => compact ? (
        // On a phone the chat takes the whole screen.
        <Chat s={s} compact />
      ) : (
        <Shell place="dashboard" compact={false} ora>
          <div className="flex h-full">
            <div className="min-w-0 flex-1 overflow-hidden">
              <div className="px-5 pt-4">
                <div className="flex items-end justify-between">
                  <h3 className="text-[20px] font-semibold leading-7">Lists</h3>
                  <span className="inline-flex h-9 items-center gap-1.5 rounded-control bg-accent/12 px-3.5 text-[13px] font-semibold text-accent"><Plus size={14} strokeWidth={1.75} />Add</span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 pb-4"><ListCard color="#5b4df0" name={WEB} when="Yesterday" /><ListCard color="#b14bf4" name={HOME} when="Today" /></div>
              </div>
              <Calendar planned={planned} />
            </div>
            <DayPanel />
          </div>
          <div className="absolute bottom-[66px] right-3 top-3 z-30 w-[252px] overflow-hidden rounded-panel border border-line shadow-float"><Chat s={s} compact={false} /></div>
        </Shell>
      )}
    </DemoWindow>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// Productivity: the numbers and the week's chart.

interface ProdState { grow: boolean; n: { c: number; r: number; o: number; v: number }; tip: number | null }
const PROD_START: ProdState = { grow: false, n: { c: 0, r: 0, o: 0, v: 0 }, tip: null }
const PROD_END: ProdState = { grow: true, n: { c: 4, r: 40, o: 6, v: 1 }, tip: null }

/** The last seven days, ending today (Thursday): the letter under the line, the day for the card, and how many tasks were added, completed and deleted. */
const DAYS: Array<{ id: string; letter: string; long: string; added: number; completed: number; deleted: number }> = [
  { id: 'fri', letter: 'F', long: 'Friday 18 Dec', added: 1, completed: 0, deleted: 0 },
  { id: 'sat', letter: 'S', long: 'Saturday 19 Dec', added: 3, completed: 1, deleted: 0 },
  { id: 'sun', letter: 'S', long: 'Sunday 20 Dec', added: 2, completed: 0, deleted: 0 },
  { id: 'mon', letter: 'M', long: 'Monday 21 Dec', added: 1, completed: 1, deleted: 0 },
  { id: 'tue', letter: 'T', long: 'Tuesday 22 Dec', added: 2, completed: 1, deleted: 0 },
  { id: 'wed', letter: 'W', long: 'Wednesday 23 Dec', added: 1, completed: 1, deleted: 0 },
  { id: 'thu', letter: 'T', long: 'Thursday 24 Dec', added: 0, completed: 0, deleted: 0 },
]
const SERIES = [
  { key: 'added', name: 'Added', colour: '#8fb2f5' },
  { key: 'completed', name: 'Completed', colour: '#5b57f5' },
  { key: 'deleted', name: 'Deleted', colour: '#ee8a8f' },
] as const
const TOP = 4

export function ProductivityScene({ play, still }: SceneProps) {
  const canvas = useRef<HTMLDivElement>(null)
  const ids = useId().replace(/[^a-zA-Z0-9]/g, '')
  const [s, set] = useState<ProdState>(still ? PROD_END : PROD_START)
  const patch = patcher<ProdState>(set)
  const count = (g: Stage, key: keyof ProdState['n'], to: number) => g.tween(0, to, 800, (v) => set((p) => ({ ...p, n: { ...p.n, [key]: v } })))
  const { pointer, pulse } = useDemo(canvas, {
    reset: () => set(PROD_START),
    run: async (g) => {
      await g.wait(300)
      patch({ grow: true })
      await Promise.all([count(g, 'c', 4), count(g, 'r', 40), count(g, 'o', 6), count(g, 'v', 1)])
      await g.wait(500)
      await g.move('pt-tue'); patch({ tip: 4 })
      await g.wait(1900)
      await g.move('pt-wed'); patch({ tip: 5 })
      await g.wait(1900); patch({ tip: null })
    },
  }, play && !still)

  const stats: Array<[string, string, string]> = [
    ['Completed', String(s.n.c), 'of 10 tasks'], ['Completion rate', `${s.n.r}%`, 'of all tasks'], ['Open', String(s.n.o), 'still to do'], ['Overdue', String(s.n.v), 'past their due time'],
  ]
  const x = (i: number) => ((i + 0.5) / DAYS.length) * 100
  const y = (v: number) => 100 - (v / TOP) * 100
  const line = (k: (typeof SERIES)[number]['key']) => DAYS.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(d[k])}`).join(' ')
  const area = (k: (typeof SERIES)[number]['key']) => `${line(k)} L${x(DAYS.length - 1)},100 L${x(0)},100 Z`
  const tip = s.tip === null ? null : DAYS[s.tip]!
  return (
    <DemoWindow canvas={canvas} pointer={still ? null : pointer} pulse={pulse}>
      {(compact) => (
        <Shell place="productivity" compact={compact}>
          <div className={pad(compact)}>
            <PageHeading title="Productivity" sub="Based on the tasks you have actually completed" />
            <div className={cn('mt-3.5 grid gap-3', compact ? 'grid-cols-2' : 'grid-cols-4')}>
              {stats.map(([label, value, note]) => (
                <div key={label} className="card px-4 py-3">
                  <p className="text-[12px] text-ink2">{label}</p><p className="tnum text-[26px] font-medium leading-8">{value}</p><p className="text-[11px] text-ink3">{note}</p>
                </div>
              ))}
            </div>
            <div className="card mt-3 px-4 pb-3 pt-3.5">
              <div className="flex items-center justify-between">
                <p className="text-[15px] font-semibold">Task in the last</p>
                <span className="inline-flex rounded-full bg-raised p-0.5 text-[11px]">
                  <span className="rounded-full bg-card px-3 py-1 font-medium shadow-small">1W</span><span className="px-3 py-1 text-ink3">2W</span><span className="px-3 py-1 text-ink3">1M</span>
                </span>
              </div>
              <div className="mt-2 flex gap-4 text-[11px] text-ink2">
                {SERIES.map((l) => <span key={l.key} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: l.colour }} />{l.name}</span>)}
              </div>
              <div className={cn('relative ml-7 mt-3', compact ? 'h-[110px]' : 'h-[128px]')}>
                {[4, 3, 2, 1, 0].map((n) => <span key={n} className="absolute -left-6 w-4 -translate-y-1/2 text-right text-[10px] text-ink3" style={{ top: `${y(n)}%` }}>{n}</span>)}
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 h-full w-full overflow-visible"
                  style={{ clipPath: s.grow ? 'inset(-8px 0 -8px 0)' : 'inset(-8px 100% -8px 0)', transition: 'clip-path 1100ms cubic-bezier(0.22, 1, 0.36, 1)' }}>
                  <defs>
                    {SERIES.map((l) => (
                      <linearGradient key={l.key} id={`${ids}${l.key}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={l.colour} stopOpacity="0.3" /><stop offset="1" stopColor={l.colour} stopOpacity="0" /></linearGradient>
                    ))}
                  </defs>
                  {SERIES.map((l) => <path key={`a${l.key}`} d={area(l.key)} fill={`url(#${ids}${l.key})`} />)}
                  {SERIES.map((l) => <path key={l.key} d={line(l.key)} fill="none" stroke={l.colour} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
                </svg>
                {DAYS.map((d, i) => <span key={d.id} data-t={`pt-${d.id}`} className="absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2" style={{ left: `${x(i)}%`, top: `${y(d.completed)}%` }} />)}
                {tip && s.tip !== null && (
                  <>
                    <span className="absolute w-px bg-ink/25" style={{ left: `${x(s.tip)}%`, top: `${y(Math.max(tip.added, tip.completed, tip.deleted))}%`, bottom: 0 }} />
                    {SERIES.map((l) => <span key={l.key} className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white" style={{ left: `${x(s.tip!)}%`, top: `${y(tip[l.key])}%`, background: l.colour }} />)}
                    <span className="absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-card bg-raised px-3 py-2 text-[11px] shadow-small" style={{ left: `${x(s.tip)}%`, bottom: `calc(${100 - y(Math.max(tip.added, tip.completed, tip.deleted))}% + 12px)` }}>
                      <span className="block text-ink2">{tip.long}</span>
                      {SERIES.map((l) => <span key={l.key} className="mt-0.5 flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: l.colour }} /><span className="tnum text-[14px] font-medium">{tip[l.key]}</span>{l.name.toLowerCase()}</span>)}
                    </span>
                  </>
                )}
              </div>
              <div className="ml-7 mt-1.5 flex text-[11px] text-ink3">{DAYS.map((d, i) => <span key={d.id} className={cn('flex-1 text-center', i === DAYS.length - 1 && 'font-semibold text-ink')}>{d.letter}</span>)}</div>
            </div>
          </div>
        </Shell>
      )}
    </DemoWindow>
  )
}
