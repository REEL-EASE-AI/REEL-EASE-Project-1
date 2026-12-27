import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, ShieldCheck, Sparkles, Undo2 } from '../../components/ui/PixelIcons'
import { useAuth } from '../../app/AuthProvider'
import { useTitle } from '../blog/useTitle'
import { SiteFooter, SiteHeader } from '../landing/SiteChrome'
import { Contact, Heading } from '../landing/sections'
import { CARD, MAIN, OUTLINE, reveal } from '../landing/styles'
import { installScrollReveal } from '../../lib/scrollReveal'

/** What Taskflo is about, one card each. Only what the app does: each line is one the home page makes too. */
const POINTS = [
  { Icon: BookOpen, title: 'One notebook', text: 'Lists and tasks with due dates and priorities, a week calendar for time blocks and events, and reminders in your notifications. Use one or all.' },
  { Icon: Sparkles, title: 'An assistant that does it', text: 'Taskflo AI (ORA) reads your own tasks and dates, never invents a deadline, and makes the change as soon as you ask.' },
  { Icon: Undo2, title: 'You can take it back', text: 'Say “undo” within 30 seconds and it puts everything back. After that it cannot be undone from the chat.' },
  { Icon: ShieldCheck, title: 'Only yours', text: 'Every record belongs to one account and is protected at the database, not just on the screen. Audio is never recorded.' },
] as const

/**
 * About us: what Taskflo is about, in the brand's own words from the home page, under the same top bar and footer. The cards change their
 * background under the pointer the way the cards on the Blog page do.
 */
export function AboutPage() {
  const { user } = useAuth()
  useTitle('About us')
  useEffect(() => installScrollReveal(), []) // blocks ease in as they scroll into view, as on the home page
  return (
    <div className="min-h-app bg-page text-ink">
      <SiteHeader />
      <main>
        <section aria-label="What Taskflo is about" className="mx-auto max-w-[1200px] px-5 pb-24 pt-10 sm:px-8 sm:pt-14 lg:pt-[4.5rem]">
          <div {...reveal(0)}><Heading level={1} first="What Taskflo is about" second="your day, in one place and in your hands" /></div>
          <p {...reveal(1)} className="mt-8 text-justify text-[14.5px] leading-[25.5px] text-ink2 sm:text-[16px] sm:leading-7">
            Taskflo is a notebook for your <strong className="font-medium text-ink">lists, tasks and schedule</strong>. Lists and tasks are <strong className="font-medium text-ink">saved online</strong>, so what you wrote on your laptop is there on your phone.
            Put time blocks and events on a <strong className="font-medium text-ink">week calendar</strong>, set a <strong className="font-medium text-ink">reminder at a time you give</strong>, and see your week based on the tasks you have actually completed.
            Tell Taskflo AI (ORA) what you need to do in plain words, typed or spoken, and it adds the tasks, the order and the time blocks.
            Sign in with email and password, with a <span className="whitespace-nowrap">6-digit</span> code sent to your email, or with Google or Discord.
          </p>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {POINTS.map(({ Icon, title, text }, i) => (
              <article key={title} {...reveal(i)} className={`${CARD} transition-colors hover:bg-raised`}>
                <h2 className="flex items-center gap-2.5 text-[17px] font-medium"><Icon size={16} strokeWidth={1.5} className="text-ink2" aria-hidden="true" />{title}</h2>
                <p className="mt-4 text-[14px] leading-[22px] text-ink2">{text}</p>
              </article>
            ))}
          </div>
          <div {...reveal(0)} className="mt-10 flex flex-wrap gap-3">
            <Link to={user ? '/app' : '/register'} className={`${MAIN} h-10 px-4 text-[14px]`}>{user ? 'Get Started' : 'Create your account'}</Link>
            <Link to="/blog" className={`${OUTLINE} h-10 px-4 text-[14px]`}>Read the blog</Link>
          </div>
        </section>

        <Contact />
      </main>
      <SiteFooter />
    </div>
  )
}
