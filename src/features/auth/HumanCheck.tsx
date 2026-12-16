import { Check, LoaderCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../app/AuthProvider'
import { Notice } from '../../components/ui/Notice'
import { cn } from '../../lib/cn'
import { issueDemoHumanToken } from '../../services/demoService'

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined

interface Turnstile {
  render(el: HTMLElement, options: Record<string, unknown>): string
  remove(id: string): void
}
declare global { interface Window { turnstile?: Turnstile } }

let loading: Promise<void> | null = null
function loadTurnstile(): Promise<void> {
  if (window.turnstile) return Promise.resolve()
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => { loading = null; s.remove(); reject(new Error('Could not load the robot check')) }
    document.head.appendChild(s)
  })
  return loading
}

/** The real thing, used online: Cloudflare Turnstile. The token it hands back is checked on the server. */
function TurnstileCheck({ siteKey, onToken }: { siteKey: string; onToken: (token: string) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const callback = useRef(onToken)
  callback.current = onToken

  useEffect(() => {
    let id: string | undefined
    let live = true
    loadTurnstile().then(() => {
      if (!live || !box.current || !window.turnstile) return
      id = window.turnstile.render(box.current, {
        sitekey: siteKey,
        theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
        callback: (token: string) => callback.current(token),
        'error-callback': () => setFailed('The robot check could not run. Check your connection and try again'),
      })
    }).catch(() => live && setFailed('The robot check could not load. Check your connection and try again'))
    return () => { live = false; if (id && window.turnstile) window.turnstile.remove(id) }
  }, [siteKey])

  return (
    <div>
      <div ref={box} className="flex min-h-[65px] justify-center" />
      {failed && <div className="mt-3"><Notice tone="error">{failed}</Notice></div>}
    </div>
  )
}

/** Demo mode only. There is no server to check a robot test here, so this is a stand-in, and it says so. */
function DemoCheck({ onToken }: { onToken: (token: string) => void }) {
  const [state, setState] = useState<'idle' | 'checking' | 'done'>('idle')
  const timer = useRef<number>()
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const start = () => {
    if (state !== 'idle') return
    setState('checking')
    timer.current = window.setTimeout(() => { setState('done'); onToken(issueDemoHumanToken()) }, 900)
  }

  return (
    <button type="button" role="checkbox" aria-checked={state === 'done'} onClick={start} disabled={state !== 'idle'}
      className="flex h-[65px] w-full items-center gap-3 rounded-control border border-line bg-raised px-4 text-left disabled:cursor-default">
      <span className={cn('grid h-7 w-7 shrink-0 place-items-center rounded-[6px] border bg-card transition-colors duration-150 ease-calm',
        state === 'done' ? 'border-accent bg-accent' : 'border-ink/30')}>
        {state === 'checking' && <LoaderCircle size={16} className="animate-spin text-ink3" aria-hidden="true" />}
        {state === 'done' && <Check size={16} strokeWidth={3} className="text-white" aria-hidden="true" />}
      </span>
      <span className="flex-1 text-[15px] font-medium">{state === 'done' ? 'Verified' : state === 'checking' ? 'Checking' : 'I am not a robot'}</span>
      <span className="text-[11px] text-ink3">Demo check</span>
    </button>
  )
}

/**
 * The "not a robot" test. Calls onToken once the person passes. Online that is Cloudflare Turnstile;
 * in demo mode it is a local stand-in. If the online check has not been set up, it refuses rather than let anyone through.
 */
export function HumanCheck({ onToken }: { onToken: (token: string) => void }) {
  const { mode } = useAuth()
  if (mode === 'demo') return <DemoCheck onToken={onToken} />
  if (!SITE_KEY) return <Notice tone="error">The robot check is not set up for this site yet, so accounts cannot be confirmed. Add the Turnstile site key to the settings and rebuild</Notice>
  return <TurnstileCheck siteKey={SITE_KEY} onToken={onToken} />
}
