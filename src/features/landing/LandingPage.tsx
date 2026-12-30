import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowRight } from '../../components/ui/DotArrows'
import { ListChecks, ShieldCheck, Sparkles } from '../../components/ui/PixelIcons'
import { useAuth } from '../../app/AuthProvider'
import { HowItWorks } from './HowItWorks'
import { BriefingArt, DoneArt, OnlyYoursArt } from './productArt'
import { PixelSlash } from './PixelSlash'
import { PixelCorner } from './PixelCorner'
import { SiteFooter, SiteHeader } from './SiteChrome'
import { AskOra, Contact, InControl, ProductRow } from './sections'
import { installScrollReveal } from '../../lib/scrollReveal'
import { CARD, GRID_DOTS, MAIN, OUTLINE, reveal } from './styles'

/**
 * A quote mark that takes no room in the line, so the words are centred without it: the opening one hangs to the left of the first word, the closing
 * one to the right of the last. Screen readers skip it.
 */
function Quote({ side }: { side: 'open' | 'close' }) {
  return (
    <span aria-hidden="true" className={side === 'open' ? 'inline-flex w-0 justify-end' : 'inline-block w-0 whitespace-nowrap'}>
      <span className={`relative top-[0.15em] text-[1.08em] font-extrabold leading-[0] text-accent sm:top-[0.22em] sm:text-[1.4em] ${side === 'open' ? 'pr-[0.05em]' : 'pl-[0.05em]'}`}>{side === 'open' ? '“' : '”'}</span>
    </span>
  )
}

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
        {/* The first screen, a container of its own: the headline, the sentence and the way in, in the middle of the screen under the bar (the bar is 3rem), over a faint grid of dots and
            between two pixel pictures in the bottom corners. Everything else starts below it. The pictures and the dots are decoration, on layers behind the words (-z-10 inside this section, which isolates them). */}
        <section className="relative isolate mb-16 flex min-h-[calc(100dvh_-_3rem_-_max(0px,(100dvh_-_329px)/7))] flex-col items-center justify-center overflow-hidden pb-[calc(4rem_+_max(0px,(100dvh_-_418px)/4)_-_max(0px,(100dvh_-_329px)/7))] pt-8 text-center sm:min-h-[calc(100dvh-3rem)] sm:pb-16">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10" style={GRID_DOTS} />
          <PixelCorner side="left" />
          <PixelCorner side="right" />
          <div className="mx-auto flex max-w-[1200px] flex-col items-center px-[30px] sm:px-8">
            <h1 {...reveal(0)} className="font-brand text-[36px] font-normal leading-[1.1] tracking-normal sm:text-[42px] lg:text-[52.8px]">
              <span className="block"><Quote side="open" />Write<PixelSlash />Say it.</span>{' '}
              <span className="block text-accent">Let ORA sort the day.<Quote side="close" /></span>
            </h1>
            <p {...reveal(1)} className="mt-6 max-w-[28rem] text-justify text-[16px] leading-6 text-ink2 [text-align-last:center] lg:max-w-[25.67rem] lg:text-[14.67px] lg:leading-[22px]">
              Taskflo is a notebook for your lists, tasks and schedule. Tell Taskflo AI (ORA) what to do and it adds the tasks and time blocks.
            </p>
            <div {...reveal(2)} className="mt-8 flex flex-wrap justify-center gap-3">
              {user ? (
                <Link to="/app" className={`${MAIN} cta-arrow-link h-10 gap-2 px-4 text-[14px]`}>Get Started<ArrowRight size={16} className="cta-arrow" aria-hidden="true" /></Link>
              ) : (
                <>
                  <Link to="/register" className={`${MAIN} h-10 px-4 text-[14px]`}>Create your account</Link>
                  <Link to="/login" className={`${OUTLINE} h-10 px-4 text-[14px]`}>Log in</Link>
                </>
              )}
            </div>
          </div>
        </section>

        <section className="mx-auto grid max-w-[1200px] gap-4 px-5 pb-24 sm:px-8 lg:grid-cols-3">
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
