import { act, cleanup, render, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { AssistantProvider } from '../../src/features/ai-assistant/AssistantProvider'
import { setWakeOn } from '../../src/features/ai-assistant/wake'
import { LINES, WAIT_WORD_MS, CUT_TAG } from '../../src/features/ora/spokenLines'
import { stopSpeaking } from '../../src/features/ora/voice'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'

/** What is heard while an answer by voice is slow, and what the model is told after the person talked over a reply. The model itself is a stand-in that answers when the test says so. */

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
  start() {}
  stop() {}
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

type Answer = { reply: string; proposals: never[]; ui: never[] }
let sends: Array<{ messages: Array<{ role: string; content: string }>; answer: (a: Answer) => void }> = []

async function signedIn() {
  localStorage.clear()
  await backend.auth.register('waiter@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('waiter@example.com', peekDemoCode('waiter@example.com')!, '')
  setWakeOn(me.id, true)
  const real = backend.assistant.bind(backend)
  vi.spyOn(backend, 'assistant').mockImplementation((id: string) => Object.assign(Object.create(real(id)), {
    send: (messages: Array<{ role: string; content: string }>) => new Promise<Answer>((answer) => { sends.push({ messages, answer }) }),
  }))
  render(
    <MemoryRouter initialEntries={['/app']}>
      <AuthProvider><DataProvider><AssistantProvider><p>the page</p></AssistantProvider></DataProvider></AuthProvider>
    </MemoryRouter>,
  )
  await waitFor(() => expect(live().length).toBeGreaterThan(0), { timeout: 4000 })
}
const reply = (text: string): Answer => ({ reply: text, proposals: [], ui: [] })

beforeEach(() => {
  FakeRec.all = []
  said = []
  sends = []
  ;(window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition = FakeRec
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true })
  ;(globalThis as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = FakeUtterance
  window.matchMedia = ((q: string) => ({ media: q, matches: q.includes('min-width'), addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
  Element.prototype.scrollTo = (() => {}) as typeof Element.prototype.scrollTo
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} unobserve() {} })
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('no model server here'))))
})
afterEach(() => {
  cleanup()
  stopSpeaking()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
  delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis
  delete (window as unknown as { matchMedia?: unknown }).matchMedia
  delete (globalThis as unknown as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance
})

describe('a slow answer by voice', () => {
  it('stays quiet while the answer is quick, and says a word only when it is slow, which the answer then replaces', async () => {
    await signedIn()
    act(() => last().final('hey ora what is on my list today'))
    await waitFor(() => expect(sends).toHaveLength(1), { timeout: 4000 })
    expect(said).toHaveLength(0) // nothing is said while it is still within a normal wait
    await waitFor(() => expect(said.length).toBeGreaterThan(0), { timeout: WAIT_WORD_MS + 3000 })
    expect(LINES.wait).toContain(said[0]!.text)
    expect(said).toHaveLength(1)
    await act(async () => { sends[0]!.answer(reply('You have nothing on today.')) })
    await waitFor(() => expect(said.at(-1)!.text).toBe('You have nothing on today.'), { timeout: 4000 })
    expect(said.filter((u) => LINES.wait.includes(u.text))).toHaveLength(1) // once, not again
  }, 15_000)

  it('does not say a word at all when the answer comes in good time', async () => {
    await signedIn()
    act(() => last().final('hey ora what is on my list today'))
    await waitFor(() => expect(sends).toHaveLength(1), { timeout: 4000 })
    await act(async () => { sends[0]!.answer(reply('You have nothing on today.')) })
    await waitFor(() => expect(said.map((u) => u.text)).toEqual(['You have nothing on today.']), { timeout: 4000 })
    await act(async () => { await new Promise((r) => setTimeout(r, WAIT_WORD_MS + 500)) })
    expect(said.map((u) => u.text)).toEqual(['You have nothing on today.']) // the timer was cancelled by the answer
  }, 15_000)
})

describe('talking over a reply', () => {
  it('tells the model which reply was cut off, so it carries on instead of saying it all again', async () => {
    await signedIn()
    act(() => last().final('hey ora what is on my list today'))
    await waitFor(() => expect(sends).toHaveLength(1), { timeout: 4000 })
    await act(async () => { sends[0]!.answer(reply('You have the dentist at three, then a call with Sam at five, and the invoice is due.')) })
    await waitFor(() => expect(said.length).toBe(1), { timeout: 4000 })
    act(() => stopSpeaking()) // the person talks over it
    act(() => last().final('hey ora what time is the dentist'))
    await waitFor(() => expect(sends).toHaveLength(2), { timeout: 4000 })
    const cut = sends[1]!.messages.find((m) => m.role === 'assistant')!
    expect(cut.content).toBe(`${CUT_TAG} You have the dentist at three, then a call with Sam at five, and the invoice is due.`)
  }, 15_000)

  it('says nothing about it when the reply was said to the end', async () => {
    await signedIn()
    act(() => last().final('hey ora what is on my list today'))
    await waitFor(() => expect(sends).toHaveLength(1), { timeout: 4000 })
    await act(async () => { sends[0]!.answer(reply('You have the dentist at three, then a call with Sam at five, and the invoice is due.')) })
    await waitFor(() => expect(said.length).toBe(1), { timeout: 4000 })
    await act(async () => { synth.speaking = false; said[0]!.onend?.() }) // it finished
    act(() => last().final('hey ora what time is the dentist'))
    await waitFor(() => expect(sends).toHaveLength(2), { timeout: 4000 })
    expect(sends[1]!.messages.some((m) => m.content.includes(CUT_TAG))).toBe(false)
  }, 15_000)
})
