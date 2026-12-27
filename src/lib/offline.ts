/** A small picture of this site's own, fetched to find out whether the network is there. */
const PROBE = '/favicon-32.png'
const POLL_MS = 2500
const PROBE_TIMEOUT_MS = 6000 // a slow network answers a small picture late, which is not the same as no network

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

const BUILD = /\/assets\/index-[\w-]+\.js/
const RELOADED_FOR = 'taskflo.reloaded-for-build'

/** The main script of a build ("/assets/index-<hash>.js"): the hash is what changes when there is a new version of the app. */
export const buildOf = (text: string): string | null => text.match(BUILD)?.[0] ?? null

/**
 * Whether the site has a newer version than the one this page is running. It asks the network for the page, past the offline worker, and
 * compares main scripts. It says yes once for each new version: if the reload that follows brings back the same old page (a slow network
 * that was answered from the kept copy), the page does not reload again and again.
 */
export async function hasNewerVersion(): Promise<boolean> {
  const mine = [...document.scripts].map((s) => buildOf(s.src)).find(Boolean)
  if (!mine || openedOffline()) return false
  try {
    const res = await fetch(`/?taskflo-probe=${Date.now()}`, { cache: 'no-store' })
    const latest = res.ok ? buildOf(await res.text()) : null
    if (!latest || latest === mine) return false
    if (sessionStorage.getItem(RELOADED_FOR) === latest) return false
    sessionStorage.setItem(RELOADED_FOR, latest)
    return true
  } catch {
    return false
  }
}

/** Loads the page again when a newer version of the app is out: just after it opens, and when the person comes back to it after a minute away. */
function reloadWhenNewer(): void {
  const check = () => void hasNewerVersion().then((yes) => { if (yes) window.location.reload() })
  window.setTimeout(check, 2000)
  let away = 0
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') away = Date.now()
    else if (away && Date.now() - away > 60_000) check()
  })
}

/**
 * Registers the offline worker, in the built app only (in development it would keep serving old files). Once the page has loaded it tells the
 * worker which of the site's files it used, so they are there for a refresh with no network.
 */
export function registerOfflineShell(): void {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  window.addEventListener('load', () => {
    reloadWhenNewer()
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
