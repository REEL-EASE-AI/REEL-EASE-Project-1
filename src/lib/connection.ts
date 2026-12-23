import { hold, release } from './loading'
import { networkReachable, untilNetwork } from './offline'

/**
 * When the network is gone, the loading screen goes up at once and stays for this long. If the network has not come back by then, the 404 page
 * takes its place (see ConnectionLost). It is the same whether the page was refreshed with no network or the network went while it was open.
 */
export const LOST_AFTER_MS = 7000

const CHECK_EVERY_MS = 15000 // how often an open page asks whether the network is still there (the browser's own "offline" is not always told)
const RECHECK_MS = 2000 // a "no" is asked once more this much later before it is believed, so one slow answer does not put the screen up
const LOOP_GUARD_MS = 10000 // the page is not loaded again for the network more than once in this long
const HOLD = 'connection'
const RELOADED_KEY = 'taskflo.reloaded-for-network'

/** ok: the network is there. waiting: it has gone, the loading screen is up and counting. lost: seven seconds, the 404 page is up. */
export type Connection = 'ok' | 'waiting' | 'lost'

let phase: Connection = 'ok'
let episode = 0 // which loss this is, so that something that finishes late for an earlier one is ignored
let timer = 0
let checking = false
let openedWithout = false // the page was opened with no network, so what it loaded the first time is not to be trusted
let reload: () => void = () => window.location.reload()
const listeners = new Set<() => void>()

const set = (next: Connection) => {
  if (next === phase) return
  phase = next
  listeners.forEach((l) => l())
}
export const subscribeConnection = (cb: () => void) => { listeners.add(cb); return () => void listeners.delete(cb) }
export const connectionPhase = (): Connection => phase

/** The network has gone: the loading screen goes up now, and in LOST_AFTER_MS the 404 page replaces it, unless the network is back by then. */
export function networkLost() {
  if (phase !== 'ok') return
  const mine = ++episode
  set('waiting')
  hold(HOLD, true)
  timer = window.setTimeout(() => {
    if (episode !== mine) return
    set('lost')
    release(HOLD)
  }, LOST_AFTER_MS)
  void untilNetwork().then(() => { if (episode === mine) networkBack() })
}

/**
 * The network is back. If it went while the page was open and came back within the seven seconds, the loading screen just lifts. If the 404
 * page had come up, or the page was opened with no network in the first place, the page is loaded again, so it is whole.
 */
function networkBack() {
  window.clearTimeout(timer)
  episode++
  const mustReload = phase === 'lost' || openedWithout
  release(HOLD)
  if (mustReload && loadAgain()) return
  openedWithout = false
  set('ok')
}

/** Loads the page again, unless it was loaded again for this a moment ago (a network that comes and goes must not make the page reload in a loop). */
function loadAgain(): boolean {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_KEY) ?? 0) < LOOP_GUARD_MS) return false
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()))
  } catch { /* no storage: it is just loaded again */ }
  reload()
  return true
}

/**
 * The one button on the 404 page: loads the page again, whether or not the network is back (the person pressed it, so the loop guard does not
 * apply). With the network there the page opens as usual; without it, it opens with the loading screen and the seven seconds start again.
 */
export function tryAgain() {
  reload()
}

async function check() {
  if (phase !== 'ok' || checking) return
  checking = true
  try {
    if (await networkReachable()) return
    await new Promise<void>((done) => window.setTimeout(done, RECHECK_MS))
    if (phase === 'ok' && !(await networkReachable())) networkLost()
  } finally {
    checking = false
  }
}

/**
 * Watches the network for as long as the page is open: the browser saying it is offline, and, because that is not always told (a phone on a
 * network with no data says it is online), a small question to the site itself every few seconds while the page is in front. With
 * `openedOffline` the loss has already happened, and counting starts at once. Returns a function that stops it and puts everything back.
 */
export function watchNetwork(openedOffline: boolean, options: { reload?: () => void } = {}): () => void {
  reload = options.reload ?? (() => window.location.reload())
  openedWithout = openedOffline
  const visible = () => document.visibilityState === 'visible'
  const offline = () => networkLost()
  const back = () => { if (visible()) void check() }
  window.addEventListener('offline', offline)
  document.addEventListener('visibilitychange', back)
  const every = window.setInterval(back, CHECK_EVERY_MS)
  if (openedOffline) networkLost()
  return () => {
    window.removeEventListener('offline', offline)
    document.removeEventListener('visibilitychange', back)
    window.clearInterval(every)
    window.clearTimeout(timer)
    episode++
    checking = false
    openedWithout = false
    release(HOLD)
    set('ok')
  }
}
