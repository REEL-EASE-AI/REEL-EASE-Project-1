import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../app/AuthProvider'
import { DotWave } from '../../components/ui/DotWave'
import { Checkbox } from '../../components/ui/Checkbox'
import { Logo } from '../../components/ui/Logo'
import { useTermsAgreed } from '../../lib/termsConsent'
import { TermsDocument } from './TermsDocument'

/** Public, so the Terms can be read before an account exists. */
export function TermsPage() {
  const { user } = useAuth()
  const [agreed, setAgreed] = useTermsAgreed()
  const nav = useNavigate()
  const first = useLocation().key === 'default' // opened straight from the address bar: there is no page before it in this visit
  const back = () => (first ? nav('/') : nav(-1))
  return (
    <div className="isolate min-h-app px-5 py-6 sm:px-10">
      <DotWave />
      <Link to="/" aria-label="Taskflo home"><Logo /></Link>
      {/* Back to the page the Terms were opened from (the sign-up form, the home page), or to the home page when there is none. */}
      <button type="button" onClick={back} className="mt-3 block text-[14px] font-medium text-accent hover:underline">Back</button>
      <main className="mx-auto w-full max-w-[720px] py-10">
        <h1 className="text-[34px] font-semibold leading-[1.15]">Terms of Service</h1>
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
