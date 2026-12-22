import { useEffect, useState, useSyncExternalStore } from 'react'
import { connectionPhase, subscribeConnection, tryAgain } from '../../lib/connection'
import { Button } from './Button'
import { NotFoundArt } from './NotFoundArt'

/**
 * The 404 page that takes the place of the loading screen when the network has not come back in seven seconds (see lib/connection.ts): the
 * same picture as a page that is not there, over the whole screen, with one button that asks the network again. It is over the app, which
 * stays where it was underneath (and out of reach of the keyboard and screen readers), so it is just lifted when the network returns, or the
 * page is loaded again. It is in the loading screen's own root, so nothing in the app can replace it.
 */
export function ConnectionLost() {
  const lost = useSyncExternalStore(subscribeConnection, connectionPhase) === 'lost'
  const [asking, setAsking] = useState(false)

  useEffect(() => {
    if (!lost) return
    const app = document.getElementById('root')
    app?.setAttribute('inert', '')
    app?.setAttribute('aria-hidden', 'true')
    return () => { app?.removeAttribute('inert'); app?.removeAttribute('aria-hidden') }
  }, [lost])

  if (!lost) return null
  return (
    // Above the loading screen (z-100), which something in the app may still be holding up underneath.
    <main className="fixed inset-0 z-[110] grid content-center justify-items-center gap-10 overflow-y-auto overscroll-contain bg-page px-5 py-10 text-center text-ink">
      <h1 className="sr-only">Page not found</h1>
      <p role="status" className="sr-only">There is no internet connection. Taskflo opens again when it is back.</p>
      <NotFoundArt />
      <Button variant="secondary" disabled={asking} aria-busy={asking}
        onClick={() => { setAsking(true); void tryAgain().finally(() => setAsking(false)) }}>
        Try again
      </Button>
    </main>
  )
}
