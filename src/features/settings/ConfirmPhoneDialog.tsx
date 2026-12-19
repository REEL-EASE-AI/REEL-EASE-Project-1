import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { Button } from '../../components/ui/Button'
import { CodeInput } from '../../components/ui/CodeInput'
import { Dialog } from '../../components/ui/Dialog'
import { formatPhone } from '../../lib/phone'
import { peekPhoneCode } from '../../services/demoService'
import { CODE_LENGTH, ServiceError } from '../../services/types'

/**
 * Confirms a phone number before it is saved: a 6-digit code is emailed to the account's own address, and the number is saved only
 * when the right code is entered. Closing the dialog saves nothing. Demo mode has no mail, so it shows the code on screen and says so.
 */
export function ConfirmPhoneDialog({ phone, onClose, onDone }: { phone: string; onClose: () => void; onDone: () => void }) {
  const { user, mode, sendPhoneCode, confirmPhoneCode } = useAuth()
  const { saveSettings } = useStore()
  const [phase, setPhase] = useState<'sending' | 'ready' | 'checking'>('sending')
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  const [wrong, setWrong] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [wait, setWait] = useState(0)
  const [demoCode, setDemoCode] = useState<string | null>(null)
  const alive = useRef(true)
  const asked = useRef(false)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  const send = async (again: boolean) => {
    setPhase('sending')
    setError(null)
    setNote(null)
    try {
      await sendPhoneCode(phone)
      if (!alive.current) return
      setSent(true)
      setWait(mode === 'demo' ? 3 : 60)
      if (mode === 'demo' && user) setDemoCode(peekPhoneCode(user.id))
      if (again) { setCode(''); setNote('A new code is on its way') }
    } catch (e) {
      if (!alive.current) return
      setSent(false)
      setError(e instanceof Error ? e.message : 'Could not send a code. Try again')
    }
    setPhase('ready')
    input.current?.focus()
  }

  // The code goes out once, when the dialog opens.
  useEffect(() => {
    if (asked.current) return
    asked.current = true
    void send(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // After a code is sent, a new one cannot be asked for straight away.
  useEffect(() => {
    if (wait <= 0) return
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000)
    return () => window.clearTimeout(t)
  }, [wait])

  const verify = async (digits: string) => {
    setPhase('checking')
    setError(null)
    try {
      await confirmPhoneCode(phone, digits)
      await saveSettings({ phone }) // saved only now, once the code has been right
      if (!alive.current) return
      onDone()
    } catch (e) {
      if (!alive.current) return
      setPhase('ready')
      setError(e instanceof Error ? e.message : 'Could not check the code. Try again')
      if (e instanceof ServiceError && e.code === 'invalid_code') {
        setWrong(true) // the digits shake in red, then clear
        window.setTimeout(() => {
          if (!alive.current) return
          setWrong(false)
          setCode('')
          input.current?.focus()
        }, 650)
      }
    }
  }

  const email = user?.email ?? 'your email address'
  return (
    <Dialog title="Confirm your phone number" onClose={onClose} footer={<Button variant="secondary" onClick={onClose}>Cancel</Button>}>
      <div className="text-center">
        <p className="text-[14px] leading-5 text-ink2">
          {phase === 'sending' ? 'Sending a 6-digit code to ' : sent ? 'We sent a 6-digit code to ' : 'A 6-digit code is needed from '}
          <span className="block break-words font-medium text-ink">{email}</span>
          <span className="mt-1 block">to confirm <strong className="font-medium text-ink">{formatPhone(phone)}</strong></span>
        </p>

        {mode === 'demo' && demoCode && sent && (
          <p className="mx-auto mt-3 w-fit rounded-control border border-line bg-raised px-3 py-2 text-[13px] text-ink2">
            Demo mode sends no email. Your code is <strong className="tabular-nums text-ink">{demoCode}</strong>
          </p>
        )}

        <div className="mt-5">
          <CodeInput inputRef={input} label="6-digit code" value={code} data-autofocus state={phase === 'checking' ? 'checking' : 'idle'} invalid={wrong}
            onChange={(c) => {
              setCode(c)
              setError(null)
              setNote(null)
              if (c.length === CODE_LENGTH && phase === 'ready' && sent) void verify(c)
            }} />
        </div>

        <div className="mt-3 min-h-5 text-[13px]">
          {phase === 'checking' && <p role="status" className="text-ink2">Checking your code…</p>}
          {phase !== 'checking' && error && <p role="alert" className="text-danger">{error}</p>}
          {phase !== 'checking' && !error && note && <p role="status" className="text-accent">{note}</p>}
        </div>

        <p className="mt-3 text-[13px] text-ink3">
          Didn&apos;t get it?{' '}
          <button type="button" onClick={() => void send(true)} disabled={phase !== 'ready' || wait > 0}
            className="font-medium text-accent hover:underline disabled:cursor-not-allowed disabled:text-ink3 disabled:no-underline">
            {wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
          </button>
        </p>
      </div>
    </Dialog>
  )
}
