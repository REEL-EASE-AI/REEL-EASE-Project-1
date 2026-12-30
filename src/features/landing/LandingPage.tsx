import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowRight } from '../../components/ui/DotArrows'
import { ListChecks, ShieldCheck, Sparkles } from '../../components/ui/PixelIcons'
import { useAuth } from '../../app/AuthProvider'
import { HowItWorks } from './HowItWorks'
import { BriefingArt, DoneArt, OnlyYoursArt } from './productArt'
import { PixelSlash } from './PixelSlash'
import { SiteFooter, SiteHeader } from './SiteChrome'
import { AskOra, Contact, InControl, ProductRow } from './sections'
import { installScrollReveal } from '../../lib/scrollReveal'
import { CARD, MAIN, OUTLINE, reveal } from './styles'

export function LandingPage() {
  const { user } = useAuth()
  const { hash } = useLocation()
  useEffect(() => installScrollReveal(), []) // blocks ease in as they scroll into view, from above when scrolling back up
  // Arriving from another page by a link to a place on this one (the Product menu, from the blog) scrolls to it. A link on this page does it by itself.
  useEffect(() => {
    if (!hash) return
    const frame = requestAnimationFrame(() => document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView?.())
    return () => cancelAnimationFrame(frame)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []) // when the page opens only
  return (
    <div className="min-h-app bg-page text-ink">
      <SiteHeader />

      <main>
        <section className="mx-auto grid max-w-[1200px] gap-x-12 gap-y-8 px-[30px] pb-16 pt-10 sm:px-8 sm:pt-14 lg:grid-cols-2 lg:pt-[4.5rem]">
          <h1 {...reveal(0)} className="pl-[0.73em] font-brand text-[36px] font-normal leading-[1.1] tracking-normal sm:pl-0 sm:text-[42px] lg:col-start-1 lg:row-start-1 lg:text-[48px]">
            <span className="relative block"><span aria-hidden="true" className="absolute right-[calc(100%_+_2.6px)] top-0 text-[1.08em] font-extrabold leading-[1.1] text-accent sm:relative sm:right-auto sm:top-[0.22em] sm:text-[1.4em] sm:leading-[0] xl:absolute xl:right-full xl:top-0 xl:leading-[1.1]">“</span>Write<PixelSlash />Say it.</span>{' '}
            <span className="block text-accent">Let ORA sort the day.<span aria-hidden="true" className="relative top-[0.22em] ml-1 text-[1.08em] font-extrabold leading-[0] sm:ml-0 sm:text-[1.4em]">”</span></span>
          </h1>
          <p {...reveal(1)} className="max-w-[28rem] text-justify text-[16px] leading-6 text-ink2 lg:col-start-2 lg:row-start-1 lg:pt-5">
            Taskflo is a notebook for your lists, tasks and schedule. Tell Taskflo AI (ORA) what you need to do, and it adds the tasks, the order and time blocks. If something goes wrong, say “undo” within 30 seconds and it is put back.
          </p>
          <div {...reveal(2)} className="flex flex-wrap gap-3 lg:col-start-1 lg:row-start-2">
            {user ? (
              <Link to="/app" className={`${MAIN} cta-arrow-link h-10 gap-2 px-4 text-[14px]`}>Get Started<ArrowRight size={16} className="cta-arrow" aria-hidden="true" /></Link>
            ) : (
              <>
                <Link to="/register" className={`${MAIN} h-10 px-4 text-[14px]`}>Create your account</Link>
                <Link to="/login" className={`${OUTLINE} h-10 px-4 text-[14px]`}>Log in</Link>
              </>
            )}
          </div>
        </section>

        <section className="mx-auto grid max-w-[1200px] gap-4 px-5 pb-24 sm:px-8 lg:grid-cols-[2fr_1fr_1fr]">
          <article {...reveal(0)} className={CARD}>
            <h2 className="flex items-center gap-2.5 text-[17px] font-medium"><ListChecks size={16} strokeWidth={1.5} className="text-ink2" aria-hidden="true" />Lists that stay put</h2>
            <p className="mt-4 text-[14px] leading-[22px] text-ink2">Lists and tasks are <strong className="font-medium text-ink">saved online</strong>, so what you wrote on your laptop is there on your phone.</p>
            <BriefingArt />
          </article>

          <article {...reveal(1)} className={CARD}>
            <h2 className="flex items-center gap-2.5 text-[17px] font-medium"><Sparkles size={16} strokeWidth={1.5} className="text-ink2" aria-hidden="true" />An assistant that just does it</h2>
            <p className="mt-4 text-[14px] leading-[22px] text-ink2">It reads your own tasks and dates, never invents a deadline, and <strong className="font-medium text-ink">makes the change as soon as you ask</strong>. Say “undo” within 30 seconds and it puts it back.</p>
            <DoneArt />
          </article>

          <article {...reveal(2)} className={CARD}>
            <h2 className="flex items-center gap-2.5 text-[17px] font-medium"><ShieldCheck size={16} strokeWidth={1.5} className="text-ink2" aria-hidden="true" />Only yours</h2>
            <p className="mt-4 text-[14px] leading-[22px] text-ink2">Every record belongs to one account and is <strong className="font-medium text-ink">protected at the database</strong>, not just on the screen.</p>
            <OnlyYoursArt />
          </article>
        </section>
        <ProductRow />
        <AskOra />
        <HowItWorks />
        <InControl />
        <Contact />
      </main>
      <SiteFooter />
    </div>
  )
}
