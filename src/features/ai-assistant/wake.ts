import { useEffect, useRef, useSyncExternalStore } from 'react'
import { recognizerCtor, type Recognizer } from '../../lib/speech'
import { heardName } from '../../lib/wakeWord'

/**
 * Listening for the twin's name while nobody has opened it. It is OFF until the person turns it on in Settings, one device
 * at a time, because it uses the microphone (and the browser's own speech service, which may be online). Nothing that is
 * heard is kept or sent anywhere by TaskFlow: each piece of speech is only compared with the name and thrown away.
 */
export type WakeStatus = 'off' | 'listening' | 'blocked' | 'trouble'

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
export function useWakeWord({ active, name, onHeard, onBlocked }: {
  active: boolean
  name: string
  onHeard: () => void
  onBlocked: () => void
}) {
  const latest = useRef({ name, onHeard, onBlocked })
  latest.current = { name, onHeard, onBlocked }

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
        if (Date.now() - lastHeard < COOLDOWN_MS || !heardName(said, latest.current.name)) return
        lastHeard = Date.now()
        latest.current.onHeard()
      }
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
        setStatus('listening')
      } catch {
        troubles += 1
        if (troubles >= MAX_TROUBLES) { stopped = true; setStatus('trouble') } else later(2000)
      }
    }

    begin()
    return () => {
      stopped = true
      if (timer) clearTimeout(timer)
      if (rec) {
        rec.onresult = null
        rec.onerror = null
        rec.onend = null
        try { rec.abort() } catch { /* already stopped */ }
      }
    }
  }, [active])
}
