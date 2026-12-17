import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../app/AuthProvider'
import { Notice } from '../../components/ui/Notice'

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

/**
 * The "not a robot" test of the online version: Cloudflare Turnstile. Calls onToken once the person passes.
 * Demo mode has no server that could check a test, so it has none and never shows this. If the online check has not been
 * set up, it refuses rather than let anyone through.
 */
export function HumanCheck({ onToken }: { onToken: (token: string) => void }) {
  const { mode } = useAuth()
  if (mode === 'demo') return null
  if (!SITE_KEY) return <Notice tone="error">The robot check is not set up for this site yet, so accounts cannot be confirmed. Add the Turnstile site key to the settings and rebuild</Notice>
  return <TurnstileCheck siteKey={SITE_KEY} onToken={onToken} />
}
