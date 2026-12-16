import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../app/AuthProvider'
import { Button } from '../../components/ui/Button'
import { CodeInput } from '../../components/ui/CodeInput'
import { Dialog } from '../../components/ui/Dialog'
import { Notice } from '../../components/ui/Notice'
import { Spinner } from '../../components/ui/Spinner'
import { peekDemoCode } from '../../services/demoService'
import { CODE_LENGTH, ServiceError } from '../../services/types'
import { HumanCheck } from './HumanCheck'

/**
 * The panel that stands between sign-up and the app. Two steps, and nobody is let in until both pass:
 *   1. the 6-digit code that was emailed to them
 *   2. a "not a robot" test, after which the code and the test result are sent together
 * Also used from the log-in page, for someone who signed up earlier and never entered their code.
 */
export function ConfirmEmailDialog({ email, onClose, onDone }: { email: string; onClose: () => void; onDone: () => void }) {
  const { confirmEmail, resendCode, mode } = useAuth()
  const [step, setStep] = useState<'code' | 'human'>('code')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [resending, setResending] = useState(false)
  const [wait, setWait] = useState(0)
  const [checkKey, setCheckKey] = useState(0)
  const [demoCode, setDemoCode] = useState(() => (mode === 'demo' ? peekDemoCode(email) : null))
  const close = useCallback(onClose, [onClose])

  // After a code is sent, a new one cannot be asked for straight away.
  useEffect(() => {
    if (wait <= 0) return
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000)
    return () => window.clearTimeout(t)
  }, [wait])

  const resend = async () => {
    setError(null)
    setNote(null)
    setResending(true)
    try {
      await resendCode(email)
      setCode('')
      setNote('A new code is on its way')
      setWait(mode === 'demo' ? 3 : 60)
      if (mode === 'demo') setDemoCode(peekDemoCode(email))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send a new code')
    } finally {
      setResending(false)
    }
  }

  const toHuman = () => {
    if (code.length !== CODE_LENGTH) return
    setError(null)
    setNote(null)
    setStep('human')
  }

  const finish = async (token: string) => {
    setBusy(true)
    setError(null)
    try {
      await confirmEmail(email, code, token)
      onDone()
    } catch (e) {
      const why = e instanceof ServiceError ? e.code : undefined
      setError(e instanceof Error ? e.message : 'Could not confirm your email')
      if (why === 'human_check_failed') setCheckKey((k) => k + 1) // the test starts again
      else { setCode(''); setStep('code') } // a wrong or expired code: back to the code, with the reason shown
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog title={step === 'code' ? 'Confirm your email' : 'One last check'} onClose={close}
      footer={step === 'code' ? (
        <>
          <Button variant="ghost" onClick={close}>Use a different email</Button>
          <Button onClick={toHuman} disabled={code.length !== CODE_LENGTH}>Continue</Button>
        </>
      ) : (
        <Button variant="ghost" onClick={() => { setStep('code'); setError(null) }} disabled={busy}>Back</Button>
      )}>
      {step === 'code' ? (
        <form onSubmit={(e) => { e.preventDefault(); toHuman() }}>
          <p className="text-ink2">We sent a 6-digit code to <span className="break-words font-medium text-ink">{email}</span>. Enter it to finish creating your account.</p>
          {mode === 'demo' && demoCode && (
            <div className="mt-3"><Notice>Demo mode sends no email. Your code is <strong className="tabular-nums">{demoCode}</strong></Notice></div>
          )}
          <div className="mt-5">
            <CodeInput data-autofocus label="6-digit code" value={code} onChange={setCode} invalid={!!error} />
          </div>
          {error && <p role="alert" className="mt-3 text-center text-[13px] text-danger">{error}</p>}
          {note && !error && <p role="status" className="mt-3 text-center text-[13px] text-accent">{note}</p>}
          <div className="mt-4 text-center">
            <button type="button" onClick={() => void resend()} disabled={resending || wait > 0}
              className="text-[13px] font-medium text-accent hover:underline disabled:cursor-not-allowed disabled:text-ink3 disabled:no-underline">
              {wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
            </button>
          </div>
        </form>
      ) : (
        <div>
          <p className="text-ink2">Tick the box to show you are a person. Then you are in.</p>
          <div className="mt-4">
            {busy
              ? <div role="status" className="flex h-[65px] items-center justify-center gap-3 text-ink2"><Spinner />Signing you in</div>
              : <HumanCheck key={checkKey} onToken={(t) => void finish(t)} />}
          </div>
          {error && <p role="alert" className="mt-3 text-[13px] text-danger">{error}</p>}
        </div>
      )}
    </Dialog>
  )
}
