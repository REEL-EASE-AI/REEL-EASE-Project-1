import { LoaderCircle, X } from '../../components/ui/PixelIcons'
import { ArrowRight } from '../../components/ui/DotArrows'
import { useEffect, useId, useRef, useState } from 'react'
import { useAuth } from '../../app/AuthProvider'
import { CodeInput, type CodeState } from '../../components/ui/CodeInput'
import { useVisibleArea } from '../../hooks/useVisibleArea'
import { cn } from '../../lib/cn'
import { peekDemoCode } from '../../services/demoService'
import { CODE_LENGTH, ServiceError } from '../../services/types'
import { HumanCheck } from './HumanCheck'

/** The stages of the panel, in the order a successful sign-up passes through them. */
type Phase = 'typing' | 'checking' | 'accepted' | 'merge' | 'seal' | 'done'

/**
 * How long each stage of the finish is held. People who have asked for less motion (and the test browser, which
 * has no motion setting) get the same stages without the waiting.
 */
function timing() {
  const calm = typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches
  return calm
    ? { check: 250, wrong: 150, accepted: 200, merge: 0, seal: 0 }
    : { check: 1700, wrong: 650, accepted: 750, merge: 560, seal: 560 }
}
const pause = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, Math.max(0, ms)))

/** A short pop-in, then the check draws and a ring spreads out from the seal. */
function Seal({ done }: { done: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden="true">
      <div className="otp-seal relative grid h-14 w-14 place-items-center rounded-2xl bg-accent">
        {done && <span className="otp-ripple absolute inset-0 rounded-2xl border border-accent" />}
        {done
          ? <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path className="otp-check" d="M5 12.5l4.5 4.5L19 7.5" /></svg>
          : <span className="h-1.5 w-1.5 rounded-full bg-white" />}
      </div>
    </div>
  )
}

/**
 * The panel that stands between sign-up and the app. Nobody is let in until all of it has passed:
 *   1. type the 6-digit code that was emailed to them
 *   2. once all six digits are in, pass the "not a robot" test (online only; demo mode has no server to run one)
 *   3. the code and the test result are checked together, with a short animation: a beam runs round the digits,
 *      they turn green and slide together into one seal, the seal shows a check, and "Continue" opens up
 * What it shows at each stage is what is really happening. The result is never shown before it is known; the only
 * thing added is a minimum time on "Checking" so that stage can be seen.
 * Also used from the log-in page, for someone who signed up earlier and never entered their code.
 */
export function ConfirmEmailDialog({ email, onClose, onDone }: { email: string; onClose: () => void; onDone: () => void }) {
  const { confirmEmail, resendCode, holdRedirect, mode } = useAuth()
  const [phase, setPhase] = useState<Phase>('typing')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [wrong, setWrong] = useState(false)
  const [resending, setResending] = useState(false)
  const [wait, setWait] = useState(0)
  const [checkKey, setCheckKey] = useState(0)
  const [demoCode, setDemoCode] = useState(() => (mode === 'demo' ? peekDemoCode(email) : null))
  const alive = useRef(true)
  const input = useRef<HTMLInputElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const titleId = useId()

  const done = phase === 'done'
  const working = phase !== 'typing' && !done
  // Only the online version has a robot check. In demo mode the sixth digit goes straight to checking the code.
  const needsRobot = mode !== 'demo' && phase === 'typing' && code.length === CODE_LENGTH && !wrong
  const rowState: CodeState = phase === 'checking' ? 'checking' : phase === 'accepted' ? 'ok' : phase === 'merge' || phase === 'seal' || done ? 'merge' : 'idle'

  useEffect(() => {
    alive.current = true
    input.current?.focus()
    return () => { alive.current = false; holdRedirect(false) }
  }, [holdRedirect])

  // Escape leaves the panel, but only while nothing is being checked.
  useEffect(() => {
    if (phase !== 'typing') return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [phase, onClose])

  useEffect(() => { if (done) next.current?.focus() }, [done])

  // After a code is sent, a new one cannot be asked for straight away.
  useEffect(() => {
    if (wait <= 0) return
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000)
    return () => window.clearTimeout(t)
  }, [wait])

  const run = async (token: string, digits = code) => {
    const t = timing()
    const started = Date.now()
    setError(null)
    setNote(null)
    setPhase('checking')
    holdRedirect(true) // signing in will not move the page on until the panel has finished
    try {
      await confirmEmail(email, digits, token)
      await pause(t.check - (Date.now() - started))
      if (!alive.current) return
      setPhase('accepted')
      await pause(t.accepted)
      if (!alive.current) return
      setPhase('merge')
      await pause(t.merge)
      if (!alive.current) return
      setPhase('seal')
      await pause(t.seal)
      if (!alive.current) return
      setPhase('done')
    } catch (e) {
      holdRedirect(false)
      await pause(t.check / 2 - (Date.now() - started))
      if (!alive.current) return
      const why = e instanceof ServiceError ? e.code : undefined
      setError(e instanceof Error ? e.message : 'Could not confirm your email')
      setPhase('typing')
      setCheckKey((k) => k + 1) // the robot test starts again: a test result can be used once
      if (why === 'invalid_code') {
        setWrong(true) // the digits shake in red, then clear
        await pause(t.wrong)
        if (!alive.current) return
        setWrong(false)
        setCode('')
        input.current?.focus()
      }
    }
  }

  const resend = async () => {
    setError(null)
    setNote(null)
    setResending(true)
    try {
      await resendCode(email)
      setCode('')
      setCheckKey((k) => k + 1)
      setNote('A new code is on its way')
      setWait(mode === 'demo' ? 3 : 60)
      if (mode === 'demo') setDemoCode(peekDemoCode(email))
      input.current?.focus()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send a new code')
    } finally {
      setResending(false)
    }
  }

  const proceed = () => { onDone(); holdRedirect(false) }
  const area = useVisibleArea()

  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-scrim sm:place-items-center sm:p-4" style={area}
      onMouseDown={(e) => e.target === e.currentTarget && phase === 'typing' && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId}
        className="dialog-card rail-scroll relative w-full max-w-[400px] animate-rise overflow-y-auto rounded-t-panel bg-card px-6 pb-6 pt-7 text-center shadow-float sm:rounded-panel">
        {phase === 'typing' && (
          <button type="button" onClick={onClose} aria-label="Close"
            className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full text-ink3 transition-colors duration-150 ease-calm hover:bg-raised hover:text-ink">
            <X className="x-turn" size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}

        <h2 id={titleId} key={done ? 'ok' : 'verify'} className="otp-fade text-[20px] font-semibold leading-7">
          {done ? 'Verified successfully' : 'Verify your account'}
        </h2>
        <p key={done ? 'ok-sub' : 'verify-sub'} className="otp-fade mt-1.5 text-[14px] leading-5 text-ink2">
          {done
            ? <>Your email is confirmed.<br />You can continue to your dashboard.</>
            : <>Enter the 6-digit code we sent to<span className="block break-words font-medium text-ink">{email}</span></>}
        </p>

        {mode === 'demo' && demoCode && !done && (
          <p className="mx-auto mt-3 w-fit rounded-control border border-line bg-raised px-3 py-2 text-[13px] text-ink2">
            Demo mode sends no email. Your code is <strong className="tabular-nums text-ink">{demoCode}</strong>
          </p>
        )}

        <div className="relative mt-5">
          <CodeInput inputRef={input} label="6-digit code" value={code} state={rowState} invalid={wrong}
            onChange={(c) => {
              setCode(c)
              setError(null)
              setNote(null)
              if (mode === 'demo' && phase === 'typing' && c.length === CODE_LENGTH) void run('', c)
            }} />
          {(phase === 'seal' || done) && <Seal done={done} />}
        </div>

        <div className={cn('grid transition-[grid-template-rows] duration-500 ease-calm', done ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]')}>
          <div className="overflow-hidden">
            <div className="mt-2 min-h-6 text-[13px]">
              {phase === 'checking' && <p role="status" key="c" className="otp-fade text-ink2">Checking your code…</p>}
              {(phase === 'accepted' || phase === 'merge' || phase === 'seal') && <p role="status" key="a" className="otp-fade text-[#1f9d55]">Code accepted</p>}
              {phase === 'typing' && error && <p role="alert" key="e" className="otp-fade text-danger">{error}</p>}
              {phase === 'typing' && !error && note && <p role="status" key="n" className="otp-fade text-accent">{note}</p>}
            </div>
          </div>
        </div>

        <div aria-hidden={!needsRobot}
          className={cn('grid transition-[grid-template-rows,opacity] duration-300 ease-calm', needsRobot ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
          <div className="overflow-hidden">
            <div className="pb-1 pt-2 text-left">{needsRobot && <HumanCheck key={checkKey} onToken={(token) => void run(token)} />}</div>
          </div>
        </div>

        <button ref={next} type="button" onClick={proceed} disabled={!done}
          className={cn('group inline-flex h-12 w-48 items-center justify-center gap-2 rounded-control text-[15px] font-semibold transition-[background-color,color,margin] duration-500 focus-visible:outline-none disabled:cursor-default',
            // Once verified there is no box left: a tiny arrow and the word, in capitals and brand blue. No underline.
            // Keyboard focus shows as the arrow stepping forward and the blue deepening.
            done ? 'mt-1 bg-transparent uppercase tracking-[0.1em] text-accent hover:text-accent-hover focus-visible:text-accent-hover'
              : cn('mt-4 text-white', working ? 'bg-accent' : code.length === CODE_LENGTH ? 'bg-accent/60' : 'bg-accent/40'))}>
          {working && <LoaderCircle size={16} strokeWidth={2} className="animate-spin" aria-hidden="true" />}
          {done && <ArrowRight size={13} strokeWidth={2.25} aria-hidden="true" className="transition-transform duration-150 ease-calm group-hover:translate-x-0.5 group-focus-visible:translate-x-0.5" />}
          {done ? 'Continue' : working ? 'Verifying…' : 'Verify'}
        </button>

        {!done && (
          <p className="mt-4 text-[13px] text-ink3">
            Didn&apos;t get it?{' '}
            <button type="button" onClick={() => void resend()} disabled={resending || working || wait > 0}
              className="font-medium text-accent hover:underline disabled:cursor-not-allowed disabled:text-ink3 disabled:no-underline">
              {wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
            </button>
          </p>
        )}
      </div>
    </div>
  )
}
