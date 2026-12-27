import { hold, release } from './loading'
import { networkReachable, untilNetwork } from './offline'

/**
 * When the network is not working, the loading screen goes up at once and stays for this long. If it has not come back by then, the 404 page
 * takes its place (see ConnectionLost). It is the same whether the page was refreshed or the network went while it was open.
 *
 * That is for a bad network: the device says it is connected, but the site cannot be reached. A device that is disconnected (Wi-Fi off, cable
 * out, aeroplane mode) is not that: it is offline, and the loading screen stays with "You're offline" under the picture, however long it takes.
 */
export const LOST_AFTER_MS = 7000

const CHECK_EVERY_MS = 15000 // how often an open page asks whether the network is still there (the browser's own "offline" is not always told)
const RECHECK_MS = 2000 // a "no" is asked again this much later, and believed only after PROBES of them, so a slow answer or two does not put the screen up
const PROBES = 3
const LOOP_GUARD_MS = 10000 // the page is not loaded again for the network more than once in this long
const HOLD = 'connection'
const RELOADED_KEY = 'taskflo.reloaded-for-network'

/**
 * ok: the network is there. waiting: it is not working, the loading screen is up and counting. lost: seven seconds, the 404 page is up.
 * offline: the device is disconnected: the loading screen is up, says so, and does not count.
 */
export type Connection = 'ok' | 'waiting' | 'offline' | 'lost'

let phase: Connection = 'ok'
let episode = 0 // which loss this is, so that something that finishes late for an earlier one is ignored
let timer = 0
let checking = false
let wasLong = false // it has been seven seconds or more (offline or not), so when the network is back the page is loaded again, so it is whole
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

const disconnected = () => typeof navigator !== 'undefined' && navigator.onLine === false

/** Counts the seven seconds: a bad network has the 404 page then; a disconnected device just keeps its loading screen. */
function count(mine: number) {
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    if (episode !== mine) return
    wasLong = true
    if (phase === 'offline') return
    set('lost')
    release(HOLD)
  }, LOST_AFTER_MS)
}

/**
 * The network has gone: the loading screen goes up now. For a device that is disconnected (`offline`: the browser said so) it stays, saying
 * "You're offline". For a network that is not working, in LOST_AFTER_MS the 404 page replaces it, unless the network is back by then.
 * Told again, it only moves a count that is running, or the 404 page, over to offline if the device has since been disconnected.
 */
export function networkLost(offline = disconnected()) {
  if (phase === 'ok') {
    const mine = ++episode
    wasLong = false
    hold(HOLD, true)
    set(offline ? 'offline' : 'waiting')
    count(mine)
    void untilNetwork().then(() => { if (episode === mine) networkBack() })
    return
  }
  if (!offline || phase === 'offline') return
  hold(HOLD, true) // from the 404 page it is the loading screen again
  set('offline')
}

/** The browser says the device is connected again. If it was disconnected, it is a network that may not work yet: seven seconds to find out. */
function connectedAgain() {
  if (phase !== 'offline') return
  hold(HOLD, true)
  set('waiting')
  count(episode)
}

/**
 * The network is back. If it went while the page was open and came back within the seven seconds, the loading screen just lifts. If the 404
 * page had come up, or it was gone longer than that, or the page was opened with no network in the first place, the page is loaded again, so it
 * is whole.
 */
function networkBack() {
  window.clearTimeout(timer)
  episode++
  const mustReload = wasLong || phase === 'lost' || openedWithout
  release(HOLD)
  if (mustReload && loadAgain()) return
  openedWithout = false
  wasLong = false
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
    for (let asked = 0; asked < PROBES; asked++) {
      if (asked > 0) await new Promise<void>((done) => window.setTimeout(done, RECHECK_MS))
      if (phase !== 'ok') return
      if (await networkReachable()) return
    }
    networkLost()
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
  const offline = () => networkLost(true)
  const back = () => { if (visible()) void check() }
  window.addEventListener('offline', offline)
  window.addEventListener('online', connectedAgain)
  document.addEventListener('visibilitychange', back)
  const every = window.setInterval(back, CHECK_EVERY_MS)
  if (openedOffline) networkLost()
  return () => {
    window.removeEventListener('offline', offline)
    window.removeEventListener('online', connectedAgain)
    document.removeEventListener('visibilitychange', back)
    window.clearInterval(every)
    window.clearTimeout(timer)
    episode++
    checking = false
    openedWithout = false
    wasLong = false
    release(HOLD)
    set('ok')
  }
}
