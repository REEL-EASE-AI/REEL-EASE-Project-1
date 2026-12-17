import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MicTestPanel } from '../../src/features/ora/sections/VoiceListening'
import { RecognitionTest } from '../../src/features/ora/sections/Recognition'
import { DEFAULT_DEVICE, normaliseOra } from '../../src/features/ora/oraSettings'
import { OraContext } from '../../src/features/ora/ui'
import { LevelWave } from '../../src/features/ora/LevelWave'
import { ringAt } from '../../src/features/ai-assistant/ringColours'

/** The microphone test and the recognition test, with a pretend microphone and a pretend speech recogniser. */

const withOra = (ui: ReactNode, account: Record<string, unknown> = {}, device: Record<string, unknown> = {}) => (
  <OraContext.Provider value={{ account: normaliseOra(account), save: async () => true, device: { ...DEFAULT_DEVICE, ...device }, setDevice: () => {} }}>{ui}</OraContext.Provider>
)

// ------------------------------------------------------------------------------ the microphone
let dbNow = -95
let reading = 0
const stopTrack = vi.fn()
const getUserMedia = vi.fn()
const BAND_BINS = 78 // bins of the pretend spectrum inside the speech range (200 to 3800 Hz)
let audios: FakeAudio[] = []
class FakeAnalyser {
  fftSize = 0
  smoothingTimeConstant = 1
  frequencyBinCount = 512
  getFloatFrequencyData(spectrum: Float32Array) {
    // Speech is never steady: it swings by several dB from one reading to the next.
    const swing = dbNow > -80 ? (reading++ % 2 ? 0 : -7) : 0
    spectrum.fill(dbNow + swing - 10 * Math.log10(BAND_BINS))
  }
}
class FakeAudio {
  closed = false
  sampleRate = 48000
  state: AudioContextState = 'running'
  constructor() { audios.push(this) }
  resume() { return Promise.resolve() }
  createAnalyser() { return new FakeAnalyser() }
  createMediaStreamSource() { return { connect() {} } }
  close() { this.closed = true; return Promise.resolve() }
}
/** A pretend canvas that remembers what was painted in the latest frame. */
function canvasDouble() {
  let current: Array<{ fill: string; alpha: number; h: number }> = []
  let height = 0
  const ctx = {
    fillStyle: '' as string, globalAlpha: 1,
    setTransform() {}, clearRect() { current = [] }, beginPath() {},
    roundRect(_x: number, _y: number, _w: number, h: number) { height = h },
    fill() { current.push({ fill: String(ctx.fillStyle), alpha: ctx.globalAlpha, h: height }) },
  }
  return { ctx, frame: () => current }
}
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

describe('microphone test', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    dbNow = -95
    reading = 0
    audios = []
    stopTrack.mockReset()
    getUserMedia.mockReset().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] })
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true })
    ;(window as unknown as { AudioContext: unknown }).AudioContext = FakeAudio
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(canvasDouble().ctx as never)
  })
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

  const start = async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    await user.click(screen.getByRole('button', { name: 'Test microphone' }))
    await tick(100)
    return user
  }

  it('opens the microphone only when asked, with the processing the person chose, and shows a level while it listens', async () => {
    render(withOra(<MicTestPanel />, { noiseReduction: true, echoCancellation: false }))
    expect(getUserMedia).not.toHaveBeenCalled()
    await start()
    expect(getUserMedia).toHaveBeenCalledWith({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: false } })
    expect(screen.getByRole('meter', { name: 'Microphone level' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/Say something/)
  })

  it('says when it hears a voice, and at the end that the microphone works, then lets go of the microphone', async () => {
    render(withOra(<MicTestPanel />))
    await start()
    await tick(3000) // a quiet room first: that is what a voice is measured against
    dbNow = -45
    await tick(1000)
    expect(screen.getByRole('status')).toHaveTextContent(/Hearing a voice/)
    await tick(12000)
    expect(screen.getByRole('status')).toHaveTextContent(/microphone works/)
    expect(stopTrack).toHaveBeenCalled()
    expect(audios.every((a) => a.closed)).toBe(true)
    expect(screen.getByRole('button', { name: 'Test microphone' })).toBeEnabled()
  })

  it('says so when there is only a steady sound and no voice', async () => {
    render(withOra(<MicTestPanel />))
    await start()
    await tick(2000)
    dbNow = -40
    // a steady hum never swings, so it is not speech (the same rule as the outline's)
    const steady = vi.spyOn(FakeAnalyser.prototype, 'getFloatFrequencyData').mockImplementation(function (spectrum: Float32Array) { spectrum.fill(-40 - 10 * Math.log10(BAND_BINS)) })
    await tick(14000)
    steady.mockRestore()
    expect(screen.getByRole('status')).toHaveTextContent(/hears sound, but never clearly a voice/)
  })

  it('says when it heard nothing at all', async () => {
    render(withOra(<MicTestPanel />))
    await start()
    await tick(15500)
    expect(screen.getByRole('status')).toHaveTextContent(/heard nothing/)
  })

  it('goes back to the start, with no verdict, when stopped before the microphone opened', async () => {
    let give: (s: unknown) => void = () => {}
    getUserMedia.mockReset().mockReturnValue(new Promise((r) => { give = r })) // the permission prompt is still open
    render(withOra(<MicTestPanel />))
    const user = await start()
    await user.click(screen.getByRole('button', { name: 'Stop test' }))
    give({ getTracks: () => [{ stop: stopTrack }] })
    await tick(200)
    expect(screen.getByRole('button', { name: 'Test microphone' })).toBeEnabled()
    expect(screen.queryByRole('meter')).not.toBeInTheDocument()
    expect(stopTrack).toHaveBeenCalled() // the microphone that opened late was let go at once
  })

  it('explains a blocked microphone, and a missing one', async () => {
    getUserMedia.mockReset().mockRejectedValue(new DOMException('no', 'NotAllowedError'))
    render(withOra(<MicTestPanel />))
    await start()
    expect(screen.getByRole('alert')).toHaveTextContent(/blocked for this site/)
    cleanup()
    getUserMedia.mockReset().mockRejectedValue(new DOMException('none', 'NotFoundError'))
    render(withOra(<MicTestPanel />))
    await start()
    expect(screen.getByRole('alert')).toHaveTextContent(/No microphone was found/)
  })

  it('cannot be started while the microphone is switched off for this device', () => {
    render(withOra(<MicTestPanel />, {}, { micAllowed: false }))
    expect(screen.getByRole('button', { name: 'Test microphone' })).toBeDisabled()
    expect(getUserMedia).not.toHaveBeenCalled()
  })

  it('lets go of the microphone when the screen goes away mid-test', async () => {
    render(withOra(<MicTestPanel />))
    await start()
    cleanup()
    expect(stopTrack).toHaveBeenCalled()
    expect(audios.every((a) => a.closed)).toBe(true)
  })
})

// ------------------------------------------------------------------------------ speech recognition
class Rec {
  static last: Rec
  lang = ''; continuous = true; interimResults = false; maxAlternatives = 0
  onaudiostart: (() => void) | null = null
  onresult: ((e: unknown) => void) | null = null
  onend: (() => void) | null = null
  onerror: ((e: { error?: string }) => void) | null = null
  started = false; aborted = false
  constructor() { Rec.last = this }
  start() { this.started = true }
  stop() { this.onend?.() }
  abort() { this.aborted = true }
  say(text: string) { this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: true })] }) }
}

describe('recognition test', () => {
  beforeEach(() => { ;(window as unknown as { webkitSpeechRecognition: unknown }).webkitSpeechRecognition = Rec })
  afterEach(() => { cleanup(); delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition })

  it('listens in the chosen language, and shows what it heard and what would be written, with their words applied', async () => {
    const user = userEvent.setup()
    render(withOra(<RecognitionTest />, { language: 'en-NG', vocabulary: ['Ada'], pronunciations: [{ heard: 'or a', write: 'ORA' }] }))
    await user.click(screen.getByRole('button', { name: 'Start test' }))
    expect(Rec.last.started).toBe(true)
    expect(Rec.last.lang).toBe('en-NG')
    act(() => Rec.last.onaudiostart?.())
    expect(screen.getByRole('status')).toHaveTextContent(/Listening/)
    act(() => Rec.last.say('um ask or a to remind me to call ada tomorrow'))
    expect(screen.getByText('um ask or a to remind me to call ada tomorrow')).toBeInTheDocument()
    expect(screen.getByText('Ask ORA to remind me to call Ada tomorrow.')).toBeInTheDocument()
  })

  it('tells the person what went wrong in words', async () => {
    const user = userEvent.setup()
    render(withOra(<RecognitionTest />))
    await user.click(screen.getByRole('button', { name: 'Start test' }))
    act(() => Rec.last.onerror?.({ error: 'network' }))
    expect(screen.getByRole('alert')).toHaveTextContent(/internet connection/)
    expect(screen.getByRole('button', { name: 'Start test' })).toBeEnabled()
  })

  it('says when nothing was heard', async () => {
    const user = userEvent.setup()
    render(withOra(<RecognitionTest />))
    await user.click(screen.getByRole('button', { name: 'Start test' }))
    act(() => Rec.last.onend?.())
    expect(screen.getByRole('alert')).toHaveTextContent(/Nothing was heard/)
  })

  it('stops listening when the screen goes away', async () => {
    const user = userEvent.setup()
    render(withOra(<RecognitionTest />))
    await user.click(screen.getByRole('button', { name: 'Start test' }))
    const r = Rec.last
    cleanup()
    expect(r.aborted).toBe(true)
  })

  it('cannot start with the microphone off, and says so where there is no recognition at all', () => {
    render(withOra(<RecognitionTest />, {}, { micAllowed: false }))
    expect(screen.getByRole('button', { name: 'Start test' })).toBeDisabled()
    cleanup()
    delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
    render(withOra(<RecognitionTest />))
    expect(screen.getByText(/no speech recognition/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start test' })).not.toBeInTheDocument()
  })
})

// ------------------------------------------------------------------------------ the waveform
describe('level wave', () => {
  let frames: FrameRequestCallback[] = []
  let clock = 0
  let paint = canvasDouble()
  const cancel = vi.fn()
  /** Runs n animation frames, ms apart. */
  const step = (n: number, ms = 20) => { for (let i = 0; i < n; i++) { const cbs = frames.splice(0); clock += ms; cbs.forEach((cb) => cb(clock)) } }
  const wave = (level: number, voice: boolean, active = true) => <LevelWave label="Microphone level" level={level} voice={voice} active={active} />
  const bars = () => paint.frame().filter((d) => d.h > 3.5)
  const dark = (on: boolean) => document.documentElement.classList.toggle('dark', on)
  const theme = (vars: Record<string, string>) => vi.spyOn(window, 'getComputedStyle').mockReturnValue({ getPropertyValue: (n: string) => vars[n] ?? '' } as never)

  beforeEach(() => {
    frames = []; clock = 1000; cancel.mockReset(); paint = canvasDouble()
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.push(cb); return frames.length })
    vi.stubGlobal('cancelAnimationFrame', cancel)
    vi.spyOn(performance, 'now').mockImplementation(() => clock)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(paint.ctx as never)
    vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockReturnValue(300)
    vi.spyOn(HTMLCanvasElement.prototype, 'clientHeight', 'get').mockReturnValue(48)
  })
  afterEach(() => { cleanup(); dark(false); vi.unstubAllGlobals(); vi.restoreAllMocks() })

  it('is a meter that says how loud it is, with no background of its own', () => {
    render(wave(0.8, true))
    const meter = screen.getByRole('meter', { name: 'Microphone level' })
    expect(meter).toHaveAttribute('aria-valuenow', '80')
    expect(meter).toHaveClass('bg-transparent')
  })

  it('in dark mode is painted in the colours of the outline round the assistant button, not one flat colour', () => {
    dark(true)
    render(wave(0.9, true))
    step(200)
    const colours = new Set(paint.frame().map((d) => d.fill))
    expect(colours.size).toBeGreaterThan(5)
    const grid = Array.from({ length: 2001 }, (_, i) => ringAt(i / 2000))
    for (const c of colours) {
      const [r, g, b] = c.match(/\d+/g)!.map(Number) as [number, number, number]
      const nearest = Math.min(...grid.map((q) => Math.hypot(q[0] - r, q[1] - g, q[2] - b)))
      expect(nearest).toBeLessThan(3) // every colour lies on the outline's gradient
    }
  })

  it('in light mode is the app\'s blue on silence-grey dots, with no gradient', () => {
    theme({ '--accent': '10 20 30', '--ink3': '1 2 3' })
    const view = render(wave(0.9, true))
    step(200)
    expect(new Set(bars().map((d) => d.fill))).toEqual(new Set(['rgb(10 20 30)']))
    view.rerender(wave(0, false))
    step(300)
    expect(new Set(paint.frame().map((d) => d.fill))).toEqual(new Set(['rgb(1 2 3)'])) // silence is a grey dot
  })

  it('follows a change of theme while it runs', () => {
    theme({ '--accent': '10 20 30', '--ink3': '1 2 3' })
    render(wave(0.9, true))
    step(200)
    expect(new Set(paint.frame().map((d) => d.fill))).toEqual(new Set(['rgb(10 20 30)']))
    dark(true)
    step(200)
    expect(new Set(paint.frame().map((d) => d.fill)).size).toBeGreaterThan(5)
  })

  it.each([[false, 2], [true, 3]])('draws taller bars for louder sound, and dots where it hears nothing (dark mode: %s)', (isDark, dotHeight) => {
    dark(isDark)
    const view = render(wave(0.9, true))
    step(200)
    expect(Math.max(...bars().map((d) => d.h))).toBeGreaterThan(30) // about nine tenths of the height
    view.rerender(wave(0, false))
    step(300) // longer than the wave is wide, so the old loud part has scrolled away
    expect(bars()).toHaveLength(0)
    expect(paint.frame().length).toBeGreaterThan(20) // a whole row of dots, not an empty box
    expect(paint.frame().every((d) => d.h === dotHeight)).toBe(true)
  })

  it.each([false, true])('shows sound that is not a voice paler than a voice (dark mode: %s)', (isDark) => {
    dark(isDark)
    const view = render(wave(0.7, true))
    step(200)
    const voiceAlpha = Math.max(...bars().map((d) => d.alpha))
    view.rerender(wave(0.7, false))
    step(300)
    const soundAlpha = Math.max(...bars().map((d) => d.alpha))
    expect(voiceAlpha).toBeGreaterThan(0.85)
    expect(soundAlpha).toBeLessThan(voiceAlpha * 0.6)
  })

  it('stops moving, and keeps the picture, when the test ends', () => {
    const view = render(wave(0.9, true))
    step(100)
    view.rerender(wave(0, false, false))
    step(3)
    const kept = paint.frame().length
    expect(frames).toHaveLength(0) // no more frames are asked for
    expect(bars().length).toBeGreaterThan(0)
    step(30)
    expect(paint.frame()).toHaveLength(kept)
  })

  it('starts from a clean picture when it is started again', () => {
    const view = render(wave(0.9, true))
    step(100)
    view.rerender(wave(0.9, true, false))
    step(3)
    view.rerender(wave(0, false, true))
    step(1)
    expect(bars()).toHaveLength(0) // none of the last run's bars are left
  })

  it('stops asking for frames when it goes away', () => {
    const view = render(wave(0.5, true))
    step(5)
    view.unmount()
    expect(cancel).toHaveBeenCalled()
  })
})
