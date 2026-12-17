import { act, cleanup, render, screen } from '@testing-library/react'
import { useWakeStatus, useWakeWord } from '../../src/features/ai-assistant/wake'

/** A stand-in for the browser's speech recogniser that the test can speak into. */
class FakeRec {
  static all: FakeRec[] = []
  continuous = false
  interimResults = false
  lang = ''
  started = 0
  aborted = false
  onresult: ((e: unknown) => void) | null = null
  onend: (() => void) | null = null
  onerror: ((e: { error?: string }) => void) | null = null
  constructor() { FakeRec.all.push(this) }
  start() { this.started += 1 }
  stop() { /* not used */ }
  abort() { this.aborted = true }
  say(text: string) { this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: false })] }) }
  fail(error: string) { this.onerror?.({ error }) }
  finish() { this.onend?.() }
}
const last = () => FakeRec.all[FakeRec.all.length - 1]

function Harness({ active, name = 'TaskFlow AI', onHeard, onBlocked = () => {} }: { active: boolean; name?: string; onHeard: () => void; onBlocked?: () => void }) {
  useWakeWord({ active, name, onHeard, onBlocked })
  return <p data-testid="status">{useWakeStatus()}</p>
}

beforeEach(() => {
  FakeRec.all = []
  ;(window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition = FakeRec
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
})

describe('listening for the twin\'s name', () => {
  it('does not touch the microphone unless it is switched on', () => {
    render(<Harness active={false} onHeard={() => {}} />)
    expect(FakeRec.all).toHaveLength(0)
  })

  it('listens continuously once it is on, and says so', () => {
    render(<Harness active onHeard={() => {}} />)
    expect(FakeRec.all).toHaveLength(1)
    expect(last().started).toBe(1)
    expect(last().continuous).toBe(true)
    expect(last().interimResults).toBe(true)
    expect(screen.getByTestId('status')).toHaveTextContent('listening')
  })

  it('reacts when its name is said, and only once for the same call', () => {
    const heard = vi.fn()
    render(<Harness active onHeard={heard} />)
    act(() => last().say('hey task flow'))
    expect(heard).not.toHaveBeenCalled() // half a name is not the name
    act(() => last().say('hey task flow a i'))
    expect(heard).toHaveBeenCalledTimes(1)
    act(() => last().say('hey task flow a i what is on today')) // the same words arriving again as they are recognised
    expect(heard).toHaveBeenCalledTimes(1)
    const later = Date.now() + 5000
    vi.spyOn(Date, 'now').mockReturnValue(later)
    act(() => last().say('taskflow ai'))
    expect(heard).toHaveBeenCalledTimes(2) // a new call, a few seconds on
  })

  it('ignores speech that is not its name', () => {
    const heard = vi.fn()
    render(<Harness active onHeard={heard} />)
    act(() => last().say('open my task list and check the flow of work'))
    act(() => last().say('the maximum'))
    expect(heard).not.toHaveBeenCalled()
  })

  it('answers to whatever name the user gave it, even if that changes while listening', () => {
    const heard = vi.fn()
    const view = render(<Harness active name="Nova" onHeard={heard} />)
    act(() => last().say('hello taskflow ai'))
    expect(heard).not.toHaveBeenCalled()
    act(() => last().say('hey nova'))
    expect(heard).toHaveBeenCalledTimes(1)
    view.rerender(<Harness active name="Orion" onHeard={heard} />)
    expect(FakeRec.all).toHaveLength(1) // a new name does not restart the listening
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5000)
    act(() => last().say('orion'))
    expect(heard).toHaveBeenCalledTimes(2)
  })

  it('starts a new session when the browser ends one, as it does every minute or so', async () => {
    vi.useFakeTimers()
    render(<Harness active onHeard={() => {}} />)
    act(() => last().finish())
    expect(FakeRec.all).toHaveLength(1)
    act(() => { vi.advanceTimersByTime(300) })
    expect(FakeRec.all).toHaveLength(2)
    expect(last().started).toBe(1)
  })

  it('stops listening the moment it is switched off, or the chat opens', () => {
    const heard = vi.fn()
    const view = render(<Harness active onHeard={heard} />)
    const rec = last()
    view.rerender(<Harness active={false} onHeard={heard} />)
    expect(rec.aborted).toBe(true)
    act(() => rec.say('task flow ai')) // anything still in flight is ignored
    expect(heard).not.toHaveBeenCalled()
    vi.useFakeTimers()
    act(() => rec.finish())
    act(() => { vi.advanceTimersByTime(3000) })
    expect(FakeRec.all).toHaveLength(1) // and it does not start again by itself
  })

  it('gives up, and says the microphone is blocked, if the browser refuses it', () => {
    vi.useFakeTimers()
    const blocked = vi.fn()
    render(<Harness active onHeard={() => {}} onBlocked={blocked} />)
    act(() => last().fail('not-allowed'))
    expect(blocked).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('status')).toHaveTextContent('blocked')
    act(() => last().finish())
    act(() => { vi.advanceTimersByTime(5000) })
    expect(FakeRec.all).toHaveLength(1) // no nagging for permission again
  })

  it('carries on through silence, and gives up after repeated real errors', () => {
    vi.useFakeTimers()
    render(<Harness active onHeard={() => {}} />)
    act(() => last().fail('no-speech')) // silence is normal
    act(() => last().finish())
    act(() => { vi.advanceTimersByTime(300) })
    expect(FakeRec.all).toHaveLength(2)
    for (let i = 0; i < 5; i++) {
      act(() => last().fail('network'))
      act(() => last().finish())
      act(() => { vi.advanceTimersByTime(2100) })
    }
    expect(screen.getByTestId('status')).toHaveTextContent('trouble')
    const count = FakeRec.all.length
    act(() => { vi.advanceTimersByTime(10000) })
    expect(FakeRec.all).toHaveLength(count) // stopped trying
  })

  it('does nothing where the browser has no speech recognition', () => {
    delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
    const view = render(<Harness active onHeard={() => {}} />)
    expect(FakeRec.all).toHaveLength(0)
    view.unmount()
  })
})
