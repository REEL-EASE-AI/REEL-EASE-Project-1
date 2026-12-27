import { AlarmClock, CalendarDays, ChartNoAxesColumn, Check, CheckCheck, Download, ListChecks, LogIn, Mail, MessageSquare, Mic } from '../../components/ui/PixelIcons'
import type { LucideIcon } from 'lucide-react'
import { ArrowUpRight } from '../../components/ui/DotArrows'
import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../app/AuthProvider'
import { cn } from '../../lib/cn'
import { supportEmail, supportLink } from '../../lib/support'
import { CARD, MAIN, glow, reveal } from './styles'
import { ProductivityArt, RemindersArt, ScheduleArt, SignInArt, TasksArt, UndoArt } from './productArt'

/** A heading in two tones: the first line quiet, the second the one to read. A page with no other heading above it makes it its h1. */
export function Heading({ first, second, level = 2 }: { first: string; second: string; level?: 1 | 2 }) {
  const H = level === 1 ? 'h1' : 'h2'
  return (
    <H className="text-[32px] font-medium leading-[1.15] tracking-[-0.01em] sm:text-[36px]">
      <span className="block text-ink2">{first}</span>{' '}
      <span className="block">{second}</span>
    </H>
  )
}

// ---------------------------------------------------------------------------------------------------------------------

/** What is in it: lists and tasks, the schedule, reminders, and how the week went. */
export function ProductRow() {
  return (
    <section aria-label="What is in it" className="mx-auto max-w-[1200px] px-5 pb-24 sm:px-8">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <article id="tasks" {...reveal(0)} className={`${CARD} min-h-[400px]`}>
          <h2 className="flex items-center gap-2.5 text-[17px] font-medium"><ListChecks size={16} strokeWidth={1.5} className="text-ink2" aria-hidden="true" />My Tasks</h2>
          <p className="mt-4 text-[14px] leading-[22px] text-ink2"><strong className="font-medium text-ink">Lists and tasks</strong> with due dates and priorities.</p>
          <TasksArt />
        </article>

        <article id="schedule" {...reveal(1)} className={`${CARD} min-h-[400px]`}>
          <h2 className="flex items-center gap-2.5 text-[17px] font-medium"><CalendarDays size={16} strokeWidth={1.5} className="text-ink2" aria-hidden="true" />My Schedule</h2>
          <p className="mt-4 text-[14px] leading-[22px] text-ink2">Time blocks and events on a <strong className="font-medium text-ink">week calendar</strong>.</p>
          <ScheduleArt />
        </article>

        <article id="reminders" {...reveal(2)} className={`${CARD} min-h-[400px]`}>
          <h2 className="flex items-center gap-2.5 text-[17px] font-medium"><AlarmClock size={16} strokeWidth={1.5} className="text-ink2" aria-hidden="true" />Reminders</h2>
          <p className="mt-4 text-[14px] leading-[22px] text-ink2">A <strong className="font-medium text-ink">reminder at a time you give</strong>, in your notifications.</p>
          <RemindersArt />
        </article>

        <article id="productivity" {...reveal(3)} className={`${CARD} min-h-[400px]`}>
          <h2 className="flex items-center gap-2.5 text-[17px] font-medium"><ChartNoAxesColumn size={16} strokeWidth={1.5} className="text-ink2" aria-hidden="true" />Productivity</h2>
          <p className="mt-4 text-[14px] leading-[22px] text-ink2">Your week, <strong className="font-medium text-ink">based on the tasks you have actually completed</strong>.</p>
          <ProductivityArt />
        </article>
      </div>
      <p className="mt-5 text-[18px] leading-7 text-ink2"><strong className="font-medium text-ink">Use one or all.</strong> Lists, tasks, schedule and reminders, in one notebook.</p>
    </section>
  )
}

// ---------------------------------------------------------------------------------------------------------------------

const ASKS: Array<{ id: string; label: string; heading: string; Icon: LucideIcon; ask: string; title: string; detail: string }> = [
  { id: 'tasks', label: 'Add tasks', heading: 'add tasks', Icon: ListChecks, ask: 'Add buy milk and call the garage to Home and errands.', title: 'Add 2 tasks to “Home and errands”', detail: 'Buy milk, no date · Call the garage, no date' },
  { id: 'reminder', label: 'Set a reminder', heading: 'set a reminder', Icon: AlarmClock, ask: 'Remind me to call Sandra on Friday at 3.', title: 'Set a reminder', detail: 'Call Sandra · Friday, 15:00' },
  { id: 'plan', label: 'Plan the day', heading: 'plan the day', Icon: CalendarDays, ask: 'Plan my day around the dentist at 1.', title: 'Add a plan to your schedule', detail: '9:00 Finish the pricing page copy · 11:30 Send the invoice · 13:00 Dentist' },
  { id: 'done', label: 'Mark done', heading: 'mark tasks done', Icon: Check, ask: 'I finished the pricing page copy.', title: 'Mark a task done', detail: 'Finish the pricing page copy' },
]

/** How each part of the answer eases in when a tab is picked (none for someone who wants less motion). */
const IN = 'animate-rise motion-reduce:animate-none'

/** A few things to ask ORA, one tab each, and the change it makes. It is made right away, and can be undone for 30 seconds. */
export function AskOra() {
  const { user } = useAuth()
  const [at, setAt] = useState(0)
  const base = useId()
  const tabs = useRef<Array<HTMLButtonElement | null>>([])
  const t = ASKS[at]!

  const move = (e: KeyboardEvent, i: number) => {
    const next = e.key === 'ArrowRight' ? (i + 1) % ASKS.length : e.key === 'ArrowLeft' ? (i + ASKS.length - 1) % ASKS.length : e.key === 'Home' ? 0 : e.key === 'End' ? ASKS.length - 1 : -1
    if (next < 0) return
    e.preventDefault()
    setAt(next)
    tabs.current[next]?.focus()
  }

  return (
    <section id="ask-ora" aria-label="Ask Taskflo AI (ORA)" {...reveal(0)} className="mx-auto grid scroll-mt-16 max-w-[1200px] gap-10 px-5 pb-24 sm:px-8 lg:grid-cols-2">
      <Heading first="Ask Taskflo AI (ORA) to" second={t.heading} />
      <div className="relative overflow-hidden rounded-2xl border border-ink/[0.12] bg-card">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={glow('50% 115%', '100% 100%')} />
        <div role="tablist" aria-label="Things to ask Taskflo AI (ORA)" className="relative grid grid-cols-2 border-b border-ink/[0.12] sm:grid-cols-4">
          {ASKS.map((a, i) => (
            <button key={a.id} ref={(el) => { tabs.current[i] = el }} id={`${base}-tab-${a.id}`} role="tab" type="button" aria-selected={i === at} aria-controls={`${base}-panel`}
              tabIndex={i === at ? 0 : -1} onClick={() => setAt(i)} onKeyDown={(e) => move(e, i)}
              className={cn('flex h-14 items-center justify-center gap-2 px-2 text-[13px] transition-colors', i === at ? 'text-ink shadow-[inset_0_-2px_0_rgb(var(--accent))]' : 'text-ink3 hover:text-ink')}>
              <a.Icon size={16} strokeWidth={1.5} aria-hidden="true" className={i === at ? 'text-accent' : ''} />{a.label}
            </button>
          ))}
        </div>
        <div id={`${base}-panel`} role="tabpanel" aria-labelledby={`${base}-tab-${t.id}`} className="relative min-h-[280px] p-6">
          <div key={t.id} className="grid content-start gap-5">
            <p className={`${IN} ml-auto max-w-[85%] rounded-[20px] rounded-br-md bg-accent px-4 py-2.5 text-[14px] text-white`}>{t.ask}</p>
            <div style={{ animationDelay: '120ms' }} className={`${IN} flex items-start gap-3`}>
              <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent text-[9px] font-bold text-white">ORA</span>
              <p className="pt-0.5 text-[14px] leading-6 text-ink2">Ok Ada, that is done. Anything else?</p>
            </div>
            <div style={{ animationDelay: '240ms' }} className={`${IN} flex items-start gap-3 rounded-xl border border-ink/[0.12] bg-card p-4 shadow-small`}>
              <span aria-hidden="true" className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent"><Check size={14} strokeWidth={2.75} color="#fff" /></span>
              <div className="min-w-0">
                <p className="meta">Done</p>
                <p className="mt-1 text-[14px] font-medium">{t.title}</p>
                <p className="mt-1 text-[14px] text-ink2">{t.detail}</p>
              </div>
            </div>
          </div>
        </div>
        <div className="relative flex justify-end px-6 pb-5">
          <Link to={user ? '/app' : '/register'} className="inline-flex h-9 items-center gap-2 rounded-full border border-ink/[0.16] bg-card px-4 text-[13px] text-ink2 transition-colors hover:bg-raised hover:text-ink">
            {user ? 'Open your dashboard' : 'Create your account'}<ArrowUpRight size={14} strokeWidth={1.5} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------------------------------------------------------

const SMALL: Array<{ id: string; Icon: LucideIcon; title: string; text: string }> = [
  { id: 'say-ora', Icon: Mic, title: 'Say ORA', text: 'Call it by name once you turn that on, or dictate in the chat. Audio is never recorded.' },
  { id: 'conversations', Icon: MessageSquare, title: 'Your conversations', text: 'Every conversation is listed by title. Open one, or delete one or all of them.' },
  { id: 'your-data', Icon: Download, title: 'Your data', text: 'Download your Taskflo AI (ORA) settings and activity log as a file.' },
]

/** How the person stays in charge: how they sign in, what ORA may do, and what they can stop or take away. */
export function InControl() {
  return (
    <section aria-label="You stay in control" className="mx-auto max-w-[1200px] px-5 pb-24 sm:px-8">
      <div {...reveal(0)} className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <Heading first="You stay in control" second="of your account, your data and every change" />
        <Link to="/terms" className="text-[14px] text-ink underline underline-offset-4 hover:text-ink2">Terms of Service</Link>
      </div>

      <div className="mt-12 grid gap-4 lg:grid-cols-2">
        <article id="sign-in" {...reveal(0)} className={CARD}>
          <h3 className="flex items-center gap-2.5 text-[15px] font-medium"><LogIn size={16} strokeWidth={1.5} className="text-ink2" aria-hidden="true" />Sign in your way</h3>
          <p className="mt-3 text-[14px] leading-[22px] text-ink2">Email and password, with a 6-digit code sent to your email, or <strong className="font-medium text-ink">Google or Discord</strong>.</p>
          <SignInArt />
        </article>

        <article id="undo" {...reveal(1)} className={CARD}>
          <h3 className="flex items-center gap-2.5 text-[15px] font-medium"><CheckCheck size={16} strokeWidth={1.5} className="text-ink2" aria-hidden="true" />You can take it back</h3>
          <p className="mt-3 text-[14px] leading-[22px] text-ink2">Taskflo AI (ORA) makes a change as soon as you ask, a deletion included. <strong className="font-medium text-ink">Say “undo” within 30 seconds</strong> and it puts everything back. After that it cannot be undone from the chat.</p>
          <UndoArt />
        </article>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SMALL.map(({ id, Icon, title, text }, i) => (
          <article key={id} id={id} {...reveal(i % 3)} className={CARD}>
            <h3 className="flex items-center gap-2.5 text-[15px] font-medium"><Icon size={16} strokeWidth={1.5} className="text-ink2" aria-hidden="true" />{title}</h3>
            <p className="mt-3 text-[14px] leading-[22px] text-ink2">{text}</p>
          </article>
        ))}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------------------------------------------------------

/**
 * Where to write to the team, last before the footer. The address is the one the Help panel's "Email support" uses
 * (`VITE_SUPPORT_EMAIL`). Until one is set the button is greyed out and the section says so: there is no form here that sends nothing.
 */
export function Contact() {
  const to = supportEmail() // empty when no address has been set
  return (
    <section id="contact" aria-label="Contact" {...reveal(0)} className="mx-auto grid max-w-[1200px] scroll-mt-16 gap-8 px-5 pb-24 sm:px-8 lg:grid-cols-2 lg:items-end">
      <Heading first="A question, or an idea?" second="Write to the team." />
      <div>
        <p className="max-w-[28rem] text-[15px] leading-6 text-ink2">Write to the team that builds Taskflo. It is a prototype with no support desk yet, so a reply can take a while.</p>
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          {to ? (
            <>
              <a {...supportLink(to)} className={`${MAIN} h-10 gap-2 px-4 text-[14px]`}><Mail size={15} strokeWidth={1.5} aria-hidden="true" />Email the team</a>
              <span className="text-[14px] text-ink2">{to}</span>
            </>
          ) : (
            <>
              <button type="button" disabled title="The contact address is not set up yet" className={`${MAIN} h-10 cursor-not-allowed gap-2 px-4 text-[14px] opacity-50 hover:bg-accent`}>
                <Mail size={15} strokeWidth={1.5} aria-hidden="true" />Email the team
              </button>
              <span className="meta">The contact address is not set up yet.</span>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
