import { useEffect, useRef, useSyncExternalStore } from 'react'
import { recognizerCtor, type Recognizer } from '../../lib/speech'
import { heardAnyName } from '../../lib/wakeWord'

/**
 * Listening for the twin's name while nobody has opened it. It is OFF until the person turns it on in Settings, one device
 * at a time, because it uses the microphone (and the browser's own speech service, which may be online). Nothing that is
 * heard is kept or sent anywhere by TaskFlow: each piece of speech is only compared with the name and thrown away.
 */
/**
 * `starting` is the time between asking the browser to listen and it saying the microphone is on (a permission prompt may be
 * waiting). `listening` is only said once the browser confirms audio is being captured. `paused` is switched on but not
 * listening for now (the chat is open, or this tab is in the background).
 */
export type WakeStatus = 'off' | 'starting' | 'listening' | 'paused' | 'blocked' | 'trouble'

const keyFor = (userId: string) => `taskflow.wake.${userId}`
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (cb: () => void) => { listeners.add(cb); return () => void listeners.delete(cb) }

let status: WakeStatus = 'off'
function setStatus(next: WakeStatus) {
  if (next === status) return
  status = next
  emit()
}

export const wakeSupported = () => recognizerCtor() !== null

// What was last heard, kept only while something on screen (the Settings switch) is showing it, so that nothing the
// microphone picks up is held in memory when nobody is looking at it.
let heardText = ''
let watchers = 0
/** The last words picked up, for the Settings switch to show, so a recognition problem can be seen. Empty when nothing is watching. */
export function useWakeHeard(): string {
  useEffect(() => {
    watchers += 1
    return () => {
      watchers -= 1
      if (watchers === 0 && heardText) { heardText = ''; emit() }
    }
  }, [])
  return useSyncExternalStore(subscribe, () => heardText)
}

export function readWakeOn(userId: string | undefined): boolean {
  try {
    return Boolean(userId) && localStorage.getItem(keyFor(userId!)) === 'on'
  } catch {
    return false
  }
}

export function setWakeOn(userId: string, on: boolean) {
  try {
    if (on) localStorage.setItem(keyFor(userId), 'on')
    else localStorage.removeItem(keyFor(userId))
  } catch { /* private mode: it just will not be remembered */ }
  status = 'off' // a fresh start either way; the listener says what happened next
  emit()
}

/** Whether this person asked for it on this device, and a way to change that. */
export function useWakeOn(userId: string | undefined) {
  const on = useSyncExternalStore(subscribe, () => readWakeOn(userId))
  return [on, (next: boolean) => { if (userId) setWakeOn(userId, next) }] as const
}

export const useWakeStatus = () => useSyncExternalStore(subscribe, () => status)

/** After it hears the name once, it does not react again for this long (the same words arrive several times as they are recognised). */
const COOLDOWN_MS = 4000
/** Browsers end a listening session every minute or so; it is simply started again. After this many real errors in a row it gives up. */
const MAX_TROUBLES = 5

/**
 * While `active`, listens through the microphone and calls `onHeard` when the name is said. Stops when not active.
 * `onBlocked` is called if the microphone is refused, so the switch can go back off instead of pretending.
 */
export function useWakeWord({ active, names, onHeard, onBlocked }: {
  active: boolean
  /** Every way the name may be written down, for example ORA and Aura. */
  names: readonly string[]
  onHeard: () => void
  onBlocked: () => void
}) {
  const latest = useRef({ names, onHeard, onBlocked })
  latest.current = { names, onHeard, onBlocked }

  useEffect(() => {
    if (!active) return
    const Ctor = recognizerCtor()
    if (!Ctor) return
    let stopped = false
    let troubles = 0
    let lastHeard = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    let rec: Recognizer | null = null

    const later = (ms: number) => { timer = setTimeout(begin, ms) }

    function begin() {
      if (stopped) return
      rec = new Ctor!()
      rec.continuous = true
      rec.interimResults = true
      rec.lang = typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en-US'
      rec.onresult = (e) => {
        troubles = 0
        let said = ''
        for (let i = e.resultIndex; i < e.results.length; i++) said += ` ${e.results[i][0].transcript}`
        if (watchers > 0 && said.trim()) { heardText = said.trim().slice(-120); emit() }
        if (Date.now() - lastHeard < COOLDOWN_MS || !heardAnyName(said, latest.current.names)) return
        lastHeard = Date.now()
        latest.current.onHeard()
      }
      rec.onaudiostart = () => setStatus('listening')
      rec.onerror = (e) => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
          stopped = true
          latest.current.onBlocked()
          setStatus('blocked')
        } else if (e.error !== 'no-speech' && e.error !== 'aborted') {
          troubles += 1
        }
      }
      rec.onend = () => {
        if (stopped) return
        if (troubles >= MAX_TROUBLES) { stopped = true; setStatus('trouble'); return }
        later(troubles ? 2000 : 250)
      }
      try {
        rec.start()
      } catch {
        troubles += 1
        if (troubles >= MAX_TROUBLES) { stopped = true; setStatus('trouble') } else later(2000)
      }
    }

    setStatus('starting') // until the browser says the microphone is on
    begin()
    return () => {
      stopped = true
      if (timer) clearTimeout(timer)
      if (rec) {
        rec.onresult = null
        rec.onerror = null
        rec.onend = null
        rec.onaudiostart = null
        try { rec.abort() } catch { /* already stopped */ }
      }
      if (status === 'listening' || status === 'starting') setStatus('paused')
    }
  }, [active])
}
