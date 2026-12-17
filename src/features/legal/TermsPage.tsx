import { Link } from 'react-router-dom'
import { useAuth } from '../../app/AuthProvider'
import { Checkbox } from '../../components/ui/Checkbox'
import { Logo } from '../../components/ui/Logo'
import { TERMS_UPDATED } from '../../lib/terms'
import { useTermsAgreed } from '../../lib/termsConsent'
import { TermsDocument } from './TermsDocument'
import { TERMS_DETAILS } from './termsContent'

/** Public, so the Terms can be read before an account exists. */
export function TermsPage() {
  const { user } = useAuth()
  const [agreed, setAgreed] = useTermsAgreed()
  const details: Array<[string, string]> = [...TERMS_DETAILS, ['Last Updated', TERMS_UPDATED]]
  return (
    <div className="min-h-screen px-5 py-6 sm:px-10">
      <Link to="/" aria-label="TaskFlow AI home"><Logo /></Link>
      <main className="mx-auto w-full max-w-[720px] py-10">
        <h1 className="text-[34px] font-semibold leading-[1.15]">Terms of Service</h1>
        <dl className="mt-6 grid gap-x-8 gap-y-4 rounded-panel border border-line bg-card p-5 sm:grid-cols-2">
          {details.map(([k, v]) => (
            <div key={k}>
              <dt className="label">{k}</dt>
              <dd className="mt-0.5 text-[15px]">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-8"><TermsDocument /></div>
        {/* For someone reading before signing up: ticking here ticks the box on the sign-up form too. */}
        {!user && (
          <div className="mt-10 flex items-center justify-center gap-1 border-t border-line pt-8">
            <Checkbox checked={agreed} onChange={setAgreed} label="I have read and agree to the Terms of Service" />
            <p className="text-[14px] leading-6 text-ink2">I have read and agree to the Terms of Service</p>
          </div>
        )}
      </main>
    </div>
  )
}
