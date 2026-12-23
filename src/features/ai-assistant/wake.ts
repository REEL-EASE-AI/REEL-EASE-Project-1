import { useEffect, useRef, useSyncExternalStore } from 'react'
import { recognizerCtor, type Recognizer } from '../../lib/speech'
import { requestFrom } from '../../lib/wakeWord'
import { isSpeaking, lastSpeechEnd, lastSpokenText, speakable } from '../ora/voice'
import { ECHO_MS, ECHO_SHARE, QUESTION_ECHO_MS, askedQuestion, echoShare, isStopOnly, overItsVoice, plainWords, withoutEcho, worthTaking } from './conversation'
import { asksToUndo } from './undoIntent'

/**
 * Listening for the twin's name while nobody has opened it. It is OFF until the person turns it on in Settings, one device
 * at a time, because it uses the microphone (and the browser's own speech service, which may be online). Nothing that is
 * heard is kept by Taskflo, and speech is thrown away once it has been compared with the name. The one exception is a request
 * said with the name ("Aura, what is on today"), or, while the person is in conversation with it (see conversation.ts), the
 * sentences they say next: that sentence, as text, is handed on to be answered like a typed message. Audio is never recorded or
 * sent by Taskflo. In a conversation it keeps listening while ORA speaks, so it can be talked over (see overItsVoice).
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
  markWakeAsked(userId) // whoever has chosen, either way, is not asked
  status = 'off' // a fresh start either way; the listener says what happened next
  emit()
}

// The switch is kept per device and per web address, so a device that has never seen it starts with it off, and the person is asked once,
// in the dashboard, whether to turn it on. Having been asked (or having chosen in Settings) is kept the same way, and is never undone.
const askedKey = (userId: string) => `taskflow.wake.asked.${userId}`
function readWakeAsked(userId: string | undefined): boolean {
  if (!userId) return true
  try {
    return localStorage.getItem(askedKey(userId)) === '1'
  } catch {
    return true // nothing can be remembered here, so it must not ask again and again
  }
}
/** The person has been asked once, or has chosen in Settings. */
export function markWakeAsked(userId: string) {
  try { localStorage.setItem(askedKey(userId), '1') } catch { /* private mode: it will not ask at all (see readWakeAsked) */ }
  emit()
}
export const useWakeAsked = (userId: string | undefined) => useSyncExternalStore(subscribe, () => readWakeAsked(userId))

/** Whether this person asked for it on this device, and a way to change that. */
export function useWakeOn(userId: string | undefined) {
  const on = useSyncExternalStore(subscribe, () => readWakeOn(userId))
  return [on, (next: boolean) => { if (userId) setWakeOn(userId, next) }] as const
}

export const useWakeStatus = () => useSyncExternalStore(subscribe, () => status)

/** How many guesses the recogniser is asked for at each phrase. With music or noise about, the name is often the second guess. */
const ALTERNATIVES = 3
/** The recogniser's guesses at what it just heard, best first: each guess is every new result read at that rank, so words from different guesses are never joined. */
function guessTexts(e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }): string[] {
  let guesses = 1
  for (let i = e.resultIndex; i < e.results.length; i++) guesses = Math.max(guesses, e.results[i]!.length)
  return Array.from({ length: guesses }, (_, g) => {
    let text = ''
    for (let i = e.resultIndex; i < e.results.length; i++) text += ` ${(e.results[i]![g] ?? e.results[i]![0]!).transcript}`
    return text.trim()
  })
}

/** Did any one of the guesses, taken as a whole, call the twin by name? */
const heardInAnyGuess = (texts: readonly string[], names: readonly string[]) => texts.some((t) => requestFrom(t, names))

/** Talking over it by sound alone (no stop word, no name) is believed only this often: more cuts than this in the window and it is taken to be its own voice. */
const LOOP_CUTS = 3
const LOOP_WINDOW_MS = 20_000

/** After it hears the name once, it does not react again for this long (the same words arrive several times as they are recognised). */
const COOLDOWN_MS = 4000
/** A sentence that ends this soon after it was cut off began over its voice. */
const CUT_ECHO_MS = 20_000
/** Browsers end a listening session every minute or so; it is simply started again. After this many real errors in a row it gives up. */
const MAX_TROUBLES = 5

/**
 * While `active`, listens through the microphone and calls `onHeard` when the name is said. Stops when not active.
 * `onBlocked` is called if the microphone is refused, so the switch can go back off instead of pretending.
 */
export function useWakeWord({ active, names, lang, conversing = false, onHeard, onSpeech, onCommand, onNameOnly, onInterrupt, onBlocked }: {
  active: boolean
  /** The language to recognise, a tag such as "en-NG". Empty or absent: the browser's own. Takes effect the next time listening restarts (within about a minute). */
  lang?: string
  /** Every way the name may be written down, for example ORA and Aura. */
  names: readonly string[]
  onHeard: () => void
  /** Called whenever the recogniser picks up any words at all (not what they were): a sign that someone is talking. */
  onSpeech?: () => void
  /** While true, the person has called it and it is staying with them: a finished sentence that is a request is taken without the name. */
  conversing?: boolean
  /** A finished sentence that asks for something: said with the name ("Aura, what is on today"), or, while `conversing`, without it. Its words, as text, and whether the name was said. */
  onCommand?: (text: string, named: boolean) => void
  /** A finished sentence that was only the name, perhaps with a greeting ("hi" or "hello") that it should answer in kind. */
  onNameOnly?: (greeting: string) => void
  /** Someone is talking over it while it speaks (only in a conversation): the owner of the voice stops it, and what was said is handled as the next sentence. */
  onInterrupt?: () => void
  onBlocked: () => void
}) {
  const latest = useRef({ names, lang, conversing, onHeard, onSpeech, onCommand, onNameOnly, onInterrupt, onBlocked })
  latest.current = { names, lang, conversing, onHeard, onSpeech, onCommand, onNameOnly, onInterrupt, onBlocked }
  // When the person talked over it by sound alone, to tell its own voice coming back from a person.
  const cuts = useRef<number[]>([])
  // What it was saying when it was cut off, and when: the sentence the person says over it may run on for several seconds, and its own words are joined to the front of it.
  const cutOff = useRef({ text: '', at: 0 })
  // The last sentence taken without the name, so the same words heard twice are one request.
  const taken = useRef({ text: '', at: 0 })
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
        const now = Date.now()
        const talking = isSpeaking()
        if (talking && !latest.current.conversing) return // never take its own voice for the person's
        // The words themselves are never kept or shown anywhere: they are only checked for the name, and for whether anyone is talking.
        const texts = guessTexts(e)
        // While it speaks (in a conversation), and for a moment after, what is heard may be its own voice coming back through the speakers.
        const ended = lastSpeechEnd()
        let spoken = ''
        if (talking || (ended > 0 && now - ended < ECHO_MS)) {
          spoken = speakable(lastSpokenText())
          if (talking) {
            const r = e.results[e.results.length - 1]!
            const over = overItsVoice(texts, { spoken, names: latest.current.names, final: r.isFinal, confidence: r[0]?.confidence })
            const recent = cuts.current.filter((t) => now - t < LOOP_WINDOW_MS)
            if (over === 'echo' || (over === 'words' && recent.length >= LOOP_CUTS)) return
            if (over === 'words') cuts.current = [...recent, now]
            cutOff.current = { text: spoken, at: now }
            latest.current.onInterrupt?.() // it stops speaking here, so the rest is read as the person talking
          } else if (!askedQuestion(lastSpokenText(), now - ended)) {
            // Just after it stopped: its own last words may still be coming back. What is left once they are taken off is what the person said.
            const heard = texts[0] ?? ''
            const rest = withoutEcho(heard, spoken)
            // "undo" right after "I've undone that" is the person: the words are alike, but it is said after a pause its own voice would not have.
            const order = (asksToUndo(heard) || isStopOnly(heard)) && now - ended >= QUESTION_ECHO_MS
            if (!order && (!rest || echoShare(plainWords(rest), plainWords(spoken)) >= ECHO_SHARE)) return
          }
        }
        if ((texts[0] ?? '').trim()) latest.current.onSpeech?.()
        // (Talking over it is handled above and below: the ring is already out in a conversation, so there is nothing to call.)
        if (!talking && now - lastHeard >= COOLDOWN_MS && heardInAnyGuess(texts, latest.current.names)) {
          lastHeard = now
          latest.current.onHeard()
        }
        // A sentence that is finished is acted on once, here: the twin called by name (a request, or only the name), or, while the person is
        // in conversation with it, a request without the name.
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i]!
          if (!r.isFinal) continue
          // The recogniser joins its own voice, still going out of the speakers, to the sentence it heard: that is taken off the front and the back.
          // (Said over it, the sentence may end well after the four seconds: the words it was saying when it was cut off are still taken off the front.)
          const strip = spoken || (cutOff.current.text && now - cutOff.current.at < CUT_ECHO_MS ? cutOff.current.text : '')
          const guesses = Array.from({ length: r.length }, (_, g) => (strip ? withoutEcho(r[g]!.transcript, strip) : r[g]!.transcript))
          const called = guesses.map((g) => requestFrom(g, latest.current.names)).find((x) => x !== null && x !== undefined)
          if (called) {
            if (called.request.length >= 2 || /\d/.test(called.request)) latest.current.onCommand?.(called.request, true)
            else latest.current.onNameOnly?.(called.greeting)
          } else if (latest.current.conversing) {
            const text = (guesses[0] ?? '').trim()
            const ended = lastSpeechEnd()
            const fresh = taken.current
            const ok = worthTaking(text, {
              confidence: r[0]?.confidence,
              lastSpoken: lastSpokenText(),
              sinceSpokeMs: ended ? Date.now() - ended : Infinity,
              previous: fresh.text,
              sincePreviousMs: Date.now() - fresh.at,
            })
            if (!ok) continue
            taken.current = { text, at: Date.now() }
            latest.current.onCommand?.(text, false)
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
}
