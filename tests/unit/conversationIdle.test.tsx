import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { AssistantProvider } from '../../src/features/ai-assistant/AssistantProvider'
import { setWakeOn } from '../../src/features/ai-assistant/wake'
import { stopSpeaking } from '../../src/features/ora/voice'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'

/**
 * How long it stays with the person after it was called. The real figure is fifty seconds (conversation.ts); here it is shortened so the
 * test does not have to wait that long. The rest is the real chain: the listener, the provider, the chat and the voice.
 */
vi.mock('../../src/features/ai-assistant/conversation', async (original) => ({
  ...(await original<typeof import('../../src/features/ai-assistant/conversation')>()),
  CONVERSATION_MS: 1500,
}))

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
  vi.unstubAllGlobals()
  delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
  delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis
  delete (window as unknown as { matchMedia?: unknown }).matchMedia
  delete (globalThis as unknown as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance
})

describe('how long it stays with the person', () => {
  it('stays through the time it spends speaking, and ends only after the quiet that follows, the ring going with it', async () => {
    await signedIn()
    const fab = screen.getByRole('button', { name: 'Open ORA chat' })
    act(() => last().final('ora'))
    await waitFor(() => expect(said).toHaveLength(1))
    // still speaking its greeting, for longer than the time it waits: the wait has not started
    await new Promise((r) => setTimeout(r, 3000))
    expect(fab.querySelector('canvas.call-ring')).not.toBeNull()
    await finishSpeaking()
    await waitFor(() => expect(live()).toHaveLength(1), { timeout: 3000 })
    await new Promise((r) => setTimeout(r, 800))
    expect(fab.querySelector('canvas.call-ring')).not.toBeNull() // not yet: it counts from when it stopped speaking
    await waitFor(() => expect(fab.querySelector('canvas.call-ring')).toBeNull(), { timeout: 4000 })
    expect(said).toHaveLength(1) // it went quietly
    act(() => last().final('what is on my list today')) // and now the name is needed again
    await new Promise((r) => setTimeout(r, 300))
    expect(said).toHaveLength(1)
  }, 20000)

  it('starts the wait again with each request, so a conversation that goes on does not end in the middle', async () => {
    await signedIn()
    const fab = screen.getByRole('button', { name: 'Open ORA chat' })
    act(() => last().final('ora'))
    await waitFor(() => expect(said).toHaveLength(1))
    await finishSpeaking()
    await waitFor(() => expect(live()).toHaveLength(1), { timeout: 3000 })
    await new Promise((r) => setTimeout(r, 1000))
    act(() => last().final('what is on my list today')) // one second into its wait: it starts again after the answer
    await waitFor(() => expect(said).toHaveLength(2), { timeout: 4000 })
    await new Promise((r) => setTimeout(r, 1800)) // longer than the wait, but it was speaking all that time
    expect(fab.querySelector('canvas.call-ring')).not.toBeNull()
    await finishSpeaking()
    await waitFor(() => expect(live()).toHaveLength(1), { timeout: 3000 })
    act(() => last().final('which tasks are overdue'))
    await waitFor(() => expect(said).toHaveLength(3), { timeout: 4000 })
  }, 20000)
})
