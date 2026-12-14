import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Logo } from '../../components/ui/Logo'

export function AuthLayout({ title, sub, children, footer }: { title: string; sub: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex flex-col px-5 py-6 sm:px-10">
        <Link to="/" aria-label="TaskFlow AI home"><Logo /></Link>
        <div className="mx-auto flex w-full max-w-[380px] flex-1 flex-col justify-center py-12">
          <h1 className="text-[34px] font-semibold leading-[1.15]">{title}</h1>
          <p className="mt-2 text-ink2">{sub}</p>
          <div className="mt-8">{children}</div>
          <p className="mt-6 text-[14px] text-ink2">{footer}</p>
        </div>
      </div>
      <aside aria-hidden="true" className="relative hidden overflow-hidden border-l border-line bg-raised lg:block">
        <div className="absolute inset-x-12 top-1/2 -translate-y-1/2">
          <NotebookSample />
        </div>
      </aside>
    </div>
  )
}

/** A static page from the notebook: ruled lines, a plan, a pen-stroke check. */
function NotebookSample() {
  const rows = [
    { t: '9:00', x: 'Pricing page copy', done: true },
    { t: '11:30', x: 'Send invoice to Marlow Studio', done: false },
    { t: '13:00', x: 'Dentist', done: false },
    { t: '15:30', x: 'Call Sandra about Friday', done: false },
  ]
  return (
    <div className="mx-auto max-w-[440px] rounded-panel border border-line bg-card p-8 shadow-float">
      <p className="meta">Thursday</p>
      <p className="mt-1 text-[22px] font-semibold leading-8">Four things today</p>
      <ul className="ruled mt-6">
        {rows.map((r) => (
          <li key={r.x} className="flex h-12 items-center gap-4">
            <span className="meta w-10">{r.t}</span>
            <span className={r.done ? 'text-ink3 line-through' : ''}>{r.x}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
