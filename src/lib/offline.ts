/** A small picture of this site's own, fetched to find out whether the network is there. */
const PROBE = '/favicon-32.png'
const POLL_MS = 2500
const PROBE_TIMEOUT_MS = 4000

type Flagged = { __taskfloOffline?: boolean }

/**
 * Whether the page was opened with no network: either the browser says so, or the offline worker (public/sw.js) had to serve its kept copy of
 * the page and put a flag in it. (`navigator.onLine` alone is not enough: a phone joined to a network with no data still says it is online.)
 */
export const openedOffline = (): boolean => (window as unknown as Flagged).__taskfloOffline === true || navigator.onLine === false

/**
 * Asks this site for its own small picture, straight from the network (the worker lets a request marked like this through untouched).
 * When the browser says it has no connection at all (Wi-Fi off, cable out, aeroplane mode) the answer is no without asking: the site's own
 * address can still answer from the same computer (the development server does), and that is not the network being back.
 */
export async function networkReachable(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false
  const stop = new AbortController()
  const timer = window.setTimeout(() => stop.abort(), PROBE_TIMEOUT_MS)
  try {
    const res = await fetch(`${PROBE}?taskflo-probe=${Date.now()}`, { cache: 'no-store', signal: stop.signal })
    return res.ok
  } catch {
    return false
  } finally {
    window.clearTimeout(timer)
  }
}

/** Resolves once the network is there: it asks again every few seconds, and at once when the browser says it is back. */
export function untilNetwork(): Promise<void> {
  return new Promise((resolve) => {
    let done = false
    let timer = 0
    const finish = () => {
      done = true
      window.clearTimeout(timer)
      window.removeEventListener('online', check)
      resolve()
    }
    async function check() {
      if (done) return
      if (await networkReachable()) finish()
      else if (!done) timer = window.setTimeout(check, POLL_MS)
    }
    window.addEventListener('online', check)
    void check()
  })
}

/**
 * Registers the offline worker, in the built app only (in development it would keep serving old files). Once the page has loaded it tells the
 * worker which of the site's files it used, so they are there for a refresh with no network.
 */
export function registerOfflineShell(): void {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        const send = () => {
          const urls = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => u.startsWith(window.location.origin))
          reg.active?.postMessage({ type: 'keep', urls })
        }
        send()
        window.setTimeout(send, 5000) // again, for what came in lower down the page
      })
      .catch(() => { /* no worker: the page just works as it always did */ })
  })
}
