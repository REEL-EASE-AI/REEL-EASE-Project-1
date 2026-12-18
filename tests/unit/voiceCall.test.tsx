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
/** The voice reaches the end of what it was saying. */
const finishSpeaking = () => act(() => { synth.speaking = false; said[said.length - 1]!.onend?.() })

async function signedIn() {
  localStorage.clear()
  await backend.auth.register('caller@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('caller@example.com', peekDemoCode('caller@example.com')!, '')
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

  it('says "yes?" when only the name is said, then listens a few seconds for what the person wants, with no need for the name again', async () => {
    await signedIn()
    act(() => last().final('ora'))
    expect(said.map((u) => u.text)).toEqual(["Yes? I'm listening."])
    expect(said[0]!.volume).toBe(1)
    // while it speaks it is not listening: it must not hear itself
    await waitFor(() => expect(live()).toHaveLength(0))
    await finishSpeaking()
    await waitFor(() => expect(live()).toHaveLength(1), { timeout: 3000 }) // back to listening, a moment after it finished
    act(() => last().final('what is on my list today'))
    await waitFor(() => expect(said).toHaveLength(2), { timeout: 4000 })
    expect(said[1]!.text.length).toBeGreaterThan(10)
    expect(screen.getByText('what is on my list today')).toBeInTheDocument()
  })

  it('does nothing about sentences that are not for it', async () => {
    await signedIn()
    act(() => last().final('do you want tea or a coffee'))
    await new Promise((r) => setTimeout(r, 300))
    expect(said).toHaveLength(0)
    expect(screen.queryByText('do you want tea or a coffee')).not.toBeInTheDocument()
  })
})
