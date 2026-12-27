import { LoaderCircle, X } from '../../components/ui/PixelIcons'
import { ArrowRight } from '../../components/ui/DotArrows'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '../../app/AuthProvider'
import { Field } from '../../components/ui/Field'
import { useVisibleArea } from '../../hooks/useVisibleArea'
import { checkEmail } from '../../lib/validation'
import { peekDemoResetLink } from '../../services/demoService'

type Step = 'email' | 'sent'

/**
 * "Forgot password?" on the log-in page. Two steps in one panel:
 *   1. the email address
 *   2. "Check your email": a link was sent. Opening it takes the person to a page in the app where they choose a new password.
 * Someone with no account at that email sees exactly the same screens, so this cannot be used to find out who has one.
 */
export function ResetPasswordDialog({ initialEmail, onClose }: { initialEmail: string; onClose: () => void }) {
  const { requestPasswordReset, mode } = useAuth()
  const [step, setStep] = useState<Step>('email')
  const [email, setEmail] = useState(initialEmail)
  const [emailError, setEmailError] = useState<string | undefined>()
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [wait, setWait] = useState(0)
  const alive = useRef(true)
  const emailInput = useRef<HTMLInputElement>(null)
  const titleId = useId()

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  useEffect(() => { if (step === 'email') emailInput.current?.focus() }, [step])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  useEffect(() => {
    if (wait <= 0) return
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000)
    return () => window.clearTimeout(t)
  }, [wait])

  /** Asks for the link. `again` is for "send it again", which stays on the same screen and says so. */
  const send = async (target: string, again: boolean) => {
    setError(null)
    setNote(null)
    setBusy(true)
    try {
      await requestPasswordReset(target)
      if (!alive.current) return
      setWait(mode === 'demo' ? 3 : 60)
      if (again) setNote('Another link is on its way')
      else setStep('sent')
    } catch (err) {
      if (alive.current) setError(err instanceof Error ? err.message : 'Could not send the link')
    } finally {
      if (alive.current) setBusy(false)
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const em = checkEmail(email)
    setEmailError(em.error)
    if (!em.ok) return
    setEmail(em.value)
    void send(em.value, false)
  }

  // Demo mode has no mail server, so the "email" is shown here instead. Online, the link only ever arrives by email.
  const demoLink = mode === 'demo' && step === 'sent' ? peekDemoResetLink(email) : null

  const area = useVisibleArea()

  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-scrim sm:place-items-center sm:p-4" style={area}
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId}
        className="dialog-card rail-scroll relative w-full max-w-[400px] animate-rise overflow-y-auto rounded-t-panel bg-card px-6 pb-6 pt-7 text-center shadow-float sm:rounded-panel">
        {!busy && (
          <button type="button" onClick={onClose} aria-label="Close"
            className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full text-ink3 transition-colors duration-150 ease-calm hover:bg-raised hover:text-ink">
            <X className="x-turn" size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}

        {step === 'email' && (
          <form onSubmit={submit} noValidate>
            <h2 id={titleId} className="otp-fade text-[20px] font-semibold leading-7">Reset your password</h2>
            <p className="mt-1.5 text-[14px] leading-5 text-ink2">Enter your email and we will send you a link to choose a new password.</p>
            <div className="mt-5 text-left">
              <Field ref={emailInput} label="Email" type="email" autoComplete="email" value={email} error={emailError}
                onChange={(e) => { setEmail(e.target.value); setError(null) }} />
            </div>
            {error && <p role="alert" className="mt-3 text-[13px] text-danger">{error}</p>}
            <button type="submit" disabled={busy}
              className="mt-5 inline-flex h-12 w-48 items-center justify-center gap-2 rounded-control bg-accent text-[15px] font-semibold text-white transition-colors duration-150 ease-calm hover:bg-accent-hover disabled:bg-accent/50">
              {busy && <LoaderCircle size={16} strokeWidth={2} className="animate-spin" aria-hidden="true" />}
              {busy ? 'Sending' : 'Send reset link'}
            </button>
          </form>
        )}

        {step === 'sent' && (
          <div>
            <h2 id={titleId} className="otp-fade text-[20px] font-semibold leading-7">Check your email</h2>
            <p className="mt-1.5 text-[14px] leading-5 text-ink2">
              We sent a link to<span className="block break-words font-medium text-ink">{email}</span>Open it to choose a new password.
            </p>
            {mode === 'demo' && (
              <p className="mx-auto mt-3 w-fit max-w-full rounded-control border border-line bg-raised px-3 py-2 text-[13px] text-ink2">
                {demoLink
                  ? <>Demo mode sends no email. Open <a href={demoLink} className="font-medium text-accent hover:underline">your reset link</a> instead.</>
                  : 'Demo mode: there is no account with this email, so no link was made.'}
              </p>
            )}
            <div className="mt-2 min-h-5 text-[13px]">
              {error && <p role="alert" className="otp-fade text-danger">{error}</p>}
              {!error && note && <p role="status" className="otp-fade text-accent">{note}</p>}
            </div>
            <p className="mt-3 text-[13px] text-ink3">
              Didn&apos;t get it?{' '}
              <button type="button" onClick={() => void send(email, true)} disabled={busy || wait > 0}
                className="font-medium text-accent hover:underline disabled:cursor-not-allowed disabled:text-ink3 disabled:no-underline">
                {wait > 0 ? `Send it again in ${wait}s` : 'Send it again'}
              </button>
              {' · '}
              <button type="button" onClick={() => { setStep('email'); setError(null); setNote(null) }} disabled={busy}
                className="font-medium text-accent hover:underline disabled:cursor-not-allowed disabled:text-ink3">
                Use a different email
              </button>
            </p>
            <button type="button" onClick={onClose}
              className="group mt-5 inline-flex h-12 w-full items-center justify-center gap-2 text-[15px] font-semibold uppercase tracking-[0.1em] text-accent transition-colors duration-150 ease-calm hover:text-accent-hover focus-visible:text-accent-hover focus-visible:outline-none">
              <ArrowRight size={13} strokeWidth={2.25} aria-hidden="true" className="transition-transform duration-150 ease-calm group-hover:translate-x-0.5 group-focus-visible:translate-x-0.5" />
              Back to log in
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
