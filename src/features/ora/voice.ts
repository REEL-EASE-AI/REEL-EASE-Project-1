import { useEffect, useState, useSyncExternalStore } from 'react'
import type { OraDevice } from './oraSettings'

// ---------------------------------------------------------------------------------------------------------------------
// Speaking (the browser's own speech voices; nothing is sent anywhere)
// ---------------------------------------------------------------------------------------------------------------------

const synth = (): SpeechSynthesis | null => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null)
export const canSpeak = () => synth() !== null

let speaking = false
let lastSpoken = ''
let generation = 0 // each speak() or stop bumps this, so a sentence of an older reply never speaks after a newer one started
const subs = new Set<() => void>()
const set = (v: boolean) => { if (speaking !== v) { speaking = v; subs.forEach((s) => s()) } }

/** Whether ORA is speaking at this moment, for code that is not a component. */
export const isSpeaking = () => speaking

/** True while ORA is speaking aloud. */
export function useSpeaking(): boolean {
  return useSyncExternalStore((cb) => { subs.add(cb); return () => void subs.delete(cb) }, () => speaking)
}
export const lastSpokenText = () => lastSpoken

/** Markdown marks and bullets read badly aloud. */
export function speakable(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_`#>]+/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Long text is spoken a sentence or two at a time: some browsers silently stop an utterance that runs past about 15 seconds. */
export function chunks(text: string, max = 220): string[] {
  const out: string[] = []
  let cur = ''
  for (const s of text.match(/[^.!?…]+[.!?…]*\s*/g) ?? [text]) {
    if (cur && cur.length + s.length > max) { out.push(cur.trim()); cur = '' }
    cur += s
    while (cur.length > max * 1.5) { // a sentence with no stop in it
      const cut = cur.lastIndexOf(' ', max)
      const at = cut > 40 ? cut : max
      out.push(cur.slice(0, at).trim())
      cur = cur.slice(at)
    }
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

/** The voices this browser has. They arrive late in some browsers, so the list updates when they do. */
export function useVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => synth()?.getVoices() ?? [])
  useEffect(() => {
    const s = synth()
    if (!s) return
    const read = () => setVoices(s.getVoices())
    read()
    s.addEventListener?.('voiceschanged', read)
    return () => s.removeEventListener?.('voiceschanged', read)
  }, [])
  return voices
}

/** The chosen voice if this browser still has it, else the best one for the language, else the browser's own default. */
export function pickVoice(voices: SpeechSynthesisVoice[], voiceURI: string, lang: string): SpeechSynthesisVoice | null {
  const chosen = voiceURI && voices.find((v) => v.voiceURI === voiceURI)
  if (chosen) return chosen
  const base = lang.toLowerCase().split('-')[0]
  const same = voices.filter((v) => v.lang.toLowerCase().split(/[-_]/)[0] === base)
  return same.find((v) => v.lang.toLowerCase().replace('_', '-') === lang.toLowerCase()) ?? same.find((v) => v.localService) ?? same[0] ?? null
}

/**
 * Speaks `text` with this device's voice settings, replacing anything being said. Returns false when speech is not available.
 * `onEnd` is called once, when it has finished (not when something newer replaced it).
 */
export function speak(text: string, device: Pick<OraDevice, 'voiceURI' | 'rate' | 'pitch' | 'volume'>, lang: string, onEnd?: () => void): boolean {
  const s = synth()
  const words = speakable(text)
  if (!s || !words) return false
  s.cancel()
  const mine = ++generation
  lastSpoken = text
  const voice = pickVoice(s.getVoices(), device.voiceURI, lang)
  const parts = chunks(words)
  set(true)
  parts.forEach((part, i) => {
    const u = new SpeechSynthesisUtterance(part)
    if (voice) u.voice = voice
    u.lang = voice?.lang || lang
    u.rate = device.rate
    u.pitch = device.pitch
    u.volume = device.volume
    const done = () => { if (mine === generation && i === parts.length - 1) { set(false); onEnd?.() } }
    u.onend = done
    u.onerror = done
    s.speak(u)
  })
  return true
}

export function stopSpeaking() {
  generation++
  synth()?.cancel()
  set(false)
}

// ---------------------------------------------------------------------------------------------------------------------
// Short sound cues (made on the spot with the Web Audio API; there are no sound files)
// ---------------------------------------------------------------------------------------------------------------------

export type Cue = 'start' | 'done' | 'problem'
const NOTES: Record<Cue, number[]> = { start: [660, 880], done: [880, 660], problem: [330, 247] }

let ctx: AudioContext | null = null
/** Plays a soft two-note cue. Quietly does nothing when the browser will not play sound yet or at all. */
export function playCue(kind: Cue, volume = 1): void {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    ctx ??= new AC()
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined)
    const t0 = ctx.currentTime
    NOTES[kind].forEach((hz, i) => {
      const osc = ctx!.createOscillator()
      const gain = ctx!.createGain()
      const at = t0 + i * 0.11
      osc.type = 'sine'
      osc.frequency.value = hz
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.12 * volume), at + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.16)
      osc.connect(gain).connect(ctx!.destination)
      osc.start(at)
      osc.stop(at + 0.18)
    })
  } catch {
    /* no sound available: the cue is only a courtesy */
  }
}
