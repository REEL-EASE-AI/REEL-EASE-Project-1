import { Link } from 'react-router-dom'
import { Check, ListChecks, ShieldCheck, Sparkles } from 'lucide-react'
import { Logo } from '../../components/ui/Logo'
import { Button } from '../../components/ui/Button'
import { useAuth } from '../../app/AuthProvider'

export function LandingPage() {
  const { user } = useAuth()
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex h-16 max-w-[1200px] items-center justify-between px-5 sm:px-8">
        <Logo />
        <nav className="flex items-center gap-4">
          {user ? (
            <Link to="/app"><Button size="sm">Open TaskFlow</Button></Link>
          ) : (
            <>
              <Link to="/login" className="text-[14px] text-ink2 hover:text-ink">Log in</Link>
              <Link to="/register"><Button size="sm">Create account</Button></Link>
            </>
          )}
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-[1200px] items-center gap-12 px-5 pb-16 pt-12 sm:px-8 lg:min-h-[calc(100vh-64px)] lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:pb-24 lg:pt-0">
          <div>
            <h1 className="text-[38px] font-semibold leading-[1.08] tracking-[-0.02em] sm:text-[52px] lg:text-[60px] lg:tracking-[-0.03em]">
              Write it down. Let the assistant sort the day.
            </h1>
            <p className="mt-6 max-w-[36rem] text-[18px] leading-[28px] text-ink2">
              TaskFlow AI is a notebook for your lists, tasks and schedule. Tell it what you need to do in plain words, and it proposes the tasks, the order and the time blocks. You approve every change.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/register"><Button size="lg">Create your account</Button></Link>
              <Link to="/login"><Button size="lg" variant="secondary">Log in</Button></Link>
            </div>
          </div>

          {/* Product view: the day as a notebook page, with an assistant proposal waiting for approval. */}
          <div aria-hidden="true" className="relative">
            <div className="rounded-panel border border-line bg-card p-6 shadow-float sm:p-8">
              <div className="flex items-baseline justify-between"><p className="meta">Daily briefing</p><p className="meta">Thursday</p></div>
              <p className="mt-1 text-[22px] font-semibold leading-8">Four things need you today</p>
              <ul className="ruled mt-5 text-[15px]">
                {[['9:00', 'Finish the pricing page copy', true], ['11:30', 'Send the invoice to Marlow Studio', false], ['13:00', 'Dentist', false], ['15:30', 'Call Sandra about Friday', false]].map(([t, x, d]) => (
                  <li key={x as string} className="flex h-12 items-center gap-4">
                    <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-[6px] border ${d ? 'border-accent bg-accent' : 'border-ink/30'}`}>{d && <Check size={13} strokeWidth={2.5} color="#fff" />}</span>
                    <span className="meta w-10 shrink-0">{t as string}</span>
                    <span className={d ? 'text-ink3 line-through' : ''}>{x as string}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-6 rounded-card border border-line bg-page p-4">
                <p className="meta">Proposed change</p>
                <p className="mt-1 text-[14px] font-medium">Add 2 tasks to “Home and errands”</p>
                <p className="mt-1 text-[14px] text-ink2">Visit the bank, tomorrow · Call the garage, no date</p>
                <div className="mt-3 flex gap-2">
                  <span className="inline-flex h-8 items-center rounded-control bg-accent px-3 text-[13px] font-medium text-white">Approve</span>
                  <span className="inline-flex h-8 items-center rounded-control border border-line bg-card px-3 text-[13px]">Dismiss</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="border-t border-line bg-card">
          <div className="mx-auto grid max-w-[1200px] gap-10 px-5 py-16 sm:px-8 md:grid-cols-3">
            {[
              [ListChecks, 'Lists that stay put', 'Lists and tasks are saved online, so what you wrote on your laptop is there on your phone.'],
              [Sparkles, 'An assistant that asks first', 'It reads your own tasks and dates, never invents a deadline, and waits for your approval before changing anything.'],
              [ShieldCheck, 'Only yours', 'Every record belongs to one account and is protected at the database, not just on the screen.'],
            ].map(([Icon, title, body]) => {
              const I = Icon as typeof ListChecks
              return (
                <div key={title as string}>
                  <I size={18} strokeWidth={1.5} className="text-ink3" aria-hidden="true" />
                  <h2 className="mt-3 text-[17px]">{title as string}</h2>
                  <p className="mt-2 text-ink2">{body as string}</p>
                </div>
              )
            })}
          </div>
        </section>
      </main>
      <footer className="border-t border-line px-5 py-6 text-center text-[13px] text-ink3">TaskFlow AI</footer>
    </div>
  )
}
