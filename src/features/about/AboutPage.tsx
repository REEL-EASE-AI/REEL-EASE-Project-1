import { useEffect } from 'react'
import { DotWave } from '../../components/ui/DotWave'
import { Link } from 'react-router-dom'
import { ArrowRight } from '../../components/ui/DotArrows'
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
    <div className="isolate min-h-app bg-page text-ink">
      <DotWave />
      <SiteHeader />
      <main>
        <section aria-label="What Taskflo is about" className="mx-auto max-w-[1200px] px-5 pb-24 pt-10 sm:px-8 sm:pt-14 lg:pt-[4.5rem]">
          <div {...reveal(0)}><Heading level={1} first="What Taskflo is about" second="your day, in one place" /></div>
          <p {...reveal(1)} className="mt-8 text-justify text-[16px] leading-7 text-ink2">
            Taskflo is a notebook for your <strong className="font-medium text-ink">lists, tasks and schedule</strong>, <strong className="font-medium text-ink">saved online</strong>.
            Tell Taskflo AI (ORA) what you need to do, and it adds the tasks and time blocks.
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
            <Link to={user ? '/app' : '/register'} className={`${MAIN} ${user ? 'cta-arrow-link gap-2' : ''} h-10 px-4 text-[14px]`}>{user ? <>Get Started<ArrowRight size={16} className="cta-arrow" aria-hidden="true" /></> : 'Create your account'}</Link>
            <Link to="/blog" className={`${OUTLINE} h-10 px-4 text-[14px]`}>Read the blog</Link>
          </div>
        </section>

        <Contact />
      </main>
      <SiteFooter />
    </div>
  )
}
