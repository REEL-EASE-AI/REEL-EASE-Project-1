import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * The ring that comes out round the assistant button when it is called by name.
 *
 *   off    nothing shown.
 *   voice  someone is talking: the outline waves with the sound.
 *   calm   the plain ring: the call was heard but nobody is talking right now.
 *
 * It starts in `voice` (the name has just been said), drops to `calm` when the talking stops, and goes `off` when no voice
 * has been heard for CALL_SILENCE_MS. Any voice, at any point, brings the wave back and starts the count again. While it is
 * held (it has asked "yes?" and is waiting for the request) it does not go off, so it never looks as if it stopped listening.
 *
 * Someone talking is known two ways, and either one is enough to make the outline wave: the loudness of the microphone, and the
 * speech recogniser reporting words. They are used together because each misses things the other catches (a quiet or
 * continuous voice the loudness reading cannot stand clear of the room; a voice the recogniser cannot make words of).
 */
export type RingState = 'off' | 'calm' | 'voice'

/** No voice for this long and the ring goes away. */
export const CALL_SILENCE_MS = 3000
/** A gap shorter than this between words is not a stop: the wave carries on through it. */
export const VOICE_HANG_MS = 400
export const SAMPLE_MS = 20 // the microphone is read fifty times a second
const CHECK_MS = 100 // and the clock is looked at ten times a second
/** How tall the wave is (0 to 1) when the speech recogniser is the only sign of a voice: clearly a wave, not the smallest one. */
export const WORDS_LEVEL = 0.45
/** Words arrive from the recogniser every few hundred milliseconds while someone talks; the wave carries across the gaps between them. */
export const WORDS_HANG_MS = 700
/** After it stops speaking, its own voice is still dying away in the room for this long: that is not read either. */
export const MUTE_TAIL_MS = 300

// ---------------------------------------------------------------------------------------------------------------------
// Telling a voice from the room
// ---------------------------------------------------------------------------------------------------------------------

/** Voices live between these two pitches. Bass, kick drums and hi-hats are outside them, so they do not count as speech. */
const BAND_HZ = [200, 3800] as const
/** Quieter than this (in the analyser's dB, where a full-scale tone is about 0) is room hiss, never a voice. */
const AUDIBLE_DB = -62
/** A voice has to rise this far above the room to start counting, and may fall back to this far above it before it stops. */
const START_OVER_DB = 6
const KEEP_OVER_DB = 3.5
/** ...for this many readings in a row (60ms), so a click of the keyboard or a knock is not taken for speech. */
const START_READINGS = 3
/** Over this many readings (1.2s), a sound that varies by less than this many dB is steady (a fan, music with no one talking over it), not speech. */
const STEADY_READINGS = 60
export const STEADY_DB = 2.5

/** How loud, in dB, the part of a spectrum is where speech lives. `spectrum` is what AnalyserNode.getFloatFrequencyData gives. */
export function speechBandDb(spectrum: ArrayLike<number>, binHz: number): number {
  const lo = Math.max(1, Math.round(BAND_HZ[0] / binHz))
  const hi = Math.min(spectrum.length - 1, Math.round(BAND_HZ[1] / binHz))
  let power = 0
  for (let i = lo; i <= hi; i++) power += Math.pow(10, spectrum[i]! / 10)
  return power > 0 ? Math.max(-120, 10 * Math.log10(power)) : -120
}

/** How much of the past counts as "the room": the last four seconds of readings. */
const ROOM_READINGS = 200
/** The room is how loud it was in the quietest fifth of that time: the music between the words, not the words. */
const ROOM_PERCENTILE = 0.2

/**
 * Takes the loudness of the speech range (dB), one reading at a time, and says whether somebody is talking, and how
 * strongly (0 to 1) for the wave. It does not look for a fixed loudness, because a quiet room and a room with music playing
 * are very different. It keeps the last few seconds and takes the room to be how loud it was in the quiet moments of that,
 * and wants a voice to stand clear of it. So a voice is caught over music, and the music alone is not taken for one.
 *
 * Because the room is a low percentile and not an average, a voice does not raise it much: the pauses between words
 * keep it at the level of the music, and a long sentence cannot talk its own voice into the background. A sound that
 * is loud but does not vary for over a second (music that started suddenly, a fan) is steady, not speech, and is learned as part
 * of the room at once.
 */
export function createVoiceDetector({ startOver = START_OVER_DB, keepOver = KEEP_OVER_DB, percentile = ROOM_PERCENTILE }: { startOver?: number; keepOver?: number; percentile?: number } = {}) {
  const history: number[] = [] // what the room was over the last ROOM_READINGS readings, oldest first
  const raw: number[] = [] // the last STEADY_READINGS readings exactly as they came
  let speaking = false
  let run = 0

  return (db: number): { speaking: boolean; level: number } => {
    const sorted = Float64Array.from(history).sort()
    const room = sorted.length ? sorted[Math.floor((sorted.length - 1) * percentile)]! : db // the first thing it ever hears is the room
    // While it believes someone is talking, that reading is not added to the room (the room, as it was, is added instead), so a
    // voice cannot raise the bar against itself, however long the sentence.
    history.push(speaking ? room : db)
    if (history.length > ROOM_READINGS) history.shift()
    raw.push(db)
    if (raw.length > STEADY_READINGS) raw.shift()

    const over = db - room
    const audible = db > AUDIBLE_DB
    if (speaking) {
      if (over < keepOver || !audible) { speaking = false; run = 0 }
    } else {
      run = audible && over > startOver ? run + 1 : 0
      if (run >= START_READINGS) speaking = true
    }

    if (speaking && raw.length === STEADY_READINGS) {
      let mean = 0
      for (const v of raw) mean += v
      mean /= raw.length
      let spread = 0
      for (const v of raw) spread += (v - mean) * (v - mean)
      if (Math.sqrt(spread / raw.length) < STEADY_DB) {
        history.length = 0 // not speech: it does not vary. What was just heard is the room now.
        history.push(...raw)
        speaking = false
        run = 0
        return { speaking: false, level: 0 }
      }
    }

    const level = speaking ? Math.pow(Math.min(1, Math.max(0, (over - 3) / 24)), 0.8) : 0
    return { speaking, level }
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The ring
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Owns the ring's state and the timing. `call` is for when the name is heard, `stop` for anything that should end it at
 * once (the chat opening, the tab going to the background).
 *
 * While `listening` (the twin is waiting to be called) the page also reads how loud the microphone is, in the speech
 * range, fifty times a second. It is kept running from before the call so that it already knows how loud the room is, and
 * so there is no wait for the microphone to open when the name is heard. Nothing is recorded, kept or sent. If the
 * browser will not give it the microphone, or will not let the page's audio run, the speech recogniser's own "I heard
 * words" (`heard`) stands in for it.
 */
export interface RingOptions {
  /** How long without a voice before the ring goes away. */
  silenceMs?: number
  /** How far above the room a voice must rise to count, and how far it may fall before it stops (dB). */
  startOver?: number
  keepOver?: number
  /** Ask the browser to clean the microphone before it is read. Off by default: it flattens the difference between a voice and the room. */
  noiseReduction?: boolean
  echoCancellation?: boolean
  /**
   * The twin is speaking: what the microphone hears now is its own voice, so it is not read. The microphone itself stays open and
   * the room is not forgotten, so that the person's reply, which often comes the moment it stops, is measured against the room
   * as it was and not against their own voice.
   */
  muted?: boolean
}

export function useCallRing(listening: boolean, options: RingOptions = {}) {
  const { silenceMs = CALL_SILENCE_MS, startOver, keepOver, noiseReduction = false, echoCancellation = false, muted = false } = options
  const silence = useRef(silenceMs)
  silence.current = silenceMs
  const [state, setState] = useState<RingState>('off')
  const shown = useRef<RingState>('off') // the same as `state`, but readable at once, before React has rendered
  const lastVoice = useRef(0)
  const held = useRef(false)
  const micLive = useRef(false)
  const mutedNow = useRef(muted)
  mutedNow.current = muted
  const tailUntil = useRef(0) // its own voice is still fading in the room until then
  const wordsUntil = useRef(0) // the recogniser reported words; the wave is kept up until then
  /** How loud it is right now, 0 to 1. Read by the drawing loop; it is not React state, so it can change fifty times a second. */
  const level = useRef(0)

  const show = useCallback((next: RingState) => {
    if (shown.current === next) return
    shown.current = next
    if (next === 'off') { level.current = 0; wordsUntil.current = 0 }
    setState(next)
  }, [])

  const call = useCallback(() => {
    lastVoice.current = Date.now()
    show('voice')
  }, [show])

  const stop = useCallback(() => { held.current = false; show('off') }, [show])

  /** Keeps the ring out while it waits for a request. Letting go starts the usual count, so it goes a few seconds later (at once if it is already past). */
  const hold = useCallback((on: boolean) => {
    held.current = on
    if (!on && shown.current !== 'off') lastVoice.current = Date.now()
  }, [])

  const voice = useCallback(() => {
    if (shown.current === 'off') return // nothing to keep alive: a voice alone does not bring the ring out
    lastVoice.current = Date.now()
    show('voice')
  }, [show])

  /**
   * The recogniser heard words: somebody is talking, whatever the microphone reading made of it. The ring waves and stays out, at
   * a level the wave can see even when the reading has none (a quiet voice, or one that never stood clear of the room). The reading
   * can only make the wave taller than that, never shorter.
   */
  const heard = useCallback(() => {
    if (shown.current === 'off') return // words alone do not bring the ring out
    wordsUntil.current = Date.now() + WORDS_HANG_MS
    if (level.current < WORDS_LEVEL) level.current = WORDS_LEVEL
    voice()
  }, [voice])

  const on = state !== 'off'

  // The clock: back to the plain ring after a pause, off after CALL_SILENCE_MS.
  useEffect(() => {
    if (!on) return
    const id = setInterval(() => {
      const quiet = Date.now() - lastVoice.current
      if (quiet >= silence.current && !held.current) show('off')
      else if (quiet >= VOICE_HANG_MS && shown.current === 'voice') show('calm')
    }, CHECK_MS)
    return () => clearInterval(id)
  }, [on, show])

  // When it stops speaking, what is heard next is read only after its own voice has had a moment to fade.
  useEffect(() => () => { if (muted) tailUntil.current = Date.now() + MUTE_TAIL_MS }, [muted])

  // The microphone, for as long as the twin is listening for its name.
  useEffect(() => {
    if (!listening) return
    const AudioCtor = typeof window !== 'undefined' ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) : undefined
    const devices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined
    if (!AudioCtor || !devices?.getUserMedia) return

    let stopped = false
    let stream: MediaStream | null = null
    let audio: AudioContext | null = null
    let timer: ReturnType<typeof setInterval> | undefined
    const detect = createVoiceDetector({ startOver, keepOver })
    // A page that has had no click or key press since it loaded may not be allowed to run audio yet. Try again on the first one.
    const wake = () => { void audio?.resume().catch(() => undefined) }
    window.addEventListener('pointerdown', wake)
    window.addEventListener('keydown', wake)

    void (async () => {
      try {
        // The raw microphone unless the person asked otherwise: gain control, echo cancelling and noise removal flatten the
        // difference between a voice and the room that this measures, and (on some systems) can turn down other sound that is playing.
        const s = await devices.getUserMedia({ audio: { echoCancellation, noiseSuppression: noiseReduction, autoGainControl: false } })
        if (stopped) { s.getTracks().forEach((t) => t.stop()); return }
        stream = s
        audio = new AudioCtor()
        await audio.resume().catch(() => undefined)
        if (stopped) return // the clean-up below has already closed everything
        const analyser = audio.createAnalyser()
        analyser.fftSize = 1024
        analyser.smoothingTimeConstant = 0 // raw readings: the smoothing is done here
        audio.createMediaStreamSource(s).connect(analyser)
        const spectrum = new Float32Array(analyser.frequencyBinCount)
        const binHz = audio.sampleRate / analyser.fftSize
        timer = setInterval(() => {
          const now = Date.now()
          const fromWords = now < wordsUntil.current ? WORDS_LEVEL : 0
          if (!audio || audio.state !== 'running') { micLive.current = false; level.current = fromWords; void audio?.resume().catch(() => undefined); return }
          // While it is speaking (and for a moment after) the microphone is open but not read: nothing is fed to the detector, so its
          // own voice is neither taken for the person nor learned as the room, and the room it knew before it spoke is still known.
          if (mutedNow.current || now < tailUntil.current) { micLive.current = false; level.current = fromWords; return }
          micLive.current = true
          analyser.getFloatFrequencyData(spectrum)
          const r = detect(speechBandDb(spectrum, binHz))
          level.current = Math.max(r.level, fromWords)
          if (r.speaking) voice()
        }, SAMPLE_MS)
      } catch {
        // Refused, busy or missing: the recogniser's word activity is used instead.
      }
    })()

    return () => {
      stopped = true
      micLive.current = false
      level.current = 0
      window.removeEventListener('pointerdown', wake)
      window.removeEventListener('keydown', wake)
      if (timer) clearInterval(timer)
      stream?.getTracks().forEach((t) => t.stop())
      void audio?.close().catch(() => undefined)
    }
  }, [listening, voice, startOver, keepOver, noiseReduction, echoCancellation])

  return { state, level, call, heard, stop, hold }
}
