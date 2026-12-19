import { ArrowUp, CalendarDays, AlarmClock, ChevronDown, ChevronLeft, ChevronRight, History, ListChecks, Mic, Plus, Trash2, X } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { cn } from '../../../lib/cn'
import { useDemo, type Stage } from './engine'
import { AppBar, BLUE_BUTTON, Box, Caret, DemoWindow, SideRail } from './frame'

// Four scenes, one for each place in the app. What is drawn is the app's own: its labels, its demo lists and tasks, and the words
// Taskflo AI (ORA) really uses ("Done", "Say undo within 30 seconds to take it back", "Ok, I’ve undone that."). Each scene is a
// picture that plays itself; it does nothing, and nothing in it can be clicked.

export interface SceneProps {
  /** Whether it plays: false while it is off screen. */
  play: boolean
  /** The person asked for less motion: show the finished picture and do not move. */
  still: boolean
}

const WEB = 'Website launch'
const HOME = 'Home and errands'
const patcher = <S,>(set: (f: (s: S) => S) => void) => (p: Partial<S>) => set((s) => ({ ...s, ...p }))

/** The page area to the right of the side rail, with the heading the way the app draws it. */
function Page({ page, compact, rail, children }: { page: string; compact: boolean; rail: string; children: ReactNode }) {
  return (
    <div className="flex h-full flex-col">
      <AppBar page={page} compact={compact} />
      <div className="flex min-h-0 flex-1">
        {!compact && <SideRail active={rail} />}
        <div className="min-w-0 flex-1 overflow-hidden px-6 pt-5">{children}</div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// My Tasks: pick a list, add a task, tick one off.

interface TasksState { filter: 'all' | 'home'; text: string; focus: boolean; added: boolean; flash: boolean; ticked: boolean }
const TASKS_START: TasksState = { filter: 'all', text: '', focus: false, added: false, flash: false, ticked: false }
const TASKS_END: TasksState = { ...TASKS_START, filter: 'home', added: true, ticked: true }

interface Row { id: string; text: string; list: string; due: string; late?: boolean; done?: boolean }
const BASE: Row[] = [
  { id: 'invoice', text: 'Send the invoice to Marlow Studio', list: WEB, due: '1D Late', late: true },
  { id: 'pricing', text: 'Finish the pricing page copy', list: WEB, due: '19/12/2026' },
  { id: 'sandra', text: 'Call Sandra about Friday dinner', list: HOME, due: '19/12/2026' },
  { id: 'bank', text: 'Visit the bank', list: HOME, due: '20/12/2026' },
  { id: 'review', text: 'Review analytics setup', list: WEB, due: '21/12/2026' },
  { id: 'car', text: 'Book the car service', list: HOME, due: 'No date' },
  { id: 'card', text: 'Buy a birthday card', list: HOME, due: 'No date', done: true },
]

export function TasksScene({ play, still }: SceneProps) {
  const canvas = useRef<HTMLDivElement>(null)
  const [s, set] = useState<TasksState>(still ? TASKS_END : TASKS_START)
  const patch = patcher<TasksState>(set)
  const { pointer, pulse } = useDemo(canvas, {
    reset: () => set(TASKS_START),
    run: async (g) => {
      await g.move('pill-home'); await g.click(); patch({ filter: 'home' })
      await g.wait(500)
      await g.move('input'); await g.click(); patch({ focus: true })
      await g.type('Buy milk', (text) => patch({ text }))
      await g.wait(350)
      await g.move('add'); await g.click(); patch({ added: true, text: '', focus: false, flash: true })
      await g.wait(1300); patch({ flash: false })
      await g.move('tick-bank'); await g.click(); patch({ ticked: true })
    },
  }, play && !still)

  const everything = [...(s.added ? [{ id: 'milk', text: 'Buy milk', list: HOME, due: 'No date' } as Row] : []), ...BASE]
    .map((r) => (r.id === 'bank' && s.ticked ? { ...r, done: true } : r))
  const shown = s.filter === 'home' ? everything.filter((r) => r.list === HOME) : everything
  const rows = [...shown.filter((r) => !r.done), ...shown.filter((r) => r.done)]
  const open = (list?: string) => everything.filter((r) => !r.done && (!list || r.list === list)).length

  return (
    <DemoWindow canvas={canvas} pointer={still ? null : pointer} pulse={pulse}>
      {(compact) => {
        const cols = compact ? 'grid-cols-[34px_minmax(0,1fr)_84px]' : 'grid-cols-[34px_minmax(0,1fr)_150px_90px]'
        const pill = (on: boolean) => cn('inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[12px] transition-colors duration-300', on ? 'border-accent text-accent' : 'border-line text-ink2')
        return (
          <Page page="My Tasks" compact={compact} rail="tasks">
            <h3 className="text-[20px] font-medium leading-6">My Tasks</h3>
            <p className="mt-0.5 text-[13px] text-ink2">{open()} unfinished across 2 lists</p>
            <div className="mt-4 overflow-hidden rounded-2xl border border-line bg-card">
              <div className="flex gap-2 p-3">
                <div data-t="input" className={cn('flex h-10 min-w-0 flex-1 items-center rounded-control border px-3 text-[13px] transition-shadow', s.focus ? 'border-accent ring-2 ring-accent/20' : 'border-line')}>
                  {s.text ? <span>{s.text}<Caret /></span> : <span className="text-ink3">Add a task</span>}
                </div>
                <div data-t="add" className={cn(BLUE_BUTTON, 'h-10 px-5')}><Plus size={14} strokeWidth={2} />Add</div>
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-line px-3 py-2.5">
                <span className={pill(s.filter === 'all')}>All lists <span className="text-ink3">{open()}</span></span>
                <span className={pill(false)}>{WEB} <span className="text-ink3">{open(WEB)}</span></span>
                <span data-t="pill-home" className={pill(s.filter === 'home')}>{HOME} <span className="text-ink3">{open(HOME)}</span></span>
                {!compact && <span className="inline-flex h-7 items-center gap-1 px-2 text-[12px] font-medium text-accent"><Plus size={12} />New list</span>}
              </div>
              <div className={cn('grid h-8 items-center border-t border-line bg-raised/60 px-3 text-[11px] text-ink3', cols)}>
                <span /><span>Task</span>{!compact && <span>List</span>}<span>Due</span>
              </div>
              {rows.map((r) => (
                <div key={r.id} className={cn('grid h-[38px] items-center border-t border-line px-3 text-[13px] transition-colors duration-700', cols, r.id === 'milk' && s.flash && 'bg-accent-soft')}>
                  <Box done={r.done} data-t={r.id === 'bank' ? 'tick-bank' : undefined} />
                  <span className={cn('truncate pr-3', r.done && 'text-ink3 line-through')}>{r.text}</span>
                  {!compact && <span className="truncate pr-3 text-ink2">{r.list}</span>}
                  <span className={cn('truncate', r.late ? 'text-danger' : r.due === 'No date' || r.done ? 'text-ink3' : 'text-ink2')}>{r.due}</span>
                </div>
              ))}
            </div>
          </Page>
        )
      }}
    </DemoWindow>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// My Schedule: add an event.

interface ScheduleState { open: boolean; title: string; added: boolean; flash: boolean }
const SCHEDULE_START: ScheduleState = { open: false, title: '', added: false, flash: false }
const SCHEDULE_END: ScheduleState = { ...SCHEDULE_START, added: true }

interface Item { t: string; m: string; fresh?: boolean; tag?: string }

function DayCard({ day, date, today, items }: { day: string; date: string; today?: boolean; items: Item[] }) {
  return (
    <div className="self-start overflow-hidden rounded-2xl border border-line bg-card">
      <div className={cn('flex h-10 items-center justify-between px-4 text-[13px]', today && 'bg-accent-soft')}>
        <span className="font-medium">{day}</span><span className="text-[11px] font-semibold text-ink3">{date}{today && ' · today'}</span>
      </div>
      {items.map((i, n) => (
        <div key={`${i.t}${n}`} data-t={i.tag} className={cn('flex items-center justify-between gap-2 border-t border-line px-4 py-2.5 transition-colors duration-700', i.fresh && 'bg-accent-soft')}>
          <div className="min-w-0"><p className="truncate text-[13px]">{i.t}</p><p className="mt-0.5 text-[11px] text-ink3">{i.m}</p></div>
          <Trash2 size={14} strokeWidth={1.5} className="shrink-0 text-ink3" />
        </div>
      ))}
    </div>
  )
}

function Field({ label, children, tag }: { label: string; children: ReactNode; tag?: string }) {
  return (
    <div>
      <p className="text-[12px] text-ink2">{label}</p>
      <div data-t={tag} className="mt-1 flex h-9 items-center justify-between rounded-control border border-line bg-card px-3 text-[13px]">{children}</div>
    </div>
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
      await g.move('ev-title'); await g.click()
      await g.type('Lunch with Sandra', (title) => patch({ title }))
      await g.wait(500)
      await g.move('ev-save'); await g.click(); patch({ open: false, added: true, flash: true })
      await g.wait(400)
      await g.move('new-event', [40, 24]) // and the pointer goes to see it, away from the delete icons
      await g.wait(1100); patch({ flash: false })
    },
  }, play && !still)

  const sunday: Item[] = [
    { t: 'Visit the bank', m: '10:00 · Task due' },
    ...(s.added ? [{ t: 'Lunch with Sandra', m: '12:30–13:30 · Appointment', fresh: s.flash, tag: 'new-event' }] : []),
    { t: 'Call with Marlow Studio', m: '14:00–14:30 · Appointment' },
  ]

  return (
    <DemoWindow canvas={canvas} pointer={still ? null : pointer} pulse={pulse}>
      {(compact) => (
        <>
          <Page page="My Schedule" compact={compact} rail="schedule">
            <div className="flex items-center justify-between">
              <h3 className="text-[20px] font-medium leading-6">My Schedule</h3>
              <div data-t="add-event" className={BLUE_BUTTON}><Plus size={14} strokeWidth={2} />Add event</div>
            </div>
            <div className="mt-4 flex items-center gap-2 text-[12px]">
              <span className="grid h-8 w-8 place-items-center rounded-control border border-line bg-card"><ChevronLeft size={14} /></span>
              <span className="flex h-8 items-center gap-6 rounded-control border border-line bg-card px-3 font-medium">December<ChevronDown size={12} className="text-ink3" /></span>
              <span className="flex h-8 items-center gap-4 rounded-control border border-line bg-card px-3 font-medium">2026<ChevronDown size={12} className="text-ink3" /></span>
              <span className="grid h-8 w-8 place-items-center rounded-control border border-line bg-card"><ChevronRight size={14} /></span>
            </div>
            <div className={cn('mt-4 grid gap-3', compact ? 'grid-cols-2' : 'grid-cols-3')}>
              {!compact && <DayCard day="Friday" date="18 Dec" items={[{ t: 'Send the invoice to Marlow Studio', m: '12:00 · Task due' }]} />}
              <DayCard day="Saturday" date="19 Dec" today items={[
                { t: 'Dentist', m: '13:00–14:00 · Appointment' },
                { t: 'Finish the pricing page copy', m: '14:30 · Reminder' },
                { t: 'Finish the pricing page copy', m: '15:00 · Task due' },
                { t: 'Call Sandra about Friday dinner', m: '18:00 · Task due' },
              ]} />
              <DayCard day="Sunday" date="20 Dec" items={sunday} />
            </div>
          </Page>

          {s.open && (
            <div className="absolute inset-0 z-30 grid place-items-center bg-scrim">
              <div className="w-[380px] rounded-2xl border border-line bg-card p-5 shadow-float">
                <p className="text-[17px] font-semibold">Add event</p>
                <div className="mt-4 space-y-3">
                  <Field label="Title" tag="ev-title">
                    <span className="min-w-0 truncate">{s.title ? <>{s.title}<Caret /></> : <span className="text-ink3">Dentist</span>}</span>
                  </Field>
                  <Field label="Type"><span>Appointment</span><ChevronDown size={14} className="text-ink3" /></Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Starts"><span className="truncate">20/12/2026, 12:30</span></Field>
                    <Field label="Ends"><span className="truncate">20/12/2026, 13:30</span></Field>
                  </div>
                </div>
                <div className="mt-5 flex justify-end gap-2">
                  <span className="inline-flex h-9 items-center rounded-control border border-line px-4 text-[13px] font-medium">Cancel</span>
                  <span data-t="ev-save" className={BLUE_BUTTON}>Add event</span>
                </div>
              </div>
            </div>
          )}
        </>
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

function ListCard({ color, name, when }: { color: string; name: string; when: string }) {
  return (
    <div className="rounded-card p-4 text-white" style={{ background: color }}>
      <p className="text-[14px] font-semibold">{name}</p>
      <div className="mt-3 flex justify-between text-[11px]"><span>Progress</span><span>40%</span></div>
      <div className="mt-1.5 grid grid-cols-5 gap-1">{[0, 1, 2, 3, 4].map((i) => <span key={i} className={cn('h-[3px] rounded-full', i < 2 ? 'bg-white' : 'bg-white/35')} />)}</div>
      <div className="mt-3 flex justify-between text-[11px]"><span>3 Activities</span><span className="flex items-center gap-1"><CalendarDays size={11} />{when}</span></div>
    </div>
  )
}

const HOUR = 30 // px for each hour on the day

function Block({ at, hours, colour, title, time, fresh }: { at: number; hours: number; colour: string; title: string; time: string; fresh?: boolean }) {
  return (
    <div className={cn('absolute left-11 right-3 overflow-hidden rounded-md px-2 py-1 text-[11px] font-medium leading-[14px] text-white', fresh && 'animate-rise')}
      style={{ top: (at - 9) * HOUR + 1, height: hours * HOUR - 2, background: colour }}>
      <span className="truncate">{title} <span className="opacity-80">{time}</span></span>
    </div>
  )
}

function Chat({ s, compact }: { s: OraState; compact: boolean }) {
  const thinking = s.stage === 1 || s.stage === 3
  const undone = s.stage >= 4
  return (
    <div className={cn('flex min-h-0 flex-col bg-card', compact ? 'h-full w-full' : 'w-[330px] shrink-0 border-l border-line')}>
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
          <p className="mb-3 text-center text-[20px] font-medium">Ready when you are</p>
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
          {s.stage === 2 && <p className="animate-rise text-[12px] leading-5 text-ink2">Say undo within 30 seconds to take it back.</p>}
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
      {(compact) => (
        <div className="flex h-full flex-col">
          <AppBar page="Dashboard" compact={compact} />
          <div className="flex min-h-0 flex-1">
            {!compact && <SideRail active="dashboard" />}
            {!compact && (
              <div className="min-w-0 flex-1 overflow-hidden px-5 pt-4">
                <h3 className="text-[18px] font-medium">Lists</h3>
                <div className="mt-3 grid grid-cols-2 gap-3"><ListCard color="#5b4df0" name={WEB} when="Yesterday" /><ListCard color="#b14bf4" name={HOME} when="Today" /></div>
                <div className="mt-5 flex items-baseline justify-between border-b border-line pb-2"><h4 className="text-[14px] font-medium">Calendar</h4><span className="text-[11px] font-medium text-accent">Sat 19</span></div>
                <div className="relative mt-3 h-[210px]">
                  {[9, 10, 11, 12, 13, 14, 15].map((h) => (
                    <div key={h} className="absolute left-0 right-0 border-t border-line" style={{ top: (h - 9) * HOUR }}><span className="absolute -top-[7px] left-0 w-9 bg-page text-[10px] text-ink3">{h}:00</span></div>
                  ))}
                  <Block at={13} hours={1} colour="#6c4cf0" title="Dentist" time="13:00" />
                  {planned && <Block at={9} hours={1.5} colour="#2fbf71" title="Finish the pricing page copy" time="9:00" fresh />}
                  {planned && <Block at={11.5} hours={1} colour="#2fbf71" title="Send the invoice to Marlow Studio" time="11:30" fresh />}
                </div>
              </div>
            )}
            <Chat s={s} compact={compact} />
          </div>
        </div>
      )}
    </DemoWindow>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// Productivity: the numbers and the week's chart.

interface ProdState { grow: boolean; n: { c: number; r: number; o: number; v: number }; tip: 'mon' | 'thu' | null }
const PROD_START: ProdState = { grow: false, n: { c: 0, r: 0, o: 0, v: 0 }, tip: null }
const PROD_END: ProdState = { grow: true, n: { c: 4, r: 40, o: 6, v: 1 }, tip: null }

/** [completed, added] for each of the last seven days: the demo account's own week. */
const WEEK: Array<[string, string, number, number]> = [
  ['sun', 'Sun', 0, 1], ['mon', 'Mon', 1, 3], ['tue', 'Tue', 0, 2], ['wed', 'Wed', 1, 1], ['thu', 'Thu', 1, 2], ['fri', 'Fri', 1, 1], ['today', 'Today', 0, 0],
]

export function ProductivityScene({ play, still }: SceneProps) {
  const canvas = useRef<HTMLDivElement>(null)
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
      await g.move('bar-mon'); patch({ tip: 'mon' })
      await g.wait(1900)
      await g.move('bar-thu'); patch({ tip: 'thu' })
      await g.wait(1900); patch({ tip: null })
    },
  }, play && !still)

  const stats: Array<[string, string, string]> = [
    ['Completed', String(s.n.c), 'of 10 tasks'], ['Completion rate', `${s.n.r}%`, 'of all tasks'], ['Open', String(s.n.o), 'still to do'], ['Overdue', String(s.n.v), 'past their due time'],
  ]
  return (
    <DemoWindow canvas={canvas} pointer={still ? null : pointer} pulse={pulse}>
      {(compact) => (
        <Page page="Productivity" compact={compact} rail="productivity">
          <h3 className="text-[18px] font-medium leading-6">Productivity</h3>
          <p className="mt-0.5 text-[12px] text-ink2">Based on the tasks you have actually completed</p>
          <div className={cn('mt-3 grid gap-3', compact ? 'grid-cols-2' : 'grid-cols-4')}>
            {stats.map(([label, value, note]) => (
              <div key={label} className="rounded-2xl border border-line bg-card px-4 py-3">
                <p className="text-[12px] text-ink2">{label}</p><p className="tnum text-[26px] font-medium leading-8">{value}</p><p className="text-[11px] text-ink3">{note}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 rounded-2xl border border-line bg-card px-4 pb-3 pt-3.5">
            <p className="text-[14px] font-medium">Tasks in the last 7 days</p>
            <div className="mt-1.5 flex gap-4 text-[11px] text-ink2">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[4px] bg-[#5b4df0]" />Completed</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[4px] bg-[#b4c2e6]" />Added</span>
            </div>
            <div className={cn('relative ml-7 mt-3', compact ? 'h-[120px]' : 'h-[132px]')}>
              <div className="absolute inset-0 flex flex-col justify-between">
                {[5, 4, 3, 2, 1, 0].map((n) => (
                  <div key={n} className={cn('relative h-px', n ? 'border-t border-dashed border-ink/10' : 'bg-ink/20')}><span className="absolute -left-6 -top-[7px] w-4 text-right text-[10px] text-ink3">{n}</span></div>
                ))}
              </div>
              <div className="absolute inset-0 flex items-end justify-around">
                {WEEK.map(([id, , done, added], i) => (
                  <div key={id} data-t={`bar-${id}`} className="relative flex h-full items-end gap-1">
                    {[[done, 'bg-[#5b4df0]'], [added, 'bg-[#b4c2e6]']].map(([v, colour], j) => (
                      <span key={j} className={cn('w-[18px] rounded-t-[5px] transition-[height] duration-700 ease-calm', colour as string)}
                        style={{ height: s.grow ? `${(Number(v) / 5) * 100}%` : '0%', transitionDelay: `${i * 70}ms` }} />
                    ))}
                    {s.tip === id && (
                      <span className="absolute -top-1 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg border border-line bg-card px-2.5 py-1.5 text-[11px] shadow-float">
                        <span className="block font-medium">{id === 'mon' ? 'Mon' : 'Thu'}</span>Completed {done} · Added {added}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
            <div className="ml-7 mt-1.5 flex justify-around text-[10px] text-ink3">{WEEK.map(([id, name]) => <span key={id}>{name}</span>)}</div>
          </div>
        </Page>
      )}
    </DemoWindow>
  )
}
