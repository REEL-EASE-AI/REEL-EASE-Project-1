import { MessageSquare } from '../ui/PixelIcons'
import { useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { useAction } from '../../hooks/useAction'
import { cn } from '../../lib/cn'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { Notice } from '../ui/Notice'

export const FEEDBACK_MAX = 2000

/** Where the person was, without ids: "/app/tasks/4f1c…" is sent as "/app/tasks". */
export const pageOf = (pathname: string) => pathname.split('/').slice(0, 3).join('/')

/**
 * A way to tell the team what would make Taskflo better. It sits in front of the search box. The message is sent with the account
 * and the page it was sent from, and is shown as sent only once it has been stored; in demo mode, which has no server to send it to,
 * it says that nobody will receive it.
 */
export function FeedbackButton({ compact }: { compact?: boolean }) {
  const { mode } = useAuth()
  const { sendFeedback } = useStore()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [thanks, setThanks] = useState(false)
  const send = useAction()
  const demo = mode === 'demo'

  const close = () => { setOpen(false); setThanks(false); setMessage(''); send.clear() }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!message.trim()) return
    const ok = await send.run(async () => { await sendFeedback(message.trim(), pageOf(pathname)); return true })
    if (ok) { setThanks(true); setMessage('') }
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Feedback" aria-haspopup="dialog"
        className={cn('inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-control text-[14px] text-ink2 transition-colors duration-150 ease-calm hover:bg-raised hover:text-ink', compact ? 'w-9' : 'px-3')}>
        {compact ? <MessageSquare size={16} strokeWidth={1.5} aria-hidden="true" /> : 'Feedback'}
      </button>

      {/* On the page itself, not where the button is: that is the top bar's glass, and a card fixed to the screen from inside glass is fixed to the bar. The form goes with it, so its button still sends it. */}
      {open && createPortal(
        <form onSubmit={(e) => void submit(e)} noValidate>
          <Dialog title="Send feedback" onClose={close}
            footer={thanks
              ? <Button onClick={close}>Close</Button>
              : <><Button variant="secondary" onClick={close}>Cancel</Button><Button type="submit" disabled={send.busy || !message.trim()}>Send feedback</Button></>}>
            {thanks ? (
              <p role="status" className="text-[14px] leading-6">
                Thank you.{' '}
                {demo ? 'It is saved in this browser. This is demo mode, so nobody receives it.' : 'Your feedback was sent to the Taskflo team.'}
              </p>
            ) : (
              <div className="space-y-3">
                <label htmlFor="feedback-text" className="label block">What would make Taskflo better, or what went wrong?</label>
                <textarea id="feedback-text" data-autofocus value={message} maxLength={FEEDBACK_MAX} rows={6}
                  onChange={(e) => { setMessage(e.target.value); send.clear() }}
                  className="w-full resize-y rounded-control border border-line bg-card px-3 py-2.5 text-[14px] leading-6 text-ink placeholder:text-ink3 transition-colors duration-150 ease-calm hover:border-ink/25" />
                <p className="meta">
                  {demo ? 'Demo mode: this stays in this browser and nobody receives it.' : 'Sent with your account and the page you are on.'}
                </p>
                {send.error && <Notice tone="error">{send.error}</Notice>}
              </div>
            )}
          </Dialog>
        </form>,
        document.body,
      )}
    </>
  )
}
