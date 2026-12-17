import { act, cleanup, render, screen } from '@testing-library/react'
import { useWakeHeard, useWakeStatus, useWakeWord } from '../../src/features/ai-assistant/wake'
import { WAKE_NAMES } from '../../src/lib/wakeWord'

/** A stand-in for the browser's speech recogniser that the test can speak into. */
class FakeRec {
  static all: FakeRec[] = []
  continuous = false
  interimResults = false
  lang = ''
  started = 0
  aborted = false
  onaudiostart: (() => void) | null = null
  onresult: ((e: unknown) => void) | null = null
  onend: (() => void) | null = null
  onerror: ((e: { error?: string }) => void) | null = null
  constructor() { FakeRec.all.push(this) }
  start() { this.started += 1 }
  stop() { /* not used */ }
  abort() { this.aborted = true }
  audio() { this.onaudiostart?.() }
  say(text: string) { this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: false })] }) }
  fail(error: string) { this.onerror?.({ error }) }
  finish() { this.onend?.() }
}
const last = () => FakeRec.all[FakeRec.all.length - 1]

function Harness({ active, names = WAKE_NAMES, onHeard, onBlocked = () => {} }: { active: boolean; names?: readonly string[]; onHeard: () => void; onBlocked?: () => void }) {
  useWakeWord({ active, names, onHeard, onBlocked })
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

  it('listens continuously once it is on, and only says "listening" when the browser confirms the microphone is on', () => {
    render(<Harness active onHeard={() => {}} />)
    expect(FakeRec.all).toHaveLength(1)
    expect(last().started).toBe(1)
    expect(last().continuous).toBe(true)
    expect(last().interimResults).toBe(true)
    // asked, but the browser may still be showing its permission prompt
    expect(screen.getByTestId('status')).toHaveTextContent('starting')
    act(() => last().audio())
    expect(screen.getByTestId('status')).toHaveTextContent('listening')
  })

  it('is "paused", not "listening", once it stops for the chat or a background tab', () => {
    const view = render(<Harness active onHeard={() => {}} />)
    act(() => last().audio())
    expect(screen.getByTestId('status')).toHaveTextContent('listening')
    view.rerender(<Harness active={false} onHeard={() => {}} />)
    expect(screen.getByTestId('status')).toHaveTextContent('paused')
    view.rerender(<Harness active onHeard={() => {}} />) // and back to asking again
    expect(screen.getByTestId('status')).toHaveTextContent('starting')
  })

  it('keeps what it heard only while something on screen is showing it', () => {
    function Heard() { return <p data-testid="heard">{useWakeHeard()}</p> }
    const view = render(<Harness active onHeard={() => {}} />)
    act(() => last().say('some words said before anyone was looking'))
    const watching = render(<Heard />)
    expect(screen.getByTestId('heard')).toHaveTextContent('') // not kept
    act(() => last().say('what is on my calendar'))
    expect(screen.getByTestId('heard')).toHaveTextContent('what is on my calendar')
    watching.unmount()
    const again = render(<Heard />)
    expect(screen.getByTestId('heard')).toHaveTextContent('') // forgotten when the display went away
    again.unmount()
    view.unmount()
  })

  it('reacts when its name is said, and only once for the same call', () => {
    const heard = vi.fn()
    render(<Harness active onHeard={heard} />)
    act(() => last().say('hey there, what is the time'))
    expect(heard).not.toHaveBeenCalled()
    act(() => last().say('hey ora'))
    expect(heard).toHaveBeenCalledTimes(1)
    act(() => last().say('hey ora what is on today')) // the same words arriving again as they are recognised
    expect(heard).toHaveBeenCalledTimes(1)
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5000)
    act(() => last().say('ora'))
    expect(heard).toHaveBeenCalledTimes(2) // a new call, a few seconds on
  })

  it('also reacts to the way recognisers usually write ORA, which sounds like "aura"', () => {
    const heard = vi.fn()
    render(<Harness active onHeard={heard} />)
    act(() => last().say('hey aura are you there'))
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('ignores speech that is not its name', () => {
    const heard = vi.fn()
    render(<Harness active onHeard={heard} />)
    act(() => last().say('do you want tea or a coffee'))
    act(() => last().say('open my task list and check the oral exam'))
    act(() => last().say('the aurora over the orange hills'))
    expect(heard).not.toHaveBeenCalled()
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
