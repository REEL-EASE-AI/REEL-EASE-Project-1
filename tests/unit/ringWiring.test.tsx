import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { AssistantProvider } from '../../src/features/ai-assistant/AssistantProvider'
import { CALL_RING_BOX } from '../../src/features/ai-assistant/CallRing'
import { setWakeOn } from '../../src/features/ai-assistant/wake'
import { stopSpeaking } from '../../src/features/ora/voice'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'

/**
 * The outline round the assistant button waves while ORA is receiving a voice. This runs the real chain (the listener, the provider,
 * the ring, the picture) with a pretend microphone, a pretend speech recogniser and a pretend voice, and looks at what is drawn.
 *
 * It exists because the wave stopped once, quietly, in real use while every unit test of the pieces still passed: the microphone
 * the ring reads was let go of whenever ORA spoke, and the next one took the person's reply for the room. What matters is that
 * the pieces stay joined the right way, so that is what these check.
 */

class FakeRec {
  static all: FakeRec[] = []
  continuous = false
  interimResults = false
  maxAlternatives = 1
  lang = ''
  aborted = false
  onaudiostart: (() => void) | null = null
  onresult: ((e: unknown) => void) | null = null
  onend: (() => void) | null = null
  onerror: ((e: { error?: string }) => void) | null = null
  constructor() { FakeRec.all.push(this) }
  start() { /* listening */ }
  stop() { /* not used */ }
  abort() { this.aborted = true }
  final(text: string) { this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: true })] }) }
  say(text: string) { this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: false })] }) }
}
const live = () => FakeRec.all.filter((r) => !r.aborted)
const last = () => live()[live().length - 1]!

class FakeUtterance {
  voice: unknown = null
  lang = ''
  rate = 1
  pitch = 1
  volume = 1
  onend: (() => void) | null = null
  onerror: (() => void) | null = null
  constructor(public text: string) {}
}
let said: FakeUtterance[] = []
const synth = {
  speaking: false,
  getVoices: () => [],
  cancel() { synth.speaking = false },
  speak(u: FakeUtterance) { synth.speaking = true; said.push(u) },
  addEventListener() {},
  removeEventListener() {},
}
const finishSpeaking = () => act(() => { synth.speaking = false; said[said.length - 1]!.onend?.() })

// The pretend microphone: quiet until `talking`, then somebody talking (syllables, with dips between them).
let talking = false
let reads = 0
const BAND_BINS = 78
const quietDb = -85
const voiceDb = (n: number) => -27 + 6 * Math.sin(n * 0.9)
const track = { stop: vi.fn() }
const getUserMedia = vi.fn()
class FakeAnalyser {
  fftSize = 0
  smoothingTimeConstant = 1
  frequencyBinCount = 512
  getFloatFrequencyData(spectrum: Float32Array) { spectrum.fill((talking ? voiceDb(reads++) : quietDb) - 10 * Math.log10(BAND_BINS)) }
}
class FakeAudio {
  sampleRate = 48000
  state: AudioContextState = 'running'
  currentTime = 0
  resume() { return Promise.resolve() }
  close() { this.state = 'closed'; return Promise.resolve() }
  createAnalyser() { return new FakeAnalyser() }
  createMediaStreamSource() { return { connect() {} } }
}

// What is drawn: how far out the outline reaches. The plain ring is 31px out; a wave goes beyond.
const C = CALL_RING_BOX / 2
let maxR = 0
const fakeContext = () => {
  const see = (x: number, y: number) => { maxR = Math.max(maxR, Math.hypot(x - C, y - C)) }
  return {
    setTransform() {}, clearRect() {}, beginPath() {}, closePath() {}, addColorStop() {}, fill() {},
    moveTo: see, lineTo: see,
    createConicGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }),
    fillStyle: '', globalAlpha: 1,
  }
}
const PLAIN = 31.5
const WAVING = 33
const pause = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
/** The wave that comes out with the name takes about a second to settle to the plain ring; waits for that, however slowly the machine runs. */
async function untilPlain() {
  for (let i = 0; i < 24; i++) {
    maxR = 0
    await pause(300)
    if (maxR < PLAIN) return
  }
  throw new Error('the outline never settled to the plain ring')
}

async function signedInAndListening(name = 'Ada') {
  localStorage.clear()
  await backend.auth.register('ring@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('ring@example.com', peekDemoCode('ring@example.com')!, '')
  await backend.data(me.id).saveSettings({ display_name: name })
  setWakeOn(me.id, true)
  render(
    <MemoryRouter initialEntries={['/app']}>
      <AuthProvider><DataProvider><AssistantProvider><p>the page</p></AssistantProvider></DataProvider></AuthProvider>
    </MemoryRouter>,
  )
  await waitFor(() => expect(live().length).toBeGreaterThan(0), { timeout: 4000 })
  act(() => last().onaudiostart?.()) // the browser says it is listening
  await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1), { timeout: 2000 }) // and the room starts to be heard
  await pause(600) // a quiet room, learned
}

beforeEach(() => {
  FakeRec.all = []
  said = []
  talking = false
  reads = 0
  maxR = 0
  track.stop.mockClear()
  getUserMedia.mockReset().mockResolvedValue({ getTracks: () => [track] })
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true })
  ;(window as unknown as { AudioContext: unknown }).AudioContext = FakeAudio
  ;(window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition = FakeRec
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true })
  ;(globalThis as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = FakeUtterance
  window.matchMedia = ((q: string) => ({ media: q, matches: q.includes('min-width'), addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
  Element.prototype.scrollTo = (() => {}) as typeof Element.prototype.scrollTo
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} unobserve() {} })
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('no model server here'))))
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 16) as unknown as number)
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(fakeContext() as never)
})
afterEach(() => {
  cleanup()
  stopSpeaking()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  delete (window as unknown as { AudioContext?: unknown }).AudioContext
  delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
  delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis
  delete (window as unknown as { matchMedia?: unknown }).matchMedia
  delete (globalThis as unknown as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance
  Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true })
})

describe('the outline waves while ORA is receiving a voice', () => {
  it('waves for the person\'s reply that begins the moment ORA stops speaking, because the microphone it reads was never let go of', async () => {
    const fab = () => screen.getByRole('button', { name: 'Open ORA chat' })
    await signedInAndListening()
    act(() => last().final('ora')) // the name: it greets
    expect(said).toHaveLength(1)
    await waitFor(() => expect(fab().querySelector('canvas.call-ring')).not.toBeNull())
    await pause(300)
    expect(track.stop).not.toHaveBeenCalled() // the microphone stayed open while it spoke
    talking = true // the person starts talking as it ends, and carries on
    await finishSpeaking()
    maxR = 0
    await waitFor(() => expect(maxR).toBeGreaterThan(WAVING), { timeout: 3000 })
    expect(getUserMedia).toHaveBeenCalledTimes(1) // never opened again: a new microphone takes a voice already going for the room
    expect(track.stop).not.toHaveBeenCalled()
  })

  it('does not wave for its own voice while it speaks', async () => {
    await signedInAndListening()
    act(() => last().final('ora'))
    expect(said).toHaveLength(1)
    await untilPlain()
    talking = true // what the microphone hears while it speaks is its own voice
    maxR = 0
    await pause(1200)
    expect(maxR).toBeLessThan(PLAIN)
  })

  it('waves when the speech recogniser is hearing words, even where the microphone reading cannot tell a voice from the room', async () => {
    await signedInAndListening()
    act(() => last().final('ora'))
    await finishSpeaking()
    await untilPlain() // its own last words have gone, and the wave that came out with the name has settled
    talking = false // the reading hears nothing it believes in
    maxR = 0
    for (let i = 0; i < 8; i++) { act(() => last().say('what is on my list today')); await pause(250) }
    expect(maxR).toBeGreaterThan(WAVING)
  })

  it('is the plain ring, not a wave, while nobody is talking', async () => {
    await signedInAndListening()
    act(() => last().final('ora'))
    await finishSpeaking()
    await untilPlain()
    maxR = 0
    await pause(1000)
    expect(maxR).toBeLessThan(PLAIN)
  })

  it('lets go of the microphone when listening stops', async () => {
    await signedInAndListening()
    cleanup() // the page goes away
    expect(track.stop).toHaveBeenCalled()
  })
})
