// The browser's speech recognition (Web Speech API). Offered only where the browser has it: Chrome and Edge do, Safari partly, Firefox not.
export interface Recognizer {
  lang: string
  interimResults: boolean
  continuous: boolean
  /** How many guesses at each phrase to report, best first. */
  maxAlternatives: number
  start(): void
  stop(): void
  abort(): void
  /** Fires when the microphone is really on: after any permission prompt has been answered. */
  onaudiostart: (() => void) | null
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string; confidence?: number }> & { isFinal: boolean }> }) => void) | null
  onend: (() => void) | null
  onerror: ((e: { error?: string }) => void) | null
}
export type RecognizerCtor = new () => Recognizer

export function recognizerCtor(): RecognizerCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: RecognizerCtor; webkitSpeechRecognition?: RecognizerCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}
