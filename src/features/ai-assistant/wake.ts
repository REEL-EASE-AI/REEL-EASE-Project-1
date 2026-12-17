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

/** How many guesses the recogniser is asked for at each phrase. With music or noise about, the name is often the second guess. */
const ALTERNATIVES = 3
/** Did any one of the recogniser's guesses, taken as a whole, contain the name? Each guess is read on its own, so words from different guesses are never joined. */
function heardInAnyGuess(e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }, names: readonly string[]): boolean {
  let guesses = 1
  for (let i = e.resultIndex; i < e.results.length; i++) guesses = Math.max(guesses, e.results[i]!.length)
  for (let g = 0; g < guesses; g++) {
    let text = ''
    for (let i = e.resultIndex; i < e.results.length; i++) text += ` ${(e.results[i]![g] ?? e.results[i]![0]!).transcript}`
    if (heardAnyName(text, names)) return true
  }
  return false
}

/** After it hears the name once, it does not react again for this long (the same words arrive several times as they are recognised). */
const COOLDOWN_MS = 4000
/** Browsers end a listening session every minute or so; it is simply started again. After this many real errors in a row it gives up. */
const MAX_TROUBLES = 5

/**
 * While `active`, listens through the microphone and calls `onHeard` when the name is said. Stops when not active.
 * `onBlocked` is called if the microphone is refused, so the switch can go back off instead of pretending.
 */
export function useWakeWord({ active, names, lang, onHeard, onSpeech, onBlocked }: {
  active: boolean
  /** The language to recognise, a tag such as "en-NG". Empty or absent: the browser's own. Takes effect the next time listening restarts (within about a minute). */
  lang?: string
  /** Every way the name may be written down, for example ORA and Aura. */
  names: readonly string[]
  onHeard: () => void
  /** Called whenever the recogniser picks up any words at all (not what they were): a sign that someone is talking. */
  onSpeech?: () => void
  onBlocked: () => void
}) {
  const latest = useRef({ names, lang, onHeard, onSpeech, onBlocked })
  latest.current = { names, lang, onHeard, onSpeech, onBlocked }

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
      rec.maxAlternatives = ALTERNATIVES
      rec.lang = latest.current.lang || (typeof navigator !== 'undefined' && navigator.language) || 'en-US'
      rec.onresult = (e) => {
        troubles = 0
        // The words themselves are never kept or shown anywhere: they are only checked for the name, and for whether anyone is talking.
        let said = ''
        for (let i = e.resultIndex; i < e.results.length; i++) said += ` ${e.results[i]![0]!.transcript}`
        if (said.trim()) latest.current.onSpeech?.()
        if (Date.now() - lastHeard < COOLDOWN_MS || !heardInAnyGuess(e, latest.current.names)) return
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
        later(troubles ? 2000 : 0) // at once: every moment between sessions is time in which the name would be missed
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
