import { useCallback, useEffect, useRef, useState } from 'react'
import { createVoiceDetector, SAMPLE_MS, speechBandDb, STEADY_DB } from '../ai-assistant/useCallRing'

// ---------------------------------------------------------------------------------------------------------------------
// Whether the browser lets this site use the microphone
// ---------------------------------------------------------------------------------------------------------------------

export type MicPermission = 'granted' | 'denied' | 'prompt' | 'unknown'

/** The browser's answer, kept up to date. 'unknown' where the browser will not say (Firefox, Safari): nothing is claimed then. */
export function useMicPermission(): MicPermission {
  const [state, setState] = useState<MicPermission>('unknown')
  useEffect(() => {
    let status: PermissionStatus | null = null
    let gone = false
    const read = () => { if (status && !gone) setState(status.state as MicPermission) }
    const q = navigator.permissions?.query
    if (!q) return
    void q.call(navigator.permissions, { name: 'microphone' as PermissionName }).then((s) => {
      status = s
      read()
      s.addEventListener('change', read)
    }, () => undefined)
    return () => { gone = true; status?.removeEventListener('change', read) }
  }, [])
  return state
}

export const micSupported = () => typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)

// ---------------------------------------------------------------------------------------------------------------------
// The microphone test
// ---------------------------------------------------------------------------------------------------------------------

/** How much the readings vary (their standard deviation, in dB). */
function spreadOf(values: number[]): number {
  let mean = 0
  for (const v of values) mean += v
  mean /= values.length
  let sum = 0
  for (const v of values) sum += (v - mean) * (v - mean)
  return Math.sqrt(sum / values.length)
}

export type MicTestState = 'idle' | 'starting' | 'listening' | 'done' | 'error'

/** What the test found out, said in words by the screen. */
export type MicVerdict = 'voice' | 'sound-only' | 'silent' | null

const TEST_SECONDS = 15
/** The speech range quieter than this never carries a voice (the same floor the ring uses). */
const SOUND_DB = -75
const METER_FLOOR = -80
const METER_CEIL = -25

/**
 * Opens the microphone, reads how loud the speech range is, and uses the same voice detector as the waving outline, read at
 * the same rate and with the chosen sensitivity, so what the test shows is what the outline would do. Nothing is recorded or sent. It closes the
 * microphone by itself after a few seconds, and when the screen goes away.
 */
export function useMicTest(opts: { startOver: number; keepOver: number; noiseReduction: boolean; echoCancellation: boolean }) {
  const [state, setState] = useState<MicTestState>('idle')
  const [error, setError] = useState<string | null>(null)
  const [meter, setMeter] = useState(0)
  const [voice, setVoice] = useState(false)
  const [verdict, setVerdict] = useState<MicVerdict>(null)
  const [left, setLeft] = useState(TEST_SECONDS)
  const closer = useRef<(() => void) | null>(null)
  const latest = useRef(opts)
  latest.current = opts

  const stop = useCallback(() => { closer.current?.() }, [])
  useEffect(() => () => closer.current?.(), [])

  const start = useCallback(async () => {
    closer.current?.()
    const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtor || !micSupported()) {
      setState('error'); setError('This browser cannot open the microphone for a test.'); return
    }
    setError(null); setVerdict(null); setVoice(false); setMeter(0); setLeft(TEST_SECONDS); setState('starting')

    let closed = false
    let stream: MediaStream | null = null
    let audio: AudioContext | null = null
    let timer: ReturnType<typeof setInterval> | undefined
    let heardVoice = false
    let heardSound = false
    let listened = false // the microphone really opened; stopping before that is not a result
    let finalState: MicTestState = 'done'
    const close = () => {
      if (closed) return
      closed = true
      closer.current = null
      if (timer) clearInterval(timer)
      stream?.getTracks().forEach((t) => t.stop())
      void audio?.close().catch(() => undefined)
      setMeter(0); setVoice(false)
      if (finalState === 'done' && listened) setVerdict(heardVoice ? 'voice' : heardSound ? 'sound-only' : 'silent')
      setState(finalState === 'done' && !listened ? 'idle' : finalState)
    }
    closer.current = close

    try {
      const o = latest.current
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: o.echoCancellation, noiseSuppression: o.noiseReduction, autoGainControl: false } })
      if (closed) { s.getTracks().forEach((t) => t.stop()); return }
      stream = s
      audio = new AudioCtor()
      await audio.resume().catch(() => undefined)
      if (closed) return
      const analyser = audio.createAnalyser()
      analyser.fftSize = 1024
      analyser.smoothingTimeConstant = 0
      audio.createMediaStreamSource(s).connect(analyser)
      const spectrum = new Float32Array(analyser.frequencyBinCount)
      const binHz = audio.sampleRate / analyser.fftSize
      const detect = createVoiceDetector({ startOver: o.startOver, keepOver: o.keepOver })
      const began = Date.now()
      let shown = ''
      const streak: number[] = [] // the readings of the voice being heard now
      listened = true
      setState('listening')
      timer = setInterval(() => {
        analyser.getFloatFrequencyData(spectrum)
        const db = speechBandDb(spectrum, binHz)
        const r = detect(db)
        if (db > SOUND_DB) heardSound = true
        // The detector takes a moment to tell a steady sound (a fan, a hum) from speech, so "speaking" alone is not proof. The
        // microphone is only credited with a voice once what it heard has varied the way speech does.
        if (r.speaking) { streak.push(db); if (!heardVoice && streak.length >= 4 && spreadOf(streak) >= STEADY_DB) heardVoice = true } else streak.length = 0
        const m = Math.min(1, Math.max(0, (db - METER_FLOOR) / (METER_CEIL - METER_FLOOR)))
        const key = `${Math.round(m * 40)}|${r.speaking}`
        if (key !== shown) { shown = key; setMeter(m); setVoice(r.speaking) }
        const remaining = Math.max(0, TEST_SECONDS - Math.floor((Date.now() - began) / 1000))
        setLeft((p) => (p === remaining ? p : remaining))
        if (Date.now() - began >= TEST_SECONDS * 1000) close()
      }, SAMPLE_MS)
    } catch (e) {
      finalState = 'error'
      const name = e instanceof DOMException ? e.name : ''
      setError(name === 'NotAllowedError' || name === 'SecurityError'
        ? 'The microphone is blocked for this site. Allow it in your browser (the lock or tune icon beside the address), then try again.'
        : name === 'NotFoundError' || name === 'OverconstrainedError'
          ? 'No microphone was found. Plug one in or check your system sound settings, then try again.'
          : name === 'NotReadableError'
            ? 'The microphone is being used by another program. Close it and try again.'
            : 'The microphone could not be opened.')
      close()
    }
  }, [])

  return { state, error, meter, voice, verdict, left, start, stop }
}
