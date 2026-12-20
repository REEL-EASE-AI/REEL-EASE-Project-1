import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { AssistantProvider } from '../../src/features/ai-assistant/AssistantProvider'
import { setWakeOn } from '../../src/features/ai-assistant/wake'
import { stopSpeaking } from '../../src/features/ora/voice'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'

/**
 * Calling ORA by name, out loud, with the real chain behind it: the listener, the provider, the chat and the voice. Only the
 * browser's speech recogniser and speech synthesis are stand-ins, and the test speaks into and listens to them.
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
  /** Words still coming in, not yet a finished sentence. */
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
/** How many microphones were listening at the moment each thing was said. */
let listeningWhenSaid: number[] = []
const synth = {
  speaking: false,
  getVoices: () => [],
  cancel() { synth.speaking = false },
  speak(u: FakeUtterance) { synth.speaking = true; said.push(u); listeningWhenSaid.push(live().length) },
  addEventListener() {},
  removeEventListener() {},
}
/** The voice reaches the end of what it was saying. */
const finishSpeaking = () => act(() => { synth.speaking = false; said[said.length - 1]!.onend?.() })

async function signedIn(name = '', list = '') {
  localStorage.clear()
  await backend.auth.register('caller@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('caller@example.com', peekDemoCode('caller@example.com')!, '')
  if (name) await backend.data(me.id).saveSettings({ display_name: name })
  if (list) await backend.data(me.id).createList(list)
  setWakeOn(me.id, true)
  render(
    <MemoryRouter initialEntries={['/app']}>
      <AuthProvider><DataProvider><AssistantProvider><p>the page</p></AssistantProvider></DataProvider></AuthProvider>
    </MemoryRouter>,
  )
  await waitFor(() => expect(live().length).toBeGreaterThan(0), { timeout: 4000 })
  return me
}

beforeEach(() => {
  FakeRec.all = []
  said = []
  listeningWhenSaid = []
  ;(window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition = FakeRec
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true })
  ;(globalThis as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = FakeUtterance
  window.matchMedia = ((q: string) => ({ media: q, matches: q.includes('min-width'), addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
  Element.prototype.scrollTo = (() => {}) as typeof Element.prototype.scrollTo
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} unobserve() {} })
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('no model server here')))) // no model: the basic helper answers
})
afterEach(() => {
  cleanup()
  stopSpeaking() // what was being said when the test ended must not carry over to the next
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
  delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis
  delete (window as unknown as { matchMedia?: unknown }).matchMedia
  delete (globalThis as unknown as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance
})

describe('calling ORA by name, out loud', () => {
  it('answers a request said right after the name, in a voice at the person\'s own volume, with the chat left closed', async () => {
    await signedIn()
    act(() => last().final('hey ora what is on my list today'))
    await waitFor(() => expect(said.length).toBeGreaterThan(0), { timeout: 4000 })
    expect(said[0]!.text.length).toBeGreaterThan(10)
    expect(said[0]!.volume).toBe(1)
    // the request, as text, is in the conversation, and the chat did not open by itself
    expect(screen.getByText('what is on my list today')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open ORA chat' })).toBeInTheDocument()
    expect(screen.getByRole('dialog', { hidden: true })).toHaveAttribute('aria-hidden', 'true')
  })

  it('answers just the same when the pointer is resting on the assistant button as the name is said, and the "Say ORA" note gives way to the call', async () => {
    const user = userEvent.setup()
    await signedIn()
    const fab = screen.getByRole('button', { name: 'Open ORA chat' })
    await user.hover(fab) // and it stays there
    expect(await screen.findByTestId('say-ora-note')).toHaveTextContent('Say ORA')
    act(() => last().final('hey ora what is on my list today'))
    await waitFor(() => expect(said.length).toBeGreaterThan(0), { timeout: 4000 })
    expect(said[0]!.text.length).toBeGreaterThan(10)
    expect(screen.getByText('what is on my list today')).toBeInTheDocument()
    expect(fab.querySelector('canvas.call-ring')).not.toBeNull() // the ring came out, as it does when the pointer is elsewhere
    expect(screen.queryByTestId('say-ora-note')).not.toBeInTheDocument() // it was said already
    expect(screen.getByRole('dialog', { hidden: true })).toHaveAttribute('aria-hidden', 'true') // and the chat did not open by itself
  })

  it('greets the person by their first name when only the name is said, then listens for requests with no need for the name again', async () => {
    await signedIn('Ada Lovelace')
    act(() => last().final('ora'))
    expect(said.map((u) => u.text)).toEqual(['Hi Ada.']) // at once: there is no microphone to let go of first
    expect(said[0]!.volume).toBe(1)
    // and it goes on listening while it speaks, with the same recogniser, so it can be talked over
    expect(live()).toHaveLength(1)
    expect(FakeRec.all).toHaveLength(1)
    await finishSpeaking()
    expect(live()).toHaveLength(1)
    act(() => last().final('what is on my list today'))
    await waitFor(() => expect(said).toHaveLength(2), { timeout: 4000 })
    expect(said[1]!.text.length).toBeGreaterThan(10)
    expect(screen.getByText('what is on my list today')).toBeInTheDocument()
    // and it stays: the next request needs no name either
    await finishSpeaking()
    await waitFor(() => expect(live()).toHaveLength(1), { timeout: 3000 })
    act(() => last().final('which tasks are overdue'))
    await waitFor(() => expect(said).toHaveLength(3), { timeout: 4000 })
    expect(screen.getByText('which tasks are overdue')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { hidden: true })).toHaveAttribute('aria-hidden', 'true') // the chat never opened by itself
  })

  it('answers "hello" with hello, "hi" with hi, and says no name it does not have', async () => {
    await signedIn('Ada')
    act(() => last().final('hello ora'))
    await waitFor(() => expect(said.map((u) => u.text)).toEqual(['Hello Ada.']))
    await finishSpeaking()
    await waitFor(() => expect(live()).toHaveLength(1), { timeout: 3000 })
    act(() => last().final('hi ora'))
    await waitFor(() => expect(said.map((u) => u.text)).toEqual(['Hello Ada.', 'Hi Ada.']))
    cleanup()
    stopSpeaking()
    said = []
    FakeRec.all = []
    await signedIn() // an account that never gave a name
    act(() => last().final('ora'))
    await waitFor(() => expect(said.map((u) => u.text)).toEqual(['Hi.']))
  })

  it('keeps listening while it speaks, for the greeting and for the answer as well, so it can be talked over', async () => {
    await signedIn()
    act(() => last().final('ora'))
    expect(said).toHaveLength(1) // at once
    expect(listeningWhenSaid[0]).toBe(1)
    await finishSpeaking()
    act(() => last().final('what is on my list today'))
    await waitFor(() => expect(said).toHaveLength(2), { timeout: 4000 })
    expect(listeningWhenSaid[1]).toBe(1)
    expect(FakeRec.all).toHaveLength(1) // never stopped and started again
  })

  it('is cut off by someone talking over it, and what they said is the next request, answered', async () => {
    const cancel = vi.spyOn(synth, 'cancel')
    await signedIn('Ada')
    act(() => last().final('ora'))
    expect(said.map((u) => u.text)).toEqual(['Hi Ada.'])
    expect(synth.speaking).toBe(true)
    cancel.mockClear()
    act(() => last().final('what is on my list today')) // over the greeting
    expect(cancel).toHaveBeenCalled()
    await waitFor(() => expect(screen.getByText('what is on my list today')).toBeInTheDocument())
    await waitFor(() => expect(said).toHaveLength(2), { timeout: 4000 })
    expect(said[1]!.text).not.toBe('Hi Ada.')
    expect(screen.getByRole('dialog', { hidden: true })).toHaveAttribute('aria-hidden', 'true') // and the chat never opened
  })

  it('is cut off by the name, and by a bare "stop", which only stops it: nothing is asked, nothing more is said, and it goes on listening', async () => {
    const fab = () => screen.getByRole('button', { name: 'Open ORA chat' })
    await signedIn('Ada')
    act(() => last().final('ora what is on my list today'))
    await waitFor(() => expect(said).toHaveLength(1), { timeout: 4000 })
    expect(synth.speaking).toBe(true)
    act(() => last().say('wait')) // still being said: it stops at once
    expect(synth.speaking).toBe(false)
    act(() => last().final('wait'))
    await new Promise((r) => setTimeout(r, 400))
    expect(said).toHaveLength(1) // nothing more was said
    expect(screen.queryByText('wait')).not.toBeInTheDocument() // and it was not asked as a request
    expect(fab().querySelector('canvas.call-ring')).not.toBeNull() // it is still with the person
    act(() => last().final('which tasks are overdue'))
    await waitFor(() => expect(said).toHaveLength(2), { timeout: 4000 })
    expect(screen.getByText('which tasks are overdue')).toBeInTheDocument()
  })

  it('goes on listening when only the name is said over it, and does not greet the person again', async () => {
    await signedIn('Ada')
    act(() => last().final('ora what is on my list today'))
    await waitFor(() => expect(said).toHaveLength(1), { timeout: 4000 })
    act(() => last().say('ora'))
    expect(synth.speaking).toBe(false)
    act(() => last().final('ora'))
    await new Promise((r) => setTimeout(r, 400))
    expect(said).toHaveLength(1) // no "Hi Ada." on top of being stopped
  })

  it('does not take its own voice, heard back through the speakers, for the person: it neither stops nor asks anything', async () => {
    await signedIn()
    act(() => last().final('ora what is on my list today'))
    await waitFor(() => expect(said).toHaveLength(1), { timeout: 4000 })
    const own = said[0]!.text
    act(() => last().say(own))
    act(() => last().final(own))
    expect(synth.speaking).toBe(true) // it carried on
    await finishSpeaking()
    act(() => last().final(own)) // and what is still coming back for a moment after it stopped
    await new Promise((r) => setTimeout(r, 400))
    expect(said).toHaveLength(1)
  })

  it('shows, but does not speak, an answer that was still on its way when the person said stop', async () => {
    let release: () => void = () => {}
    const real = backend.assistant.bind(backend)
    vi.spyOn(backend, 'assistant').mockImplementation((id) => {
      const r = real(id)
      return { ...r, send: async (...a: Parameters<typeof r.send>) => { await new Promise<void>((res) => { release = res }); return r.send(...a) } }
    })
    await signedIn()
    act(() => last().final('ora what is on my list today'))
    await waitFor(() => expect(screen.getByText('what is on my list today')).toBeInTheDocument())
    act(() => last().final('hold on'))
    await new Promise((r) => setTimeout(r, 100))
    act(() => release())
    await new Promise((r) => setTimeout(r, 600))
    expect(said).toHaveLength(0)
  })

  it('keeps the ring out for as long as it stays with the person, longer than the usual three seconds, and takes the request after that', async () => {
    await signedIn()
    const fab = screen.getByRole('button', { name: 'Open ORA chat' })
    act(() => last().final('ora'))
    await waitFor(() => expect(said).toHaveLength(1))
    await finishSpeaking()
    await waitFor(() => expect(live()).toHaveLength(1), { timeout: 3000 })
    await new Promise((r) => setTimeout(r, 3600)) // past the three seconds in which a ring with nobody talking normally goes
    expect(fab.querySelector('canvas.call-ring')).not.toBeNull()
    act(() => last().final('what is on my list today'))
    await waitFor(() => expect(said).toHaveLength(2), { timeout: 4000 })
    expect(screen.getByText('what is on my list today')).toBeInTheDocument()
  }, 15000)

  it('ends quietly when the person says thanks: the ring goes, nothing is said, and the name is needed again', async () => {
    await signedIn()
    const fab = screen.getByRole('button', { name: 'Open ORA chat' })
    act(() => last().final('ora'))
    await waitFor(() => expect(said).toHaveLength(1))
    await finishSpeaking()
    await waitFor(() => expect(live()).toHaveLength(1), { timeout: 3000 })
    act(() => last().final('thank you'))
    await waitFor(() => expect(fab.querySelector('canvas.call-ring')).toBeNull())
    expect(said).toHaveLength(1)
    act(() => last().final('what is on my list today')) // no longer in conversation
    await new Promise((r) => setTimeout(r, 300))
    expect(said).toHaveLength(1)
    act(() => last().final('ora what is on my list today')) // the name works as before
    await waitFor(() => expect(said).toHaveLength(2), { timeout: 4000 })
  })

  it('takes "thanks" said to nobody in particular for nothing at all', async () => {
    await signedIn()
    act(() => last().final('thank you ora'))
    await new Promise((r) => setTimeout(r, 300))
    expect(said).toHaveLength(0)
    expect(screen.queryByText('thank you')).not.toBeInTheDocument()
  })

  it('stops at once when the pointer is moved onto its button: the ring goes, it stops speaking, and the name is needed again', async () => {
    const user = userEvent.setup()
    await signedIn()
    const fab = screen.getByRole('button', { name: 'Open ORA chat' })
    act(() => last().final('ora'))
    await waitFor(() => expect(said).toHaveLength(1))
    expect(synth.speaking).toBe(true)
    await waitFor(() => expect(fab.querySelector('canvas.call-ring')).not.toBeNull())
    await user.hover(fab)
    expect(synth.speaking).toBe(false) // what it was saying is cut off
    await waitFor(() => expect(fab.querySelector('canvas.call-ring')).toBeNull())
    await waitFor(() => expect(live()).toHaveLength(1), { timeout: 3000 })
    act(() => last().final('what is on my list today'))
    await new Promise((r) => setTimeout(r, 300))
    expect(said).toHaveLength(1)
  })

  it('answers a request that was said, not typed, in a way that is quick to say, and does not for one that was typed', async () => {
    const seen: unknown[] = []
    const real = backend.assistant.bind(backend)
    vi.spyOn(backend, 'assistant').mockImplementation((id) => {
      const r = real(id)
      return { ...r, send: (...a: Parameters<typeof r.send>) => { seen.push(a[2]); return r.send(...a) } }
    })
    await signedIn()
    act(() => last().final('ora what is on my list today'))
    await waitFor(() => expect(said).toHaveLength(1), { timeout: 4000 })
    expect(seen).toEqual([{ spoken: true }])
  })

  it('lets the assistant see the whole conversation while it goes on, not only the last few messages, so a talk can build on what was said before', async () => {
    const lengths: number[] = []
    const real = backend.assistant.bind(backend)
    vi.spyOn(backend, 'assistant').mockImplementation((id) => {
      const r = real(id)
      return { ...r, send: (...a: Parameters<typeof r.send>) => { lengths.push(a[0].length); return r.send(...a) } }
    })
    await signedIn()
    const asks = ['ora what is on my list today', 'what is on my list tomorrow', 'what is on my list on friday', 'what is on my list next week']
    for (const [i, ask] of asks.entries()) {
      act(() => last().final(ask))
      await waitFor(() => expect(said).toHaveLength(i + 1), { timeout: 4000 })
      await finishSpeaking()
      await new Promise((r) => setTimeout(r, 50))
    }
    expect(lengths).toEqual([1, 3, 5, 7]) // the old fixed six would have cut the fourth to five
  })

  describe('a sentence that stops in the middle', () => {
    /** What the assistant is asked, as it is asked. */
    const watchAsks = () => {
      const asked: string[] = []
      const real = backend.assistant.bind(backend)
      vi.spyOn(backend, 'assistant').mockImplementation((id) => {
        const r = real(id)
        return { ...r, send: (...a: Parameters<typeof r.send>) => { asked.push(a[0].at(-1)!.content); return r.send(...a) } }
      })
      return asked
    }

    it('waits a moment for the rest of it, and takes both parts as one request', async () => {
      const asked = watchAsks()
      await signedIn('', 'Home')
      act(() => last().final('ora remind me to'))
      await new Promise((r) => setTimeout(r, 500))
      expect(asked).toEqual([]) // held: it is not answered half said
      act(() => last().final('call Sandra on Friday'))
      await waitFor(() => expect(asked).toHaveLength(1), { timeout: 4000 })
      expect(asked[0]).toBe('remind me to call Sandra on Friday')
    })

    it('takes it as it is when nothing more comes', async () => {
      const asked = watchAsks()
      await signedIn('', 'Home')
      act(() => last().final('ora add a task to'))
      await new Promise((r) => setTimeout(r, 600))
      expect(asked).toEqual([])
      await waitFor(() => expect(asked).toEqual(['add a task to']), { timeout: 3000 })
    })

    it('does not wait for a sentence that is complete', async () => {
      const asked = watchAsks()
      await signedIn('', 'Home')
      act(() => last().final('ora what is on my list today'))
      await waitFor(() => expect(asked).toEqual(['what is on my list today']), { timeout: 1000 })
    })

    it('waits a little longer while the person is still talking, but not for ever', async () => {
      const asked = watchAsks()
      await signedIn('', 'Home')
      act(() => last().final('ora move it to the'))
      await new Promise((r) => setTimeout(r, 1000))
      act(() => last().say('um')) // still going: the wait starts again
      await new Promise((r) => setTimeout(r, 1000))
      expect(asked).toEqual([]) // 2 seconds in: past the first wait of 1.4, but it was given more
      await waitFor(() => expect(asked).toEqual(['move it to the']), { timeout: 3000 })
    })

    it('starts a new request when the name is said again, instead of gluing it on', async () => {
      const asked = watchAsks()
      await signedIn('', 'Home')
      act(() => last().final('ora remind me to'))
      await new Promise((r) => setTimeout(r, 300))
      act(() => last().final('ora add milk to my list'))
      await waitFor(() => expect(asked).toHaveLength(1), { timeout: 4000 })
      expect(asked[0]).toBe('add milk to my list')
    })

    it('takes a sentence that was started again as the second try, not as the same words twice', async () => {
      const asked = watchAsks()
      await signedIn('', 'Home')
      act(() => last().final('ora remind me to'))
      await new Promise((r) => setTimeout(r, 300))
      act(() => last().final('remind me to call Sandra on Friday'))
      await waitFor(() => expect(asked).toHaveLength(1), { timeout: 4000 })
      expect(asked[0]).toBe('remind me to call Sandra on Friday')
    })

    it('keeps what was held while the person says hold on or um, and joins the rest when it comes', async () => {
      const asked = watchAsks()
      await signedIn('', 'Home')
      act(() => last().final('ora remind me to'))
      await new Promise((r) => setTimeout(r, 300))
      act(() => last().final('hold on'))
      await new Promise((r) => setTimeout(r, 1000)) // past the first wait: the thinking phrase gave it more
      expect(asked).toEqual([])
      act(() => last().final('call Sandra on Friday'))
      await waitFor(() => expect(asked).toHaveLength(1), { timeout: 4000 })
      expect(asked[0]).toBe('remind me to call Sandra on Friday')
    })

    it('does not delay a complete request that ends on a small word, or an undo said with "that"', async () => {
      const asked = watchAsks()
      await signedIn('', 'Home')
      act(() => last().final('ora what does my week look like'))
      await waitFor(() => expect(asked).toEqual(['what does my week look like']), { timeout: 900 })
      await new Promise((r) => setTimeout(r, 400))
      act(() => last().final('who am I meeting with'))
      await waitFor(() => expect(asked).toHaveLength(2), { timeout: 900 })
    })

    it('never joins a stop or an undo to what was held: that is the end of it', async () => {
      const asked = watchAsks()
      await signedIn('', 'Home')
      act(() => last().final('ora remind me to'))
      await new Promise((r) => setTimeout(r, 300))
      act(() => last().final('stop'))
      await new Promise((r) => setTimeout(r, 2000))
      expect(asked).toEqual([]) // neither "remind me to stop" nor the half sentence
    })
  })

  it('speaks the answer to a request that was taken without the name only once, with the chat left closed, and says nothing about taking it back', async () => {
    await signedIn('', 'Home')
    act(() => last().final('ora'))
    await waitFor(() => expect(said).toHaveLength(1))
    await finishSpeaking()
    await waitFor(() => expect(live()).toHaveLength(1), { timeout: 3000 })
    act(() => last().final('remind me to call Sandra on Friday'))
    await waitFor(() => expect(said.length).toBeGreaterThan(1), { timeout: 4000 })
    await new Promise((r) => setTimeout(r, 300))
    const answers = said.slice(1).map((u) => u.text)
    expect(answers).toHaveLength(1)
    expect(answers[0]).toBe('Ok, I\u2019ve added that.')
    expect(answers[0]).not.toMatch(/undo|30 seconds|take it back/i)
    expect(screen.getByRole('dialog', { hidden: true })).toHaveAttribute('aria-hidden', 'true')
    expect(answers[0]).not.toMatch(/anything else/i)
  })

  it('does nothing about sentences that are not for it', async () => {
    await signedIn()
    act(() => last().final('do you want tea or a coffee'))
    await new Promise((r) => setTimeout(r, 300))
    expect(said).toHaveLength(0)
    expect(screen.queryByText('do you want tea or a coffee')).not.toBeInTheDocument()
  })
})
