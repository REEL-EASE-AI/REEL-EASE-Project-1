import { Link } from 'react-router-dom'
import { Check, ListChecks, ShieldCheck, Sparkles } from 'lucide-react'
import { Logo } from '../../components/ui/Logo'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { Avatar } from '../../components/ui/Avatar'
import { ThemeToggle } from '../../components/ui/ThemeToggle'
import { SiteNav } from './Nav'
import { AskOra, InControl, ProductRow } from './sections'
import { CARD, MAIN, OUTLINE } from './styles'

export function LandingPage() {
  const { user } = useAuth()
  const { settings } = useStore()
  const name = settings.display_name || user?.email.split('@')[0] || 'You'
  // Only pages that exist. A signed-out visitor who picks one of the app's pages is asked to log in, and then taken to it.
  const columns: Array<{ title: string; links: Array<[string, string]> }> = [
    { title: 'Product', links: [['Dashboard', '/app'], ['My Tasks', '/app/tasks'], ['My Schedule', '/app/schedule'], ['Productivity', '/app/productivity']] },
    { title: 'Account', links: user ? [['Profile and settings', '/app/settings']] : [['Create account', '/register'], ['Log in', '/login']] },
    { title: 'Legal', links: [['Terms of Service', '/terms']] },
  ]
  return (
    <div className="min-h-screen bg-page text-ink">
      <header className="border-b border-ink/[0.09]">
        <div className="mx-auto flex h-12 max-w-[1200px] items-center justify-between px-5 sm:px-8">
          <Logo />
          <SiteNav />
          <nav aria-label="Account" className="ml-auto flex items-center gap-4">
            {user ? (
              <>
                <Link to="/app" className={`${OUTLINE} h-8 px-3 text-[13px]`}>Dashboard</Link>
                <Link to="/app/settings" aria-label="Your profile and settings" className="rounded-full"><Avatar name={name} size={32} src={settings.avatar_url} /></Link>
              </>
            ) : (
              <>
                <Link to="/login" className="text-[14px] text-ink2 hover:text-ink">Log in</Link>
                <Link to="/register" className={`${OUTLINE} h-8 px-3 text-[13px]`}>Create account</Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-[1200px] gap-x-12 gap-y-8 px-5 pb-16 pt-20 sm:px-8 sm:pt-28 lg:grid-cols-2 lg:pt-36">
          <h1 className="text-[40px] font-medium leading-[1.1] tracking-[-0.02em] sm:text-[48px] lg:col-start-1 lg:row-start-1 lg:text-[54px]">
            <span className="block">Write it down.</span>{' '}
            <span className="block text-accent">Let the assistant sort the day.</span>
          </h1>
          <p className="max-w-[28rem] text-[16px] leading-6 text-ink2 lg:col-start-2 lg:row-start-1 lg:pt-5">
            Taskflo is a notebook for your lists, tasks and schedule. Tell Taskflo AI (ORA) what you need to do in plain words, and it proposes the tasks, the order and the time blocks. You approve every change.
          </p>
          <div className="flex flex-wrap gap-3 lg:col-start-1 lg:row-start-2">
            {user ? (
              <Link to="/app" className={`${MAIN} h-10 px-4 text-[14px]`}>Go to your dashboard</Link>
            ) : (
              <>
                <Link to="/register" className={`${MAIN} h-10 px-4 text-[14px]`}>Create your account</Link>
                <Link to="/login" className={`${OUTLINE} h-10 px-4 text-[14px]`}>Log in</Link>
              </>
            )}
          </div>
        </section>

        <section className="mx-auto grid max-w-[1200px] gap-4 px-5 pb-24 sm:px-8 lg:grid-cols-[2fr_1fr_1fr]">
          <article className={CARD}>
            <h2 className="flex items-center gap-2.5 text-[17px] font-medium"><ListChecks size={16} strokeWidth={1.5} className="text-ink2" aria-hidden="true" />Lists that stay put</h2>
            <p className="mt-4 text-[14px] leading-[22px] text-ink2">Lists and tasks are <strong className="font-medium text-ink">saved online</strong>, so what you wrote on your laptop is there on your phone.</p>

            {/* The day as a notebook page. */}
            <div aria-hidden="true" className="mt-8 h-[200px] overflow-hidden">
              <div className="rounded-xl border border-ink/[0.12] bg-page p-5">
                <div className="flex items-baseline justify-between"><p className="meta">Daily briefing</p><p className="meta">Thursday</p></div>
                <p className="mt-1 text-[18px] font-medium leading-7">Four things need you today</p>
                <ul className="ruled mt-3 text-[14px]">
                  {[['9:00', 'Finish the pricing page copy', true], ['11:30', 'Send the invoice to Marlow Studio', false], ['13:00', 'Dentist', false], ['15:30', 'Call Sandra about Friday', false]].map(([t, x, d]) => (
                    <li key={x as string} className="flex h-11 items-center gap-4">
                      <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-[6px] border ${d ? 'border-accent bg-accent' : 'border-ink/30'}`}>{d && <Check size={13} strokeWidth={2.5} color="#fff" />}</span>
                      <span className="meta w-10 shrink-0">{t as string}</span>
                      <span className={d ? 'text-ink3 line-through' : ''}>{x as string}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </article>

          <article className={CARD}>
            <h2 className="flex items-center gap-2.5 text-[17px] font-medium"><Sparkles size={16} strokeWidth={1.5} className="text-ink2" aria-hidden="true" />An assistant that asks first</h2>
            <p className="mt-4 text-[14px] leading-[22px] text-ink2">It reads your own tasks and dates, never invents a deadline, and <strong className="font-medium text-ink">waits for your approval</strong> before changing anything.</p>

            {/* A proposal, waiting. */}
            <div aria-hidden="true" className="mt-8 h-[200px] overflow-hidden">
              <div className="rounded-xl border border-ink/[0.12] bg-page p-4">
                <p className="meta">Proposed change</p>
                <p className="mt-1 text-[14px] font-medium">Add 2 tasks to “Home and errands”</p>
                <p className="mt-1 text-[14px] text-ink2">Visit the bank, tomorrow · Call the garage, no date</p>
                <div className="mt-3 flex gap-2">
                  <span className={`${MAIN} h-8 px-3 text-[13px]`}>Approve</span>
                  <span className={`${OUTLINE} h-8 px-3 text-[13px]`}>Dismiss</span>
                </div>
              </div>
            </div>
          </article>

          <article className={CARD}>
            <h2 className="flex items-center gap-2.5 text-[17px] font-medium"><ShieldCheck size={16} strokeWidth={1.5} className="text-ink2" aria-hidden="true" />Only yours</h2>
            <p className="mt-4 text-[14px] leading-[22px] text-ink2">Every record belongs to one account and is <strong className="font-medium text-ink">protected at the database</strong>, not just on the screen.</p>
          </article>
        </section>
        <ProductRow />
        <AskOra />
        <InControl />
      </main>
      <footer className="border-t border-ink/[0.09]">
        <div className="mx-auto grid max-w-[1200px] gap-10 px-5 py-12 sm:px-8 lg:grid-cols-[2fr_1fr_1fr_1fr]">
          <div>
            <Logo size={22} />
            <p className="mt-5 max-w-[17rem] text-[14px] leading-[22px] text-ink2">A notebook for your lists, tasks and schedule.</p>
            <div className="mt-6 w-[180px]"><ThemeToggle /></div>
          </div>
          {columns.map((col) => (
            <nav key={col.title} aria-label={col.title}>
              <h2 className="text-[14px] font-medium">{col.title}</h2>
              <ul className="mt-4 grid gap-2.5 text-[14px]">
                {col.links.map(([label, to]) => (
                  <li key={label}><Link to={to} className="text-ink2 transition-colors hover:text-ink">{label}</Link></li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </footer>
    </div>
  )
}
