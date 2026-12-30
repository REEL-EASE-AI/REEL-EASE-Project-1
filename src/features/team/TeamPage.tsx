import { DotWave } from '../../components/ui/DotWave'
import { useTitle } from '../blog/useTitle'
import { SiteFooter, SiteHeader } from '../landing/SiteChrome'
import { HangingCards } from './HangingCards'

/**
 * Our team: a row of cards hanging from a string. Each sways and shines under the pointer (see
 * HangingCards). The page is the same under the same top bar and footer as the rest of the site, in the brand's own blue.
 */
export function TeamPage() {
  useTitle('Our team')
  return (
    <div className="isolate min-h-app bg-page text-ink">
      <DotWave />
      <SiteHeader />
      <main>
        <section aria-label="Our team" className="relative overflow-hidden" style={{ backgroundImage: 'linear-gradient(to bottom, transparent 55%, rgb(var(--accent) / 0.07))' }}>
          <div className="mx-auto max-w-[1200px] px-5 pb-14 pt-10 sm:px-8 sm:pt-14">
            <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-6">
              <div>
                <h1 className="font-brand text-[36px] font-normal leading-[1.1] tracking-normal sm:text-[48px] lg:text-[56px]">
                  <span className="block">Meet the team</span>{' '}
                  <span className="block text-accent">behind Taskflo.</span>
                </h1>
              </div>
              <div className="max-w-[230px] sm:mt-2">
                <p className="text-[13px] leading-5 text-ink2">ReelEase builds Taskflo, a notebook for your lists, tasks and schedule.</p>
              </div>
            </div>

            <div className="mt-6 sm:mt-10"><HangingCards /></div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}
