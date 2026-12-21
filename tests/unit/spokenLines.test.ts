import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CUT_TAG, LINES, WAIT_WORD_MS, lineFor, markCutOff } from '../../src/features/ora/spokenLines'
import { speak, stopSpeaking, takeCutShort } from '../../src/features/ora/voice'
import { DEFAULT_DEVICE } from '../../src/features/ora/oraSettings'

describe('the few lines nobody wrote for the model', () => {
  it('has several of each kind, all plain spoken sentences: no symbols, no brand name, nothing that promises a result', () => {
    for (const [kind, lines] of Object.entries(LINES)) {
      expect(lines.length, kind).toBeGreaterThanOrEqual(3)
      expect(new Set(lines).size).toBe(lines.length)
      for (const l of lines) {
        expect(l).toMatch(/^[A-Z][^<>*_#[\]{}\\]+[.?]$/)
        expect(l).not.toMatch(/\bORA\b|Taskflo|Anything else|try again\./i)
      }
    }
    expect(LINES.wait.every((l) => l.split(' ').length <= 5)).toBe(true) // a word, not a speech
  })
  it('never says the same one twice running, however the dice fall', () => {
    for (const kind of ['wait', 'slow', 'failed'] as const) {
      const first = lineFor(kind, () => 0)
      expect(lineFor(kind, () => 0)).not.toBe(first)
      const again = lineFor(kind, () => 0.999)
      expect(lineFor(kind, () => 0.999)).not.toBe(again)
      expect(LINES[kind]).toContain(lineFor(kind))
    }
  })
  it('waits long enough that a normal answer is never talked over, and short enough to cover a slow one', () => {
    expect(WAIT_WORD_MS).toBeGreaterThanOrEqual(3_000)
    expect(WAIT_WORD_MS).toBeLessThan(5_000)
  })
})

describe('telling the model that its last reply was talked over', () => {
  const chat = [
    { role: 'user', content: 'what is on today' },
    { role: 'assistant', content: 'You have the dentist at three, then a call with Sam at five, and the invoice is due.' },
    { role: 'user', content: 'wait, what time is the dentist' },
  ]
  it('puts the tag on the reply that was cut off, and on nothing else', () => {
    const out = markCutOff(chat, 'You have the dentist at three, then a call with Sam at five, and the invoice is due.')
    expect(out[1]!.content).toBe(`${CUT_TAG} ${chat[1]!.content}`)
    expect(out[0]).toBe(chat[0])
    expect(out[2]).toBe(chat[2])
    expect(chat[1]!.content.startsWith('[')).toBe(false) // the chat itself is not changed
  })
  it('marks only the latest reply, and only when it is the one that was being said', () => {
    const two = [...chat, { role: 'assistant', content: 'It is at three.' }, { role: 'user', content: 'ok thanks' }]
    expect(markCutOff(two, 'It is at three.').map((m) => m.content.startsWith(CUT_TAG))).toEqual([false, false, false, true, false])
    expect(markCutOff(chat, 'Hi Ada.')).toEqual(chat) // a greeting is not in the chat
    expect(markCutOff(chat, null)).toEqual(chat)
    expect(markCutOff(chat, '   ')).toEqual(chat)
    expect(markCutOff([{ role: 'user', content: 'hello' }], 'Hello there, how are you today?')).toEqual([{ role: 'user', content: 'hello' }])
  })
  it('is the tag the instructions to the model name', async () => {
    const { spokenNote } = await import('../../supabase/functions/_shared/ora')
    expect(spokenNote(true)).toContain(`"${CUT_TAG}"`)
    expect(spokenNote(true)).toMatch(/do not write that tag yourself/)
  })
})

describe('knowing that it was stopped before it finished', () => {
  const said: string[] = []
  const synth = {
    speaking: false, pending: false, cancel: () => { synth.speaking = false }, getVoices: () => [], addEventListener: () => {}, removeEventListener: () => {},
    speak: (u: { text: string }) => { said.push(u.text); synth.speaking = true },
  }
  class FakeUtterance { text: string; constructor(t: string) { this.text = t } }
  beforeEach(() => {
    said.length = 0
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true })
    ;(globalThis as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = FakeUtterance
    takeCutShort()
  })
  afterEach(() => { stopSpeaking(); takeCutShort(); delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis })
  const device = { ...DEFAULT_DEVICE }

  it('remembers what was being said when it was stopped, once', () => {
    speak('You have the dentist at three, then a call with Sam.', device, 'en-GB')
    stopSpeaking()
    expect(takeCutShort()).toBe('You have the dentist at three, then a call with Sam.')
    expect(takeCutShort()).toBeNull()
  })
  it('remembers nothing when it was not speaking, or when something new was said since', () => {
    stopSpeaking()
    expect(takeCutShort()).toBeNull()
    speak('First thing.', device, 'en-GB')
    stopSpeaking()
    speak('Second thing.', device, 'en-GB')
    expect(takeCutShort()).toBeNull()
  })
  it('forgets it after a couple of minutes: that was not what they are answering', () => {
    speak('Something long enough to be cut.', device, 'en-GB')
    stopSpeaking()
    expect(takeCutShort(Date.now() + 121_000)).toBeNull()
  })
})
