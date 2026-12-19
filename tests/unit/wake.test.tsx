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
  /** A finished sentence with the recogniser's own idea of how sure it is of it. */
  finalWith(confidence: number, text: string) { this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text, confidence }], { isFinal: true })] }) }
  say(text: string, ...otherGuesses: string[]) { this.onresult?.({ resultIndex: 0, results: [Object.assign([text, ...otherGuesses].map((transcript) => ({ transcript })), { isFinal: false })] }) }
  fail(error: string) { this.onerror?.({ error }) }
  finish() { this.onend?.() }
}
const last = () => FakeRec.all[FakeRec.all.length - 1]

function Harness({ active, names = WAKE_NAMES, conversing, onHeard, onSpeech, onCommand, onNameOnly, onInterrupt, onBlocked = () => {} }: { active: boolean; names?: readonly string[]; conversing?: boolean; onHeard: () => void; onSpeech?: () => void; onCommand?: (text: string, named: boolean) => void; onNameOnly?: (greeting: string) => void; onInterrupt?: () => void; onBlocked?: () => void }) {
  useWakeWord({ active, names, conversing, onHeard, onSpeech, onCommand, onNameOnly, onInterrupt, onBlocked })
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
    expect(command).toHaveBeenCalledWith('what is on today', true)
  })

  it('finds the request in a lesser guess when the best one missed the name', () => {
    const command = vi.fn()
    render(<Harness active onHeard={() => {}} onCommand={command} />)
    act(() => last().final('hey or a what is on today', 'hey ora what is on today'))
    expect(command).toHaveBeenCalledWith('what is on today', true)
  })

  it('takes the name at the end of the sentence as a call too', () => {
    const command = vi.fn()
    render(<Harness active onHeard={() => {}} onCommand={command} />)
    act(() => last().final('what is on today, Aura'))
    expect(command).toHaveBeenCalledWith('what is on today', true)
  })

  it('says so when only the name was said, with the greeting it was given, and does not hand on anything', () => {
    const command = vi.fn()
    const nameOnly = vi.fn()
    render(<Harness active onHeard={() => {}} onCommand={command} onNameOnly={nameOnly} />)
    act(() => last().final('ora'))
    expect(nameOnly).toHaveBeenLastCalledWith('')
    act(() => last().final('hello ora'))
    expect(nameOnly).toHaveBeenLastCalledWith('hello')
    act(() => last().final('hi ora'))
    expect(nameOnly).toHaveBeenLastCalledWith('hi')
    act(() => last().final('ora hello'))
    expect(nameOnly).toHaveBeenLastCalledWith('hello')
    expect(nameOnly).toHaveBeenCalledTimes(4)
    expect(command).not.toHaveBeenCalled()
  })

  it('ignores a finished sentence that is not for it, including one that only has its name in the middle', () => {
    const command = vi.fn()
    const nameOnly = vi.fn()
    render(<Harness active onHeard={() => {}} onCommand={command} onNameOnly={nameOnly} />)
    act(() => last().final('do you want tea or a coffee'))
    act(() => last().final('I love the aura of this place'))
    expect(command).not.toHaveBeenCalled()
    expect(nameOnly).not.toHaveBeenCalled()
  })

  it('does not take its own voice for the person when nobody is in conversation with it: nothing is acted on while it is speaking', () => {
    const command = vi.fn()
    const heard = vi.fn()
    const interrupt = vi.fn()
    render(<Harness active onHeard={heard} onCommand={command} onInterrupt={interrupt} />)
    const speaking = vi.spyOn(voice, 'isSpeaking').mockReturnValue(true)
    act(() => last().final('hey ora you have two tasks today'))
    act(() => last().final('you have two tasks today'))
    act(() => last().say('wait'))
    expect(command).not.toHaveBeenCalled()
    expect(heard).not.toHaveBeenCalled()
    expect(interrupt).not.toHaveBeenCalled()
    speaking.mockReturnValue(false)
    act(() => last().final('hey ora what is on today'))
    expect(command).toHaveBeenCalledTimes(1)
  })
})

/** What is heard while ORA is speaking in a conversation: the microphone stays open, and the browser writes down its own voice too. */
describe('talking over it', () => {
  const SPOKEN = 'You have two tasks today: call Sandra and pay rent.'
  /** ORA is speaking SPOKEN. Returns what the test needs to change it. */
  function speakingAloud() {
    const handlers = { heard: vi.fn(), speech: vi.fn(), command: vi.fn(), nameOnly: vi.fn(), interrupt: vi.fn() }
    render(<Harness active conversing onHeard={handlers.heard} onSpeech={handlers.speech} onCommand={handlers.command} onNameOnly={handlers.nameOnly} onInterrupt={handlers.interrupt} />)
    const speaking = vi.spyOn(voice, 'isSpeaking').mockReturnValue(true)
    vi.spyOn(voice, 'lastSpokenText').mockReturnValue(SPOKEN)
    const ended = vi.spyOn(voice, 'lastSpeechEnd').mockReturnValue(0)
    /** It stops speaking, as it does when onInterrupt is handled. */
    const stops = () => { speaking.mockReturnValue(false); ended.mockReturnValue(Date.now()) }
    return { ...handlers, speaking, ended, stops }
  }
  const nothingHappened = (h: ReturnType<typeof speakingAloud>) => {
    expect(h.interrupt).not.toHaveBeenCalled()
    expect(h.speech).not.toHaveBeenCalled()
    expect(h.heard).not.toHaveBeenCalled()
    expect(h.command).not.toHaveBeenCalled()
    expect(h.nameOnly).not.toHaveBeenCalled()
  }

  it('does not take its own voice for the person, however the recogniser writes it down', () => {
    const h = speakingAloud()
    act(() => last().say('you have two'))
    act(() => last().say('you have two tasks today call'))
    act(() => last().say('you have 2 tasks today call sandra and pay'))
    act(() => last().final('you have two tasks today call sandra and pay rent'))
    nothingHappened(h)
  })

  it('does not take a name inside its own words for being called, and says nothing of it being heard', () => {
    const h = speakingAloud()
    vi.spyOn(voice, 'lastSpokenText').mockReturnValue('You can call me ORA.')
    act(() => last().say('call me ora'))
    act(() => last().final('you can call me ora'))
    nothingHappened(h)
  })

  it('stops speaking when the person talks over it, and what they said is the next request', () => {
    const h = speakingAloud()
    act(() => last().say('actually add milk to my list'))
    expect(h.interrupt).toHaveBeenCalledTimes(1)
    expect(h.speech).toHaveBeenCalledTimes(1)
    h.stops()
    act(() => last().say('actually add milk to my list please'))
    expect(h.interrupt).toHaveBeenCalledTimes(1) // it is not speaking now: nothing more to stop
    act(() => last().final('actually add milk to my list please'))
    expect(h.command).toHaveBeenCalledWith('actually add milk to my list please', false)
  })

  it('takes two words said over its voice only once the sentence is finished, because two words may be the recogniser misreading it', () => {
    const h = speakingAloud()
    act(() => last().say('add milk'))
    expect(h.interrupt).not.toHaveBeenCalled()
    act(() => last().final('add milk'))
    expect(h.interrupt).toHaveBeenCalledTimes(1)
    h.stops()
    act(() => last().final('add milk'))
    expect(h.command).toHaveBeenCalledWith('add milk', false)
  })

  it('stops for "wait", "stop", "hold on" and the like, at once, and passes the word on so it can decide what to do', () => {
    for (const word of ['wait', 'stop', 'hold on', 'ok ok', 'no no', 'be quiet']) {
      cleanup()
      FakeRec.all = []
      const h = speakingAloud()
      act(() => last().say(word))
      expect(h.interrupt, word).toHaveBeenCalledTimes(1)
      h.stops()
      act(() => last().final(word))
      if (!/^(ok ok|no no)$/.test(word)) expect(h.command, word).toHaveBeenCalledWith(word, false)
    }
  })

  it('takes "undo" said a moment after "I\u2019ve undone that", though the words sound alike', () => {
    const h = speakingAloud()
    h.speaking.mockReturnValue(false)
    vi.spyOn(voice, 'lastSpokenText').mockReturnValue('Ok Ada, I\u2019ve undone that.')
    h.ended.mockReturnValue(Date.now() - 2500)
    act(() => last().final('undo'))
    expect(h.command).toHaveBeenCalledWith('undo', false)
  })

  it('takes its own words off the front of a long sentence said over it, even when the sentence ends long after it was cut off', () => {
    const h = speakingAloud()
    act(() => last().say('actually add milk to my list'))
    expect(h.interrupt).toHaveBeenCalledTimes(1)
    h.speaking.mockReturnValue(false)
    h.ended.mockReturnValue(Date.now() - 6000) // the recogniser took this long to finish the sentence
    act(() => last().final('you have two tasks today call sandra and pay rent actually add milk to my list'))
    expect(h.command).toHaveBeenCalledWith('actually add milk to my list', false)
  })

  it('does not stop for a stop word that is part of what it is saying itself', () => {
    const h = speakingAloud()
    vi.spyOn(voice, 'lastSpokenText').mockReturnValue('Please wait while I check. You have two tasks.')
    act(() => last().say('wait while i check'))
    nothingHappened(h)
  })

  it('stops when it is called by name over its own voice, and the name alone is only a name', () => {
    const h = speakingAloud()
    act(() => last().say('ora'))
    expect(h.interrupt).toHaveBeenCalledTimes(1)
    h.stops()
    act(() => last().final('ora'))
    expect(h.nameOnly).toHaveBeenCalledWith('')
    act(() => last().final('ora add milk'))
    expect(h.command).toHaveBeenCalledWith('add milk', true)
  })

  it('finds the name in a lesser guess too', () => {
    const h = speakingAloud()
    act(() => last().say('or a', 'aura', 'ore'))
    expect(h.interrupt).toHaveBeenCalledTimes(1)
  })

  it('takes the echo of its own words off the front of what the person said over it', () => {
    const h = speakingAloud()
    act(() => last().final('you have two tasks today add milk'))
    expect(h.interrupt).toHaveBeenCalledTimes(1)
    h.stops()
    act(() => last().final('you have two tasks today add milk'))
    expect(h.command).toHaveBeenLastCalledWith('add milk', false)
  })

  it('takes a word or two said just after it stopped, but not its own last words', () => {
    const h = speakingAloud()
    h.stops()
    act(() => last().final('undo'))
    expect(h.command).toHaveBeenLastCalledWith('undo', false)
    h.command.mockClear()
    h.speech.mockClear()
    act(() => last().say('call sandra and pay rent')) // its own voice, still coming back
    act(() => last().final('call sandra and pay rent'))
    expect(h.speech).not.toHaveBeenCalled()
    expect(h.command).not.toHaveBeenCalled()
  })

  it('takes the answer to a question it has just asked, even a word that it said itself', () => {
    const h = speakingAloud()
    vi.spyOn(voice, 'lastSpokenText').mockReturnValue('Is that the dentist or the gym?')
    h.stops()
    h.ended.mockReturnValue(Date.now() - 2500) // they had time to answer
    act(() => last().final('the gym'))
    expect(h.command).toHaveBeenLastCalledWith('the gym', false)
  })

  it('does not believe an echo that keeps sounding like a person: after three cuts in a few seconds it only stops for a stop word or its name', () => {
    const h = speakingAloud()
    for (let i = 0; i < 5; i++) act(() => last().say(`actually add milk to my list ${i}`))
    expect(h.interrupt).toHaveBeenCalledTimes(3)
    act(() => last().say('wait'))
    expect(h.interrupt).toHaveBeenCalledTimes(4)
  })

  it('does not take a guess it is unsure of for the person', () => {
    const h = speakingAloud()
    act(() => last().finalWith(0.3, 'add milk to my list'))
    expect(h.interrupt).not.toHaveBeenCalled()
    h.stops()
  })

  it('goes on listening while it speaks: the same recogniser is not stopped and started again', () => {
    const h = speakingAloud()
    act(() => last().say('you have two'))
    act(() => last().final('you have two tasks today'))
    h.stops()
    expect(FakeRec.all).toHaveLength(1)
    expect(last().aborted).toBe(false)
  })
})

describe('staying with the person after it was called', () => {
  it('takes no sentence without the name when it has not been called', () => {
    const command = vi.fn()
    render(<Harness active onHeard={() => {}} onCommand={command} />)
    act(() => last().final('add milk to my shopping list'))
    expect(command).not.toHaveBeenCalled()
  })

  it('takes every sentence that follows as a request, with no name, one after the other', () => {
    const command = vi.fn()
    render(<Harness active onHeard={() => {}} onCommand={command} conversing />)
    act(() => last().final('add milk to my shopping list'))
    act(() => last().final('what is on today'))
    act(() => last().final('which tasks are overdue'))
    expect(command.mock.calls).toEqual([
      ['add milk to my shopping list', false],
      ['what is on today', false],
      ['which tasks are overdue', false],
    ])
  })

  it('carries on across the recogniser restarting, which it does every minute', () => {
    vi.useFakeTimers()
    const command = vi.fn()
    render(<Harness active onHeard={() => {}} onCommand={command} conversing />)
    act(() => last().finish())
    act(() => { vi.advanceTimersByTime(1) })
    expect(FakeRec.all).toHaveLength(2)
    act(() => last().final('what is on today'))
    expect(command).toHaveBeenCalledWith('what is on today', false)
  })

  it('stops the moment the conversation is over, and the name works again', () => {
    const command = vi.fn()
    const view = render(<Harness active onHeard={() => {}} onCommand={command} conversing />)
    view.rerender(<Harness active onHeard={() => {}} onCommand={command} conversing={false} />)
    act(() => last().final('add milk to my shopping list'))
    expect(command).not.toHaveBeenCalled()
    act(() => last().final('ora add milk to my shopping list'))
    expect(command).toHaveBeenCalledWith('add milk to my shopping list', true)
  })

  it('answers the name again while it is listening, as a greeting, not as a request', () => {
    const command = vi.fn()
    const nameOnly = vi.fn()
    render(<Harness active onHeard={() => {}} onCommand={command} onNameOnly={nameOnly} conversing />)
    act(() => last().final('hi ora'))
    expect(nameOnly).toHaveBeenCalledWith('hi')
    expect(command).not.toHaveBeenCalled()
  })

  it('does not take sounds, small talk or a greeting for a request', () => {
    const command = vi.fn()
    render(<Harness active onHeard={() => {}} onCommand={command} conversing />)
    for (const text of ['uh', 'hmm', 'oh', 'yeah', 'ok', 'hello', 'a', 'okay so', 'testing']) act(() => last().final(text))
    expect(command).not.toHaveBeenCalled()
    act(() => last().final('undo')) // one word can still be a request
    expect(command).toHaveBeenCalledWith('undo', false)
  })

  it('takes a one-word answer when it has just asked a question, and not otherwise', () => {
    const command = vi.fn()
    render(<Harness active onHeard={() => {}} onCommand={command} conversing />)
    act(() => last().final('yes'))
    expect(command).not.toHaveBeenCalled()
    vi.spyOn(voice, 'lastSpokenText').mockReturnValue('Which one, the dentist or the gym?')
    vi.spyOn(voice, 'lastSpeechEnd').mockReturnValue(Date.now() - 2000)
    act(() => last().final('yes'))
    expect(command).toHaveBeenCalledWith('yes', false)
  })

  it('leaves out what the recogniser is unsure of, but not when it does not say, and never when the name was said', () => {
    const command = vi.fn()
    render(<Harness active onHeard={() => {}} onCommand={command} conversing />)
    act(() => last().finalWith(0.3, 'add milk to my shopping list'))
    expect(command).not.toHaveBeenCalled()
    act(() => last().finalWith(0.9, 'add bread to my shopping list'))
    act(() => last().finalWith(0, 'add eggs to my shopping list')) // some browsers always say 0
    act(() => last().final('add rice to my shopping list')) // or say nothing
    expect(command).toHaveBeenCalledTimes(3)
    act(() => last().finalWith(0.2, 'ora what is on today'))
    expect(command).toHaveBeenLastCalledWith('what is on today', true)
  })

  it('does not take its own words heard back just after it spoke, nor the same sentence twice in a row', () => {
    const command = vi.fn()
    render(<Harness active onHeard={() => {}} onCommand={command} conversing />)
    vi.spyOn(voice, 'lastSpokenText').mockReturnValue('You have two tasks today: call Sandra and pay rent.')
    vi.spyOn(voice, 'lastSpeechEnd').mockReturnValue(Date.now() - 500)
    act(() => last().final('call Sandra and pay rent'))
    expect(command).not.toHaveBeenCalled()
    act(() => last().final('add milk to my shopping list'))
    act(() => last().final('add milk to my shopping list'))
    expect(command).toHaveBeenCalledTimes(1)
  })
})
