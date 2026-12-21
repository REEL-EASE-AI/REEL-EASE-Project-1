import { act, cleanup, render, screen } from '@testing-library/react'
import { CALL_SILENCE_MS, MUTE_TAIL_MS, VOICE_HANG_MS, WORDS_HANG_MS, WORDS_LEVEL, createVoiceDetector, speechBandDb, useCallRing } from '../../src/features/ai-assistant/useCallRing'
import { CALL_RING_BOX, CallRing } from '../../src/features/ai-assistant/CallRing'

// ---------------------------------------------------------------------------------------------------------------------
// Telling a voice from the room. The numbers are the loudness of the speech range in dB, one every 20ms.
// ---------------------------------------------------------------------------------------------------------------------
const mixDb = (a: number, b: number) => 10 * Math.log10(Math.pow(10, a / 10) + Math.pow(10, b / 10))
/** Music at about -38 dB that never quite stands still, with a beat every half second. */
const music = (n: number) => -38 + 1.5 * Math.sin(n * 0.3) + (n % 25 < 2 ? 8 : 0)
/** Someone talking at about -27 dB: syllables, with the dips between them. */
const voice = (n: number) => -27 + 6 * Math.sin(n * 0.9)

function run(detect: ReturnType<typeof createVoiceDetector>, from: number, to: number, db: (n: number) => number) {
  const out: boolean[] = []
  for (let n = from; n < to; n++) out.push(detect(db(n)).speaking)
  return out
}
const share = (xs: boolean[]) => xs.filter(Boolean).length / xs.length

describe('telling a voice from the room', () => {
  it('measures only the range where speech lives: bass and hi-hats do not count', () => {
    const binHz = 48000 / 1024
    const only = (hz: number) => { const s = new Float32Array(512).fill(-120); s[Math.round(hz / binHz)] = -20; return speechBandDb(s, binHz) }
    expect(only(60)).toBeLessThan(-100) // a bass note
    expect(only(9000)).toBeLessThan(-100) // a hi-hat
    expect(only(1000)).toBeGreaterThan(-25) // a voice
    expect(speechBandDb(new Float32Array(512).fill(-Infinity), binHz)).toBe(-120) // digital silence
  })

  it('hears nobody in a quiet room, and a voice within a few hundredths of a second of it starting', () => {
    const detect = createVoiceDetector()
    expect(share(run(detect, 0, 150, () => -85))).toBe(0)
    const talking = run(detect, 150, 250, voice)
    expect(talking.indexOf(true)).toBeLessThanOrEqual(3) // three readings in a row, 60ms
    expect(share(talking)).toBeGreaterThan(0.9)
    expect(share(run(detect, 250, 300, () => -85))).toBe(0) // and nobody once it stops
  })

  it('does not call room hiss a voice, however far it rises above a silent room', () => {
    const detect = createVoiceDetector()
    run(detect, 0, 100, () => -110)
    expect(share(run(detect, 100, 200, () => -75))).toBe(0) // 35 dB louder, but still only hiss
  })

  it('does not mistake music for a voice, however loud and however much it beats', () => {
    for (const loudness of [-10, 0, 10]) {
      const detect = createVoiceDetector()
      const heard = run(detect, 0, 2000, (n) => music(n) + loudness) // forty seconds
      expect(share(heard.slice(100))).toBe(0)
    }
  })

  it('hears a voice over music that has been playing, and the music again when it stops', () => {
    const detect = createVoiceDetector()
    run(detect, 0, 300, music)
    const over = run(detect, 300, 500, (n) => mixDb(music(n), voice(n)))
    expect(over.indexOf(true)).toBeLessThanOrEqual(10)
    expect(share(over)).toBeGreaterThan(0.6)
    expect(share(run(detect, 500, 700, music).slice(10))).toBe(0) // it takes a couple of readings (40ms) to see that it has stopped
  })

  it('hears a voice over music that is louder than the quiet room it began in', () => {
    const detect = createVoiceDetector()
    run(detect, 0, 100, () => -85) // quiet
    run(detect, 100, 400, (n) => music(n) + 10) // then loud music starts
    const over = run(detect, 400, 500, (n) => mixDb(music(n) + 10, voice(n) + 10))
    expect(share(over)).toBeGreaterThan(0.6)
  })

  it('learns music that starts suddenly as the room within a couple of seconds, instead of taking it for a voice for ever', () => {
    const detect = createVoiceDetector()
    run(detect, 0, 150, () => -85)
    const hum = run(detect, 150, 400, () => -35) // loud, and does not vary at all
    expect(hum[5]).toBe(true) // at first it looks like a voice
    expect(share(hum.slice(100))).toBe(0) // and soon it is only the room
  })

  it('is not talked into the background by a long sentence', () => {
    const detect = createVoiceDetector()
    run(detect, 0, 150, () => -50)
    // twenty seconds of speech with a pause (back to the room) every third of a second or so
    const heard = run(detect, 150, 1150, (n) => (n % 17 < 3 ? -50 : voice(n)))
    const start = share(heard.slice(50, 250))
    const end = share(heard.slice(-200))
    expect(start).toBeGreaterThan(0.6)
    expect(end).toBeGreaterThan(start - 0.1) // as strong at the end as at the start
  })

  it('gives a louder voice a higher level, between 0 and 1, and none when nobody is talking', () => {
    const level = (db: number) => { const d = createVoiceDetector(); for (let i = 0; i < 100; i++) d(-80); let l = 0; for (let i = 0; i < 10; i++) l = d(db + (i % 2) * 3).level; return l }
    expect(level(-60)).toBeGreaterThan(0)
    expect(level(-54)).toBeGreaterThan(level(-60)) // louder, higher
    expect(level(-10)).toBeLessThanOrEqual(1)
    expect(level(-90)).toBe(0)
  })
})

// ---------------------------------------------------------------------------------------------------------------------
// The ring's state and timing, with a pretend microphone
// ---------------------------------------------------------------------------------------------------------------------
type Room = 'quiet' | 'talk' | 'hum' | 'music' | 'music and talk'
let room: Room = 'quiet'
let reads = 0
const BAND_BINS = 78 // how many bins of the pretend spectrum are in the speech range
const roomDb = (): number => {
  const n = reads++
  return room === 'quiet' ? -85 : room === 'talk' ? voice(n) : room === 'hum' ? -30 : room === 'music' ? music(n) : mixDb(music(n), voice(n))
}
const tracks = [{ stop: vi.fn() }]
let audios: FakeAudio[] = []
const getUserMedia = vi.fn()
let audioState: AudioContextState = 'running'

class FakeAnalyser {
  fftSize = 0
  smoothingTimeConstant = 1
  frequencyBinCount = 512
  getFloatFrequencyData(spectrum: Float32Array) { spectrum.fill(roomDb() - 10 * Math.log10(BAND_BINS)) }
}
class FakeAudio {
  closed = false
  sampleRate = 48000
  get state(): AudioContextState { return this.closed ? 'closed' : audioState }
  constructor() { audios.push(this) }
  resume() { return Promise.resolve() }
  createAnalyser() { return new FakeAnalyser() }
  createMediaStreamSource() { return { connect() {} } }
  close() { this.closed = true; return Promise.resolve() }
}

let api: ReturnType<typeof useCallRing>
function Harness({ listening = true, muted = false }: { listening?: boolean; muted?: boolean }) {
  api = useCallRing(listening, { muted })
  return <p data-testid="state">{api.state}</p>
}
const state = () => screen.getByTestId('state').textContent
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
/** Shows the page and lets the microphone open and the room be heard for a moment. */
const mount = async (props: { listening?: boolean; muted?: boolean } = {}) => { const view = render(<Harness {...props} />); await tick(1500); return view }
const call = () => act(async () => { api.call(); await vi.advanceTimersByTimeAsync(0) })

beforeEach(() => {
  vi.useFakeTimers()
  room = 'quiet'
  reads = 0
  audioState = 'running'
  audios = []
  tracks[0]!.stop.mockClear()
  getUserMedia.mockReset().mockResolvedValue({ getTracks: () => tracks })
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true })
  ;(window as unknown as { AudioContext: unknown }).AudioContext = FakeAudio
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  delete (window as unknown as { AudioContext?: unknown }).AudioContext
  Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true })
})

describe('the ring after the twin is called', () => {
  it('is off until it is called, and waves at once when it is (the name has just been said)', async () => {
    await mount()
    expect(state()).toBe('off')
    await tick(5000)
    expect(state()).toBe('off')
    await call()
    expect(state()).toBe('voice')
  })

  it('goes back to the plain ring when nobody is talking, then goes off after three seconds without a voice', async () => {
    await mount()
    await call()
    await tick(VOICE_HANG_MS - 100)
    expect(state()).toBe('voice') // a short pause is not a stop
    await tick(200)
    expect(state()).toBe('calm') // the plain ring
    await tick(CALL_SILENCE_MS - VOICE_HANG_MS - 200)
    expect(state()).toBe('calm') // still out just before the three seconds are up
    await tick(300)
    expect(state()).toBe('off')
  })

  it('stays out, waving, for as long as someone keeps talking, with a level for the wave to follow', async () => {
    await mount()
    await call()
    room = 'talk'
    await tick(20000)
    expect(state()).toBe('voice')
    expect(api.level.current).toBeGreaterThan(0.1)
  })

  it('carries the wave through a short gap between words', async () => {
    await mount()
    await call()
    room = 'talk'
    await tick(1500)
    room = 'quiet'
    await tick(250)
    expect(state()).toBe('voice')
    room = 'talk'
    await tick(1500)
    expect(state()).toBe('voice')
  })

  it('counts three seconds from the last voice, and any voice brings the wave back and starts the count again', async () => {
    await mount()
    await call()
    await tick(2000)
    expect(state()).toBe('calm')
    room = 'talk'
    await tick(300)
    expect(state()).toBe('voice') // back from the plain ring
    room = 'quiet'
    await tick(2800)
    expect(state()).toBe('calm') // not off: the three seconds began again at the last voice
    await tick(400)
    expect(state()).toBe('off')
  })

  it('is called again while it is out: the count starts over', async () => {
    await mount()
    await call()
    await tick(2500)
    await call()
    expect(state()).toBe('voice')
    await tick(2500)
    expect(state()).toBe('calm')
    await tick(700)
    expect(state()).toBe('off')
  })

  it('goes away with music playing and nobody talking: the music is the room, not a voice', async () => {
    room = 'music'
    await mount() // music has been playing for a while
    await call()
    await tick(CALL_SILENCE_MS + 400)
    expect(state()).toBe('off')
  })

  it('waves for a voice over the music, goes plain when it stops, and is off three seconds later, music still playing', async () => {
    room = 'music'
    await mount()
    await call()
    room = 'music and talk'
    await tick(3000)
    expect(state()).toBe('voice')
    room = 'music'
    await tick(600)
    expect(state()).toBe('calm')
    await tick(CALL_SILENCE_MS)
    expect(state()).toBe('off')
  })

  it('goes away with a fan or a hum that is as loud as a voice, once it is learned as the room', async () => {
    await mount()
    await call()
    room = 'hum'
    await tick(1000)
    expect(state()).toBe('voice') // at first it looks like a voice
    await tick(CALL_SILENCE_MS + 2500)
    expect(state()).toBe('off')
  })

  it('asks for the raw microphone, and reads it only while the twin is listening for its name', async () => {
    const view = await mount({ listening: false })
    expect(getUserMedia).not.toHaveBeenCalled()
    view.rerender(<Harness listening />)
    await tick(100)
    expect(getUserMedia).toHaveBeenCalledTimes(1)
    expect(getUserMedia).toHaveBeenCalledWith({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
    expect(tracks[0]!.stop).not.toHaveBeenCalled()
    view.rerender(<Harness listening={false} />)
    expect(tracks[0]!.stop).toHaveBeenCalled()
    expect(audios[0]!.closed).toBe(true)
  })

  it('has the microphone ready before the call and keeps it after the ring has gone, so the next call needs no wait', async () => {
    await mount()
    expect(getUserMedia).toHaveBeenCalledTimes(1) // open before anyone said anything
    await call()
    await tick(CALL_SILENCE_MS + 500)
    expect(state()).toBe('off')
    expect(tracks[0]!.stop).not.toHaveBeenCalled()
    room = 'talk'
    await call()
    await tick(100)
    expect(state()).toBe('voice')
    expect(getUserMedia).toHaveBeenCalledTimes(1) // not opened again
  })

  it('ends at once on stop (the chat opened, the tab went to the background)', async () => {
    await mount()
    await call()
    room = 'talk'
    await tick(500)
    act(() => api.stop())
    expect(state()).toBe('off')
    expect(api.level.current).toBe(0)
  })

  it('does not hold on to a microphone it was given after the page had stopped listening', async () => {
    let give: (s: unknown) => void = () => {}
    getUserMedia.mockReset().mockReturnValue(new Promise((r) => { give = r })) // the permission prompt is still open
    const view = render(<Harness />)
    view.rerender(<Harness listening={false} />)
    await act(async () => { give({ getTracks: () => tracks }); await vi.advanceTimersByTimeAsync(0) })
    expect(tracks[0]!.stop).toHaveBeenCalled() // closed straight away
    expect(audios).toHaveLength(0)
  })

  it('does not come back from a late word of the recogniser once it has gone', async () => {
    await mount()
    act(() => api.heard())
    expect(state()).toBe('off') // never called: words alone do not bring it out
    await call()
    await tick(CALL_SILENCE_MS + 500)
    expect(state()).toBe('off')
    act(() => api.heard())
    expect(state()).toBe('off')
  })

  it('waves, at a height the wave can see, when the recogniser hears words but the microphone reading cannot tell the voice from the room', async () => {
    await mount()
    await call()
    // the microphone reads only quiet (a soft voice, or one that never stood clear of the room); the recogniser reports words three times a second for six seconds
    for (let i = 0; i < 18; i++) {
      await tick(330)
      act(() => api.heard())
      expect(state()).toBe('voice') // the whole time: not the plain ring
      expect(api.level.current).toBeGreaterThanOrEqual(WORDS_LEVEL) // and a wave that shows, not the smallest one
    }
  })

  it('keeps the wave across the gaps between the recogniser\'s words, then settles when the words stop, and goes off three seconds later', async () => {
    await mount()
    await call()
    act(() => api.heard())
    await tick(WORDS_HANG_MS - 100)
    expect(api.level.current).toBeGreaterThanOrEqual(WORDS_LEVEL) // still waving across a pause between words
    await tick(VOICE_HANG_MS + 300)
    expect(state()).toBe('calm') // the plain ring again
    expect(api.level.current).toBe(0)
    await tick(CALL_SILENCE_MS)
    expect(state()).toBe('off')
  })

  it('still waves for a voice that was going on before the microphone was opened, by the recogniser\'s words, and by the reading too once the voice dips', async () => {
    room = 'talk' // the first thing it ever hears is somebody talking: that is taken to be the room, so the reading alone would not wave
    await mount()
    await call()
    for (let i = 0; i < 10; i++) { await tick(300); act(() => api.heard()); expect(state()).toBe('voice') }
    room = 'quiet'
    await tick(1500)
    room = 'talk'
    await tick(300)
    expect(state()).toBe('voice') // and now the reading tells the voice from the room by itself
  })

  it('does not wave for a voice the recogniser cannot hear and the reading cannot tell: nothing says anybody is talking', async () => {
    await mount()
    await call()
    await tick(VOICE_HANG_MS + 300)
    expect(state()).toBe('calm')
    expect(api.level.current).toBe(0)
  })

  it('keeps the microphone open and the room as it knew it while the twin speaks, so the person\'s reply is measured against the room and not against their own voice', async () => {
    const view = await mount() // a quiet room, learned
    await call()
    view.rerender(<Harness muted />) // it starts to speak
    await tick(100)
    expect(tracks[0]!.stop).not.toHaveBeenCalled() // not let go of
    expect(audios[0]!.closed).toBe(false)
    room = 'talk' // its own voice, and then the person starts, without a pause, as it stops
    await tick(2000)
    view.rerender(<Harness />) // it stops speaking
    await tick(MUTE_TAIL_MS + 400)
    expect(getUserMedia).toHaveBeenCalledTimes(1) // never opened again: a new microphone would take the person's voice for the room
    expect(state()).toBe('voice') // and the voice, which the quiet room it remembered shows up against, makes the outline wave
    expect(api.level.current).toBeGreaterThan(0.1)
  })

  it('does not read the microphone while the twin speaks, nor for a moment after: its own voice does not wave the outline', async () => {
    const view = await mount()
    await call()
    view.rerender(<Harness muted />)
    room = 'talk' // its own voice
    await tick(2500)
    expect(state()).toBe('calm') // the plain ring: the reading is not looked at
    expect(api.level.current).toBe(0)
    view.rerender(<Harness />)
    await tick(MUTE_TAIL_MS - 100)
    expect(state()).toBe('calm') // its voice is still fading in the room
    await tick(500)
    expect(state()).toBe('voice') // now it is read
  })

  it('lets the recogniser wave the outline while the twin speaks, for someone who talks over it', async () => {
    const view = await mount()
    await call()
    view.rerender(<Harness muted />)
    await tick(1000)
    expect(state()).toBe('calm')
    act(() => api.heard()) // words over its voice
    expect(state()).toBe('voice')
    expect(api.level.current).toBeGreaterThanOrEqual(WORDS_LEVEL)
  })

  it('closes the microphone at the end of listening even while the twin is speaking', async () => {
    const view = await mount()
    view.rerender(<Harness muted />)
    view.rerender(<Harness muted listening={false} />)
    expect(tracks[0]!.stop).toHaveBeenCalled()
    expect(audios[0]!.closed).toBe(true)
  })

  it('without the microphone, uses the recogniser hearing words to know somebody is talking, and to wave', async () => {
    getUserMedia.mockReset().mockRejectedValue(new DOMException('no', 'NotAllowedError'))
    await mount()
    await call()
    for (let i = 0; i < 10; i++) { await tick(1000); act(() => api.heard()) }
    expect(state()).toBe('voice') // ten seconds of talking, and it has stayed out
    await tick(CALL_SILENCE_MS + 200)
    expect(state()).toBe('off') // and goes when the words stop
  })

  it('treats a page whose audio is not allowed to run yet as having no microphone reading', async () => {
    audioState = 'suspended' // no click or key press on the page since it loaded
    await mount()
    await call()
    room = 'talk'
    await tick(1000)
    expect(state()).toBe('calm') // the silent analyser must not be believed
    act(() => api.heard())
    expect(state()).toBe('voice') // the recogniser stands in
    audioState = 'running' // the first click lets it run
    await tick(500)
    expect(state()).toBe('voice') // and the reading is used again
  })

  it('works with no microphone support at all', async () => {
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true })
    await mount()
    await call()
    expect(state()).toBe('voice')
    await tick(CALL_SILENCE_MS + 200)
    expect(state()).toBe('off')
  })
})

// ---------------------------------------------------------------------------------------------------------------------
// The picture: a plain ring, and a waving one
// ---------------------------------------------------------------------------------------------------------------------
describe('holding the ring while it waits for a request', () => {
  it('stays out past the usual three seconds while held, then goes a few seconds after it is let go', async () => {
    await mount()
    await call()
    act(() => api.hold(true))
    await tick(CALL_SILENCE_MS + 6000)
    expect(state()).toBe('calm') // nobody has talked for nine seconds, and it is still out
    act(() => api.hold(false))
    await tick(CALL_SILENCE_MS - 500)
    expect(state()).toBe('calm') // the usual count starts when it is let go
    await tick(700)
    expect(state()).toBe('off')
  })

  it('is ended at once by stop even while held, and a later call is not held on to', async () => {
    await mount()
    await call()
    act(() => api.hold(true))
    act(() => api.stop())
    expect(state()).toBe('off')
    await call()
    await tick(CALL_SILENCE_MS + 500)
    expect(state()).toBe('off')
  })

  it('still waves for a voice while held, and goes back to the plain ring when it stops', async () => {
    await mount()
    await call()
    act(() => api.hold(true))
    await tick(1000)
    expect(state()).toBe('calm')
    room = 'talk'
    await tick(300)
    expect(state()).toBe('voice')
  })
})

describe('the outline', () => {
  const C = CALL_RING_BOX / 2
  let frameCallbacks: FrameRequestCallback[] = []
  let now = 0
  let maxR = 0
  let minR = Infinity
  let fills = 0

  const fakeContext = () => {
    const see = (x: number, y: number) => { const r = Math.hypot(x - C, y - C); maxR = Math.max(maxR, r); minR = Math.min(minR, r) }
    return {
      setTransform() {}, clearRect() {}, beginPath() {}, closePath() {}, addColorStop() {},
      moveTo: see, lineTo: see, fill() { fills += 1 },
      createConicGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }),
      fillStyle: '', globalAlpha: 1,
    }
  }
  /** Runs `n` frames and says how far out the outline reached at its furthest in that time. */
  const reach = (n: number) => {
    maxR = 0
    for (let i = 0; i < n; i++) {
      const cbs = frameCallbacks.splice(0)
      now += 16.7
      cbs.forEach((cb) => cb(now))
    }
    return maxR
  }
  const motion = (reduce: boolean) => Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: reduce }), configurable: true, writable: true })

  beforeEach(() => {
    vi.useRealTimers()
    frameCallbacks = []
    now = performance.now()
    maxR = 0
    minR = Infinity
    fills = 0
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frameCallbacks.push(cb); return frameCallbacks.length })
    vi.stubGlobal('cancelAnimationFrame', () => {})
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(fakeContext() as never)
    motion(false)
  })
  afterEach(() => { vi.unstubAllGlobals(); delete (window as unknown as { matchMedia?: unknown }).matchMedia })

  it('is the plain gradient ring when nobody is talking, however loud the microphone', () => {
    const level = { current: 1 }
    render(<CallRing speaking={false} level={level} leaving={false} />)
    expect(reach(120)).toBeLessThan(31.5) // the ring the chat shows is 31px out
    expect(fills).toBeGreaterThan(0)
  })

  it('waves, further out, taller the louder the voice is', () => {
    const level = { current: 0.25 }
    const view = render(<CallRing speaking level={level} leaving={false} />)
    reach(60)
    const soft = reach(150)
    level.current = 1
    reach(60)
    const loud = reach(150)
    expect(soft).toBeGreaterThan(33)
    expect(loud).toBeGreaterThan(soft + 4)
    expect(loud).toBeLessThan(CALL_RING_BOX / 2) // and always inside its canvas, so no wave is cut off
    view.unmount()
  })

  it('settles back to the plain ring when the talking stops', () => {
    const level = { current: 1 }
    const view = render(<CallRing speaking level={level} leaving={false} />)
    expect(reach(90)).toBeGreaterThan(40)
    view.rerender(<CallRing speaking={false} level={level} leaving={false} />)
    reach(150)
    expect(reach(20)).toBeLessThan(31.5)
  })

  it('never draws on the button itself', () => {
    const level = { current: 1 }
    render(<CallRing speaking level={level} leaving={false} />)
    reach(400)
    expect(minR).toBeGreaterThanOrEqual(24)
  })

  it('stays a still, plain ring for people who ask for less motion', () => {
    motion(true)
    const level = { current: 1 }
    render(<CallRing speaking level={level} leaving={false} />)
    expect(reach(120)).toBeLessThan(31.5)
  })

  it('is marked while it is on its way out, so it can fade', () => {
    const level = { current: 0 }
    const view = render(<CallRing speaking={false} level={level} leaving={false} />)
    expect(view.container.querySelector('canvas')).not.toHaveAttribute('data-leaving')
    view.rerender(<CallRing speaking={false} level={level} leaving />)
    expect(view.container.querySelector('canvas')).toHaveAttribute('data-leaving')
  })

  it('draws nothing, and does not fail, where the browser has no canvas', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const level = { current: 1 }
    expect(() => render(<CallRing speaking level={level} leaving={false} />)).not.toThrow()
  })
})
