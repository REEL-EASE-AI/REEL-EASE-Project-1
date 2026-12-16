import { Link } from 'react-router-dom'
import { Logo } from '../../components/ui/Logo'
import { TERMS_UPDATED } from '../../lib/terms'
import { TermsDocument } from './TermsDocument'
import { TERMS_DETAILS, TERMS_EYEBROW } from './termsContent'

/** Public, so the Terms can be read before an account exists. */
export function TermsPage() {
  const details: Array<[string, string]> = [...TERMS_DETAILS, ['Last Updated', TERMS_UPDATED]]
  return (
    <div className="min-h-screen px-5 py-6 sm:px-10">
      <Link to="/" aria-label="TaskFlow AI home"><Logo /></Link>
      <main className="mx-auto w-full max-w-[720px] py-10">
        <p className="text-[12px] font-semibold uppercase tracking-wider text-accent">{TERMS_EYEBROW}</p>
        <h1 className="mt-3 text-[34px] font-semibold leading-[1.15]">Terms of Service</h1>
        <dl className="mt-6 grid gap-x-8 gap-y-4 rounded-panel border border-line bg-card p-5 sm:grid-cols-2">
          {details.map(([k, v]) => (
            <div key={k}>
              <dt className="label">{k}</dt>
              <dd className="mt-0.5 text-[15px]">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-8"><TermsDocument /></div>
      </main>
    </div>
  )
}
