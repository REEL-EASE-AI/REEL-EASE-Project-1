import { useState } from 'react'
import { useAuth } from '../../app/AuthProvider'
import { Button } from '../../components/ui/Button'
import { Checkbox } from '../../components/ui/Checkbox'
import { Logo } from '../../components/ui/Logo'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { TERMS_UPDATED } from '../../lib/terms'
import { TermsDocument } from './TermsDocument'

/**
 * Shown instead of the app to anyone signed in who has not agreed to the current Terms:
 * accounts made with Google, GitHub or Discord, accounts from before the Terms, and everyone after the Terms change.
 */
export function AcceptTerms() {
  const { acceptTerms, logout } = useAuth()
  const [agreed, setAgreed] = useState(false)
  const accept = useAction()
  const leave = useAction()

  return (
    <div className="flex min-h-screen flex-col px-5 py-6 sm:px-10">
      <Logo />
      <main className="mx-auto flex w-full max-w-[720px] flex-1 flex-col justify-center py-8">
        <h1 className="text-[30px] font-semibold leading-[1.15]">Accept the Terms of Service</h1>
        <p className="meta mt-2">Last Updated: {TERMS_UPDATED}</p>
        <div role="region" aria-label="Terms of Service" tabIndex={0}
          className="mt-6 max-h-[46vh] overflow-y-auto rounded-panel border border-line bg-card p-5 sm:p-6">
          <TermsDocument />
        </div>
        <div className="mt-5 flex items-start gap-1 -ml-1.5">
          <Checkbox checked={agreed} onChange={setAgreed} label="I have read and agree to the Terms of Service" />
          <p className="pt-1 text-[14px] leading-6 text-ink2">I have read and agree to the Terms of Service</p>
        </div>
        {(accept.error || leave.error) && <div className="mt-3"><Notice tone="error">{accept.error ?? leave.error}</Notice></div>}
        <div className="mt-5 flex flex-wrap gap-3">
          <Button size="lg" disabled={!agreed || accept.busy || leave.busy} onClick={() => void accept.run(acceptTerms)}>
            {accept.busy ? 'Saving' : 'Agree and continue'}
          </Button>
          <Button variant="ghost" size="lg" disabled={accept.busy || leave.busy} onClick={() => void leave.run(logout)}>Decline and log out</Button>
        </div>
      </main>
    </div>
  )
}
