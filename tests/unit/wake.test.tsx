import { act, cleanup, render, screen } from '@testing-library/react'
import { useWakeStatus, useWakeWord } from '../../src/features/ai-assistant/wake'
import { WAKE_NAMES } from '../../src/lib/wakeWord'
import * as voice from '../../src/features/ora/voice'

/** A stand-in for the browser's speech recogniser that the test can speak into. */
class FakeRec {
  static all: FakeRec[] = []
  continuous = false
  interimResults = false
  maxAlternatives = 1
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
  /** What it heard, best guess first, then any other guesses at the same words. */
  /** A sentence the recogniser has finished with: the one that is acted on. */
  final(text: string, ...otherGuesses: string[]) { this.onresult?.({ resultIndex: 0, results: [Object.assign([text, ...otherGuesses].map((transcript) => ({ transcript })), { isFinal: true })] }) }
  say(text: string, ...otherGuesses: string[]) { this.onresult?.({ resultIndex: 0, results: [Object.assign([text, ...otherGuesses].map((transcript) => ({ transcript })), { isFinal: false })] }) }
  fail(error: string) { this.onerror?.({ error }) }
  finish() { this.onend?.() }
}
const last = () => FakeRec.all[FakeRec.all.length - 1]

type Ask = ReturnType<typeof useWakeWord>['listenForCommand']
let ask: Ask = () => {}
function Harness({ active, names = WAKE_NAMES, onHeard, onSpeech, onCommand, onNameOnly, onBlocked = () => {} }: { active: boolean; names?: readonly string[]; onHeard: () => void; onSpeech?: () => void; onCommand?: (text: string) => void; onNameOnly?: () => void; onBlocked?: () => void }) {
  ask = useWakeWord({ active, names, onHeard, onSpeech, onCommand, onNameOnly, onBlocked }).listenForCommand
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

  it('says when it picks up any words at all, whatever they are, but not when it picks up nothing', () => {
    const speech = vi.fn()
    render(<Harness active onHeard={() => {}} onSpeech={speech} />)
    act(() => last().say('   '))
    expect(speech).not.toHaveBeenCalled()
    act(() => last().say('what is on my calendar'))
    act(() => last().say('what is on my calendar today'))
    expect(speech).toHaveBeenCalledTimes(2)
  })

  it('asks the recogniser for more than one guess, and reacts if the name is only in a lesser one (music or noise about)', () => {
    const heard = vi.fn()
    render(<Harness active onHeard={heard} />)
    expect(last().maxAlternatives).toBeGreaterThan(1)
    act(() => last().say('hey or a', 'hey ora', 'hay Laura'))
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('does not join words from different guesses, nor react to a guess that only sounds a little like the name', () => {
    const heard = vi.fn()
    render(<Harness active onHeard={heard} />)
    act(() => last().say('tea or', 'a coffee', 'aurora'))
    expect(heard).not.toHaveBeenCalled()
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
    act(() => { vi.advanceTimersByTime(1) }) // at once: no stretch in which the name would be missed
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

describe('a request said to it', () => {
  it('hands on what was said after the name, once the sentence is finished, and not while it is still being recognised', () => {
    const command = vi.fn()
    render(<Harness active onHeard={() => {}} onCommand={command} />)
    act(() => last().say('hey ora what is on today'))
    expect(command).not.toHaveBeenCalled()
    act(() => last().final('hey ora what is on today'))
    expect(command).toHaveBeenCalledTimes(1)
    expect(command).toHaveBeenCalledWith('what is on today')
  })

  it('finds the request in a lesser guess when the best one missed the name', () => {
    const command = vi.fn()
    render(<Harness active onHeard={() => {}} onCommand={command} />)
    act(() => last().final('hey or a what is on today', 'hey ora what is on today'))
    expect(command).toHaveBeenCalledWith('what is on today')
  })

  it('says so when only the name was said, and does not hand on anything', () => {
    const command = vi.fn()
    const nameOnly = vi.fn()
    render(<Harness active onHeard={() => {}} onCommand={command} onNameOnly={nameOnly} />)
    act(() => last().final('ora'))
    expect(nameOnly).toHaveBeenCalledTimes(1)
    expect(command).not.toHaveBeenCalled()
  })

  it('ignores a finished sentence that is not for it', () => {
    const command = vi.fn()
    const nameOnly = vi.fn()
    render(<Harness active onHeard={() => {}} onCommand={command} onNameOnly={nameOnly} />)
    act(() => last().final('do you want tea or a coffee'))
    expect(command).not.toHaveBeenCalled()
    expect(nameOnly).not.toHaveBeenCalled()
  })

  it('takes the next finished sentence as the request, without the name, after it asked "yes?"', () => {
    const command = vi.fn()
    render(<Harness active onHeard={() => {}} onCommand={command} />)
    act(() => ask(8000))
    act(() => last().final('add milk to my shopping list'))
    expect(command).toHaveBeenCalledWith('add milk to my shopping list')
    act(() => last().final('and then something else')) // the window closes after one request
    expect(command).toHaveBeenCalledTimes(1)
  })

  it('stops taking sentences as requests once that time is over', () => {
    const command = vi.fn()
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
    render(<Harness active onHeard={() => {}} onCommand={command} />)
    act(() => ask(8000))
    now.mockReturnValue(1_000_000 + 9000)
    act(() => last().final('add milk to my shopping list'))
    expect(command).not.toHaveBeenCalled()
  })

  it('keeps the window open when the recogniser restarts, which it does while ORA speaks', () => {
    vi.useFakeTimers()
    const command = vi.fn()
    render(<Harness active onHeard={() => {}} onCommand={command} />)
    act(() => ask(8000))
    act(() => last().finish())
    act(() => { vi.advanceTimersByTime(1) })
    expect(FakeRec.all).toHaveLength(2)
    act(() => last().final('what is on today'))
    expect(command).toHaveBeenCalledWith('what is on today')
  })

  it('does not take its own voice for the person: nothing is acted on while it is speaking', () => {
    const command = vi.fn()
    const heard = vi.fn()
    render(<Harness active onHeard={heard} onCommand={command} />)
    const speaking = vi.spyOn(voice, 'isSpeaking').mockReturnValue(true)
    act(() => ask(8000))
    act(() => last().final('hey ora you have two tasks today'))
    expect(command).not.toHaveBeenCalled()
    expect(heard).not.toHaveBeenCalled()
    speaking.mockReturnValue(false)
    act(() => last().final('hey ora what is on today'))
    expect(command).toHaveBeenCalledTimes(1)
  })
})
