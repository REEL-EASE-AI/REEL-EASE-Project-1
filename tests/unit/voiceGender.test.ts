import { bestVoiceFor, fitsGender, guessGender, voicesFor } from '../../src/features/ora/voiceGender'
import { chunks, pickVoice, speak, stopSpeaking, trimFollowUp } from '../../src/features/ora/voice'
import { DEFAULT_DEVICE, normaliseDevice } from '../../src/features/ora/oraSettings'

const v = (name: string, lang = 'en-US', localService = true, extra: Partial<SpeechSynthesisVoice> = {}) =>
  ({ name, lang, localService, voiceURI: name, default: false, ...extra }) as SpeechSynthesisVoice

describe('which voices are a woman\'s and which a man\'s', () => {
  it('reads it from the name the voice goes by', () => {
    expect(guessGender(v('Microsoft Zira - English (United States)'))).toBe('female')
    expect(guessGender(v('Microsoft David - English (United States)'))).toBe('male')
    expect(guessGender(v('Microsoft Aria Online (Natural) - English (United States)'))).toBe('female')
    expect(guessGender(v('Microsoft Guy Online (Natural) - English (United States)'))).toBe('male')
    expect(guessGender(v('Samantha'))).toBe('female')
    expect(guessGender(v('Daniel'))).toBe('male')
  })

  it('takes the word the name says over the name itself, whole words only (so "female" is not "male")', () => {
    expect(guessGender(v('Google UK English Female', 'en-GB'))).toBe('female')
    expect(guessGender(v('Google UK English Male', 'en-GB'))).toBe('male')
    expect(guessGender(v('English-Female'))).toBe('female')
    expect(guessGender(v('Some Voice, a man'))).toBe('male')
  })

  it('says nothing for a voice that does not say, one it does not know, a novelty one, or one that contradicts itself', () => {
    expect(guessGender(v('Google US English'))).toBeNull()
    expect(guessGender(v('Microsoft Unknown Name'))).toBeNull()
    expect(guessGender(v('Zarvox'))).toBeNull()
    expect(guessGender(v('Fred'))).toBeNull()
    expect(guessGender(v('Zira David'))).toBeNull()
    expect(guessGender(v('Female and male'))).toBeNull()
  })
})

describe('choosing a voice of a kind', () => {
  const all = [
    v('Microsoft David - English (United States)'),
    v('Microsoft Zira - English (United States)'),
    v('Microsoft Aria Online (Natural) - English (United States)', 'en-US', false),
    v('Microsoft Hazel - English (Great Britain)', 'en-GB'),
    v('Microsoft Mark - English (United States)'),
    v('Microsoft Denise Online (Natural) - French (France)', 'fr-FR', false),
    v('Google US English', 'en-US', false),
  ]

  it('takes one of the right kind and language, and one on this computer before one that sends the text out', () => {
    expect(bestVoiceFor(all, 'female', 'en-US')?.name).toBe('Microsoft Zira - English (United States)')
    expect(bestVoiceFor(all, 'male', 'en-US')?.name).toBe('Microsoft David - English (United States)')
  })

  it('puts a voice on this computer before one that sends the text out, even when only the other is for the exact region', () => {
    const mixed = [v('Microsoft Zira - English (United States)'), v('Microsoft Ezinne Online (Natural) - English (Nigeria)', 'en-NG', false), v('Microsoft Abeo Online (Natural) - English (Nigeria)', 'en-NG', false), v('Microsoft David - English (United States)')]
    expect(bestVoiceFor(mixed, 'female', 'en-NG')?.name).toContain('Zira')
    expect(bestVoiceFor(mixed, 'male', 'en-NG')?.name).toContain('David')
    expect(bestVoiceFor(mixed.slice(1, 3), 'female', 'en-NG')?.name).toContain('Ezinne') // none on this computer: the online one, when online
  })

  it('prefers the exact region, and falls back to another region of the same language', () => {
    expect(bestVoiceFor(all, 'female', 'en-GB')?.name).toBe('Microsoft Hazel - English (Great Britain)')
    expect(bestVoiceFor([v('Microsoft Hazel - English (Great Britain)', 'en-GB')], 'female', 'en-US')?.name).toContain('Hazel')
  })

  it('is null when there is no voice of that kind for the language, rather than another kind', () => {
    expect(bestVoiceFor(all, 'male', 'fr-FR')).toBeNull()
    expect(bestVoiceFor(all, 'female', 'de-DE')).toBeNull()
  })

  it('leaves out voices that need the internet while offline', () => {
    expect(voicesFor(all, 'female', 'en-US', false).map((x) => x.name)).toEqual(['Microsoft Zira - English (United States)', 'Microsoft Hazel - English (Great Britain)']) // the exact region first, the Aria that needs the internet left out
    expect(voicesFor([all[2]!], 'female', 'en-US', false)).toEqual([])
    expect(voicesFor([all[2]!], 'female', 'en-US', true)).toHaveLength(1)
  })

  it('does not speak a voice saved by name in the other kind: the kind chosen wins over an old save', () => {
    const george = v('Microsoft George - English (United Kingdom)', 'en-GB')
    const hazel = v('Microsoft Hazel - English (United Kingdom)', 'en-GB')
    const unknown = v('Google UK English', 'en-GB')
    const some = [george, hazel, unknown]
    expect(pickVoice(some, george.voiceURI, 'en-GB', 'female')?.name).toContain('Hazel')
    expect(pickVoice(some, george.voiceURI, 'en-GB', 'male')?.name).toContain('George')
    expect(pickVoice(some, unknown.voiceURI, 'en-GB', 'female')?.name).toBe('Google UK English') // its kind is not known: it is what was asked for
    expect(pickVoice(some, george.voiceURI, 'en-GB')?.name).toContain('George') // no kind in play: as before
    expect(fitsGender(george, 'female')).toBe(false)
    expect(fitsGender(george, 'male')).toBe(true)
    expect(fitsGender(unknown, 'female')).toBe(true)
  })

  it('picks a voice that is chosen by name first, then the kind, then the language\'s own best', () => {
    expect(pickVoice(all, 'Microsoft Mark - English (United States)', 'en-US', 'male')?.name).toContain('Mark')
    expect(pickVoice(all, '', 'en-US', 'female')?.name).toContain('Zira')
    expect(pickVoice(all, 'gone', 'en-US', 'male')?.name).toContain('David')
    expect(pickVoice(all, '', 'fr-FR', 'male')?.name).toContain('Denise') // none of that kind: the best there is, not nothing
    expect(pickVoice(all, '', 'en-US')?.name).toContain('David') // no kind asked for: as before
  })
})

describe('the setting', () => {
  it('is female unless it was set to male, whatever else is stored', () => {
    expect(DEFAULT_DEVICE.voiceGender).toBe('female')
    expect(normaliseDevice(undefined).voiceGender).toBe('female')
    expect(normaliseDevice({ voiceGender: 'male' }).voiceGender).toBe('male')
    expect(normaliseDevice({ voiceGender: 'robot' }).voiceGender).toBe('female')
    expect(normaliseDevice({ voiceGender: '' }).voiceGender).toBe('female')
    expect(normaliseDevice({ rate: 1.5 }).voiceGender).toBe('female') // an older save that never had it
  })
})

describe('speaking', () => {
  class Utt { voice: unknown = null; lang = ''; rate = 1; pitch = 1; volume = 1; onend: (() => void) | null = null; onerror: (() => void) | null = null; constructor(public text: string) {} }
  let spoken: Utt[] = []
  const voices = [v('Microsoft David - English (United States)'), v('Microsoft Zira - English (United States)')]
  const synth = { speaking: false, pending: false, getVoices: () => voices, cancel() { synth.speaking = false }, speak(u: Utt) { spoken.push(u) }, addEventListener() {}, removeEventListener() {} }
  beforeEach(() => {
    spoken = []
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true })
    ;(globalThis as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = Utt
  })
  afterEach(() => {
    stopSpeaking()
    vi.useRealTimers()
    delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis
    delete (globalThis as unknown as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance
  })

  it('uses a voice of the chosen kind when none was chosen by name, and never changes the pitch to pass for the other kind', () => {
    speak('Hello there', { ...DEFAULT_DEVICE, voiceGender: 'female' }, 'en-US')
    expect((spoken[0]!.voice as SpeechSynthesisVoice).name).toContain('Zira')
    speak('Hello there', { ...DEFAULT_DEVICE, voiceGender: 'male' }, 'en-US')
    expect((spoken[1]!.voice as SpeechSynthesisVoice).name).toContain('David')
    expect(spoken[0]!.pitch).toBe(1)
    expect(spoken[1]!.pitch).toBe(1)
  })

  it('lets go of "speaking" itself when the browser goes quiet without saying so, so the microphone comes back', () => {
    vi.useFakeTimers()
    const done = vi.fn()
    synth.speaking = true
    speak('Hello there', DEFAULT_DEVICE, 'en-US', done)
    vi.advanceTimersByTime(1000)
    expect(done).not.toHaveBeenCalled() // still speaking, as far as the browser says
    synth.speaking = false
    vi.advanceTimersByTime(1600)
    expect(done).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(5000)
    expect(done).toHaveBeenCalledTimes(1) // once
  })

  it('does not take the watchdog for the end when the browser says nothing about speaking at all', () => {
    vi.useFakeTimers()
    const done = vi.fn()
    const bare = { ...synth, speaking: undefined, pending: undefined }
    Object.defineProperty(window, 'speechSynthesis', { value: bare, configurable: true })
    speak('Hello there', DEFAULT_DEVICE, 'en-US', done)
    vi.advanceTimersByTime(10_000)
    expect(done).not.toHaveBeenCalled()
    spoken[0]!.onend?.()
    expect(done).toHaveBeenCalledTimes(1)
  })
})

describe('what is said out loud of a reply', () => {
  it('drops a closing offer of more help, and nothing else', () => {
    expect(trimFollowUp('Ok Ada, I\u2019ve added that. Anything else?')).toBe('Ok Ada, I\u2019ve added that.')
    expect(trimFollowUp('You have two tasks today. Is there anything else I can help you with?')).toBe('You have two tasks today.')
    // a natural question about what they said is conversation, not the stock offer: it stays
    expect(trimFollowUp('That sounds like a long day. How did the meeting go?')).toBe('That sounds like a long day. How did the meeting go?')
    expect(trimFollowUp('Done. What else?')).toBe('Done.')
    expect(trimFollowUp('Anything else?')).toBe('Anything else?') // all there is
    expect(trimFollowUp('Which one do you mean?')).toBe('Which one do you mean?') // a question it needs answered
    expect(trimFollowUp('Is there anything else in the list called Home?')).toBe('Is there anything else in the list called Home?')
    expect(trimFollowUp('I added milk. Anything else for the shopping list?')).toBe('I added milk.')
  })

  it('still cuts long text into pieces a browser will say', () => {
    expect(chunks('One. Two. Three.').length).toBeGreaterThan(0)
  })
})
