import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import { recognizerCtor, type Recognizer } from '../../lib/speech'
import { afterName, heardAnyName } from '../../lib/wakeWord'
import { isSpeaking } from '../ora/voice'

/**
 * Listening for the twin's name while nobody has opened it. It is OFF until the person turns it on in Settings, one device
 * at a time, because it uses the microphone (and the browser's own speech service, which may be online). Nothing that is
 * heard is kept by Taskflo, and speech is thrown away once it has been compared with the name. The one exception is a request
 * said right after the name ("Aura, what is on today") or in the few seconds after the name was answered: that sentence, as
 * text, is handed on to be answered like a typed message. Audio is never recorded or sent by Taskflo.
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
export function useWakeWord({ active, names, lang, onHeard, onSpeech, onCommand, onNameOnly, onBlocked }: {
  active: boolean
  /** The language to recognise, a tag such as "en-NG". Empty or absent: the browser's own. Takes effect the next time listening restarts (within about a minute). */
  lang?: string
  /** Every way the name may be written down, for example ORA and Aura. */
  names: readonly string[]
  onHeard: () => void
  /** Called whenever the recogniser picks up any words at all (not what they were): a sign that someone is talking. */
  onSpeech?: () => void
  /** A finished sentence that asks for something: said after the name ("Aura, what is on today"), or soon after `listenForCommand`. Its words, as text. */
  onCommand?: (text: string) => void
  /** A finished sentence that was only the name. The caller answers it, then calls `listenForCommand` for what comes next. */
  onNameOnly?: () => void
  onBlocked: () => void
}) {
  const latest = useRef({ names, lang, onHeard, onSpeech, onCommand, onNameOnly, onBlocked })
  latest.current = { names, lang, onHeard, onSpeech, onCommand, onNameOnly, onBlocked }
  // Until this moment, the next finished sentence is a request even without the name. It lives out here so it survives the
  // listening being stopped and started again, which happens while ORA is speaking (it must not hear itself).
  const asking = useRef(0)
  const listenForCommand = useCallback((ms: number) => { asking.current = Date.now() + ms }, [])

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
        if (isSpeaking()) return // never take its own voice for the person's
        // The words themselves are never kept or shown anywhere: they are only checked for the name, and for whether anyone is talking.
        let said = ''
        for (let i = e.resultIndex; i < e.results.length; i++) said += ` ${e.results[i]![0]!.transcript}`
        if (said.trim()) latest.current.onSpeech?.()
        if (Date.now() - lastHeard >= COOLDOWN_MS && heardInAnyGuess(e, latest.current.names)) {
          lastHeard = Date.now()
          latest.current.onHeard()
        }
        // A sentence that is finished is acted on once, here: a request, or only the name.
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i]!
          if (!r.isFinal) continue
          const guesses = Array.from({ length: r.length }, (_, g) => r[g]!.transcript)
          const request = guesses.map((g) => afterName(g, latest.current.names)).find((x) => x !== null && x !== undefined)
          if (request !== undefined && request !== null) {
            asking.current = 0
            if (request.length >= 2) latest.current.onCommand?.(request)
            else latest.current.onNameOnly?.()
          } else if (Date.now() < asking.current) {
            asking.current = 0
            const text = (guesses[0] ?? '').trim()
            if (text.length >= 2) latest.current.onCommand?.(text)
          }
        }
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

  return { listenForCommand }
}
