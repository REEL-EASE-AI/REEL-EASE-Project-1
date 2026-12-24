import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { AssistantProvider } from '../../src/features/ai-assistant/AssistantProvider'
import { writeOraDevice, type OraDevice } from '../../src/features/ora/oraSettings'
import { stopSpeaking } from '../../src/features/ora/voice'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'

/**
 * Recording a message by voice ends in one of two ways. Stop turns what was said into text in the message box, to read and change
 * before it is sent. Send turns it into text and sends it at once. Cancel throws it away.
 */

/** The browser's speech recogniser, stood in for: when told to stop it reports what it "heard", then ends. */
class FakeRecognizer {
  static heard = ''
  static instances: FakeRecognizer[] = []
  /** A stopped recogniser waits for `release()` before it reports what it heard and ends, as the browser's online service can take a while. */
  static slow = false
  /** A stopped recogniser never says it has ended. */
  static neverEnds = false
  /** Reports this error as soon as it is started, then ends. */
  static errorOnStart = ''
  aborted = false
  release: (() => void) | null = null
  lang = ''
  interimResults = false
  continuous = false
  maxAlternatives = 1
  onaudiostart: (() => void) | null = null
  onresult: ((e: { resultIndex: number; results: unknown[] }) => void) | null = null
  onend: (() => void) | null = null
  onerror: ((e: { error?: string }) => void) | null = null
  constructor() { FakeRecognizer.instances.push(this) }
  start() {
    if (FakeRecognizer.errorOnStart) window.setTimeout(() => { this.onerror?.({ error: FakeRecognizer.errorOnStart }); this.onend?.() }, 0)
  }
  /** Says something: a phrase that is finished, or one that is still being said. */
  say(text: string, final = true) { this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: final })] }) }
  finish() {
    if (FakeRecognizer.heard) this.say(FakeRecognizer.heard)
    this.onend?.()
  }
  stop() {
    if (FakeRecognizer.neverEnds) return
    if (FakeRecognizer.slow) { this.release = () => this.finish(); return }
    window.setTimeout(() => this.finish(), 0)
  }
  abort() { this.aborted = true; window.setTimeout(() => this.onend?.(), 0) }
}

/** The browser's speech synthesis, stood in for: it only records what it was asked to say. */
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
let said: string[] = []
const synth = {
  speaking: false,
  getVoices: () => [],
  cancel() { synth.speaking = false },
  speak(u: FakeUtterance) { synth.speaking = true; said.push(u.text) },
  addEventListener() {},
  removeEventListener() {},
}

async function openChat(device: Partial<OraDevice> = {}) {
  localStorage.clear()
  sessionStorage.clear()
  await backend.auth.register('chat-voice@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('chat-voice@example.com', peekDemoCode('chat-voice@example.com')!, '')
  const data = backend.data(me.id)
  await data.createList('Inbox')
  await data.saveSettings({ display_name: 'Ada Lovelace' })
  writeOraDevice(me.id, device)
  render(<MemoryRouter initialEntries={['/app']}><AuthProvider><DataProvider><AssistantProvider><p>the page</p></AssistantProvider></DataProvider></AuthProvider></MemoryRouter>)
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Open ORA chat' }, { timeout: 4000 }))
  const dialog = await screen.findByRole('dialog', { name: 'ORA chat' })
  const box = () => within(dialog).getByRole('textbox', { name: 'Message ORA' }) as HTMLInputElement
  const record = async (heard: string) => {
    FakeRecognizer.heard = heard
    await user.click(within(dialog).getByRole('button', { name: 'Dictate' }))
    return within(dialog).getByRole('group', { name: 'Recording' })
  }
  return { user, data, dialog, box, record }
}

beforeEach(() => {
  said = []
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true })
  ;(globalThis as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = FakeUtterance
  FakeRecognizer.heard = ''
  FakeRecognizer.instances = []
  FakeRecognizer.slow = false
  FakeRecognizer.neverEnds = false
  FakeRecognizer.errorOnStart = ''
  ;(window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition = FakeRecognizer
  window.matchMedia = ((q: string) => ({ media: q, matches: q.includes('min-width'), addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
  Element.prototype.scrollTo = (() => {}) as typeof Element.prototype.scrollTo
  Element.prototype.setPointerCapture = () => {}
  Element.prototype.releasePointerCapture = () => {}
  Element.prototype.hasPointerCapture = () => false
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} unobserve() {} })
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('no model server here'))))
})
afterEach(() => {
  cleanup()
  stopSpeaking()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
  delete (window as unknown as { matchMedia?: unknown }).matchMedia
  delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis
  delete (globalThis as unknown as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance
})

describe('recording a message by voice', () => {
  it('the message box says "Ask ORA"', async () => {
    const { box } = await openChat()
    expect(box()).toHaveAttribute('placeholder', 'Ask ORA')
  })

  it('has a Cancel, a Stop and a Send while recording', async () => {
    const { dialog, record } = await openChat()
    const bar = await record('remind me to buy milk')
    expect(within(bar).getByRole('button', { name: 'Cancel recording' })).toBeEnabled()
    expect(within(bar).getByRole('button', { name: 'Stop recording and review what you said' })).toBeEnabled()
    expect(within(bar).getByRole('button', { name: 'Stop recording and send what you said' })).toBeEnabled()
    expect(within(dialog).queryByRole('textbox', { name: 'Message ORA' })).not.toBeInTheDocument() // the bar takes the box's place
  })

  it('Send turns what was said into text and sends it at once, without the person having to do anything more', async () => {
    const { user, data, dialog, box, record } = await openChat()
    const bar = await record('remind me to buy milk')
    await user.click(within(bar).getByRole('button', { name: 'Stop recording and send what you said' }))
    const log = await within(dialog).findByRole('log', { name: 'Conversation' })
    expect(within(log).getByText(/remind me to buy milk/i)).toBeInTheDocument() // their words, as text, in the conversation
    expect(await within(dialog).findByText(/Ok Ada, I.ve added that/)).toBeInTheDocument() // and it was answered
    expect(within(dialog).queryByRole('group', { name: 'Recording' })).not.toBeInTheDocument()
    expect(box().value).toBe('')
    expect((await data.load()).tasks.map((t) => t.text.toLowerCase())).toEqual([expect.stringContaining('milk')])
  })

  it('Stop turns what was said into text in the message box to read first, and sends nothing', async () => {
    const { user, data, dialog, box, record } = await openChat()
    const bar = await record('remind me to buy milk')
    await user.click(within(bar).getByRole('button', { name: 'Stop recording and review what you said' }))
    await waitFor(() => expect(box().value).toMatch(/remind me to buy milk/i))
    expect(within(dialog).queryByRole('group', { name: 'Recording' })).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('log')).not.toBeInTheDocument() // nothing has been sent
    expect((await data.load()).tasks).toHaveLength(0)
    // they can change it, and then send it themselves
    await user.clear(box())
    await user.type(box(), 'Remind me to buy bread{enter}')
    expect(await within(dialog).findByText(/Ok Ada, I.ve added that/)).toBeInTheDocument()
    expect((await data.load()).tasks.map((t) => t.text.toLowerCase())).toEqual([expect.stringContaining('bread')])
  })

  it('Send also sends what was already typed in the box before recording, in front of what was said', async () => {
    const { user, data, dialog, box, record } = await openChat()
    await user.type(box(), 'Remind me to')
    const bar = await record('buy milk')
    await user.click(within(bar).getByRole('button', { name: 'Stop recording and send what you said' }))
    const log = await within(dialog).findByRole('log', { name: 'Conversation' })
    expect(within(log).getByText(/remind me to buy milk/i)).toBeInTheDocument()
    await within(dialog).findByText(/Ok Ada, I.ve added that/)
    expect((await data.load()).tasks).toHaveLength(1)
  })

  it('Cancel throws away what was said: nothing in the box, nothing sent', async () => {
    const { user, dialog, box, record } = await openChat()
    const bar = await record('remind me to buy milk')
    await user.click(within(bar).getByRole('button', { name: 'Cancel recording' }))
    await waitFor(() => expect(within(dialog).queryByRole('group', { name: 'Recording' })).not.toBeInTheDocument())
    await new Promise((r) => setTimeout(r, 50))
    expect(box().value).toBe('')
    expect(within(dialog).queryByRole('log')).not.toBeInTheDocument()
  })

  it('Send with nothing heard sends nothing', async () => {
    const { user, dialog, box, record } = await openChat()
    const bar = await record('')
    await user.click(within(bar).getByRole('button', { name: 'Stop recording and send what you said' }))
    await waitFor(() => expect(within(dialog).queryByRole('group', { name: 'Recording' })).not.toBeInTheDocument())
    await new Promise((r) => setTimeout(r, 50))
    expect(box().value).toBe('')
    expect(within(dialog).queryByRole('log')).not.toBeInTheDocument()
    expect(await within(dialog).findByText('Nothing was heard. Try again')).toBeInTheDocument() // and it says so, never nothing at all
  })

  it('cannot Send while the assistant is still answering, but can still Stop to read what was said', async () => {
    const { user, dialog, box, record } = await openChat()
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {}))) // the model never answers, so the assistant keeps thinking
    await user.type(box(), 'hello{enter}')
    await waitFor(() => expect(within(dialog).getByTestId('chat-status')).toHaveTextContent('Thinking'))
    const bar = await record('remind me to buy milk')
    expect(within(bar).getByRole('button', { name: 'Stop recording and send what you said' })).toBeDisabled()
    await user.click(within(bar).getByRole('button', { name: 'Stop recording and review what you said' }))
    await waitFor(() => expect(box().value).toMatch(/remind me to buy milk/i))
  })

  it('waits for the browser to finish writing down what was said, and a new recording cannot start in the middle of that', async () => {
    FakeRecognizer.slow = true
    const { user, dialog, box, record } = await openChat()
    const bar = await record('remind me to buy milk')
    await user.click(within(bar).getByRole('button', { name: 'Stop recording and send what you said' }))
    expect(within(dialog).queryByRole('group', { name: 'Recording' })).not.toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Dictate' })).toBeDisabled() // not while the last one is being written down
    expect(within(dialog).getByTestId('chat-status')).toHaveTextContent('Thinking')
    expect(FakeRecognizer.instances).toHaveLength(1)
    FakeRecognizer.instances[0]!.release!() // the browser has it now
    expect(await within(dialog).findByText(/Ok Ada, I.ve added that/)).toBeInTheDocument()
    expect(box().value).toBe('')
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Dictate' })).toBeEnabled())
    // and the next recording works, and is its own: the first one's words are not in it
    FakeRecognizer.slow = false
    const bar2 = await record('remind me to buy bread')
    expect(FakeRecognizer.instances).toHaveLength(2)
    await user.click(within(bar2).getByRole('button', { name: 'Stop recording and send what you said' }))
    const log = await within(dialog).findByRole('log', { name: 'Conversation' })
    await waitFor(() => expect(within(log).getByText('Remind me to buy bread.')).toBeInTheDocument())
    expect(within(log).getAllByText('Remind me to buy milk.')).toHaveLength(1) // said once, sent once
  })

  it('starts the browser listening again when it ends by itself in the middle of a recording, and keeps what was heard', async () => {
    const { user, data, dialog, record } = await openChat()
    const bar = await record('buy milk')
    const first = FakeRecognizer.instances[0]!
    first.say('remind me to', false) // being said, not finished
    first.onend?.() // the browser's service ends its session by itself, as it does after a silence
    expect(FakeRecognizer.instances).toHaveLength(2) // it listens again
    expect(within(dialog).getByRole('group', { name: 'Recording' })).toBe(bar) // the recording bar is still there
    await user.click(within(bar).getByRole('button', { name: 'Stop recording and send what you said' }))
    const log = await within(dialog).findByRole('log', { name: 'Conversation' })
    expect(within(log).getByText(/remind me to buy milk/i)).toBeInTheDocument() // both parts, in order
    expect(await within(dialog).findByText(/Ok Ada, I.ve added that/)).toBeInTheDocument()
    expect((await data.load()).tasks).toHaveLength(1)
  })

  it('uses what it had heard if the browser never says it has finished, and lets go of the microphone', async () => {
    FakeRecognizer.neverEnds = true
    const { user, dialog, record } = await openChat()
    const bar = await record('')
    FakeRecognizer.instances[0]!.say('remind me to buy milk', false) // heard, but never finished
    await user.click(within(bar).getByRole('button', { name: 'Stop recording and send what you said' }))
    const log = await within(dialog).findByRole('log', { name: 'Conversation' }, { timeout: 7000 })
    expect(within(log).getByText(/remind me to buy milk/i)).toBeInTheDocument()
    expect(FakeRecognizer.instances[0]!.aborted).toBe(true)
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Dictate' })).toBeEnabled())
  }, 15000)

  it('says when the microphone is blocked, and the next try works once it is allowed', async () => {
    FakeRecognizer.errorOnStart = 'not-allowed'
    const { user, dialog, record } = await openChat()
    await user.click(within(dialog).getByRole('button', { name: 'Dictate' }))
    expect(await within(dialog).findByText(/The microphone is blocked/)).toBeInTheDocument()
    expect(within(dialog).queryByRole('group', { name: 'Recording' })).not.toBeInTheDocument()
    FakeRecognizer.errorOnStart = ''
    const bar = await record('remind me to buy milk')
    await user.click(within(bar).getByRole('button', { name: 'Stop recording and send what you said' }))
    expect(await within(dialog).findByText(/Ok Ada, I.ve added that/)).toBeInTheDocument()
  })

  it('answers something typed in text only, even with every voice switch on', async () => {
    const { user, dialog, box } = await openChat({ readAloud: true, spokenConfirmations: true, spokenUpdates: true })
    await user.type(box(), 'Remind me to buy milk{enter}')
    expect(await within(dialog).findByText(/Ok Ada, I.ve added that/)).toBeInTheDocument()
    await user.type(box(), 'undo{enter}') // taking a change back by typing is answered in text as well
    expect(await within(dialog).findByText(/I.ve undone that/)).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 100))
    expect(said).toEqual([])
    expect(within(dialog).queryByTestId('chat-status')).toBeNull() // nothing is speaking, and nothing else is going on
  })

  it('answers a suggestion that was clicked in text only', async () => {
    const { user, dialog } = await openChat({ readAloud: true })
    const first = within(dialog).getByRole('list', { name: 'Suggestions' }).querySelector('button')!
    await user.click(first)
    await within(dialog).findByRole('log', { name: 'Conversation' })
    await waitFor(() => expect(within(dialog).queryByTestId('chat-status')).toBeNull()) // it has answered
    await new Promise((r) => setTimeout(r, 100))
    expect(said).toEqual([])
  })

  it('still reads out the answer to something dictated and sent, when the person has asked for replies to be read aloud', async () => {
    const { user, dialog, record } = await openChat({ readAloud: true })
    const bar = await record('remind me to buy milk')
    await user.click(within(bar).getByRole('button', { name: 'Stop recording and send what you said' }))
    expect(await within(dialog).findByText(/Ok Ada, I.ve added that/)).toBeInTheDocument()
    await waitFor(() => expect(said.join(' ')).toMatch(/Ok Ada, I.ve added that/))
  })

  /** Every message sent to the assistant, and whether it was asked for a short, spoken answer. */
  const watchAsks = () => {
    const asks: Array<{ text: string; spoken: boolean }> = []
    const real = backend.assistant.bind(backend)
    vi.spyOn(backend, 'assistant').mockImplementation((id) => {
      const r = real(id)
      return { ...r, send: async (h, s, o) => { asks.push({ text: h.at(-1)!.content, spoken: o?.spoken === true }); return r.send(h, s, o) } }
    })
    return asks
  }

  it('asks for a short, spoken answer to something dictated when replies are read aloud, and never to something typed', async () => {
    const asks = watchAsks()
    const { user, dialog, box, record } = await openChat({ readAloud: true })
    const bar = await record('remind me to buy milk')
    await user.click(within(bar).getByRole('button', { name: 'Stop recording and send what you said' }))
    expect(await within(dialog).findByText(/Ok Ada, I.ve added that/)).toBeInTheDocument()
    await user.type(box(), 'explain how tea is made{enter}')
    await waitFor(() => expect(asks).toHaveLength(2))
    expect(asks).toEqual([{ text: 'Remind me to buy milk.', spoken: true }, { text: 'explain how tea is made', spoken: false }])
  })

  it('asks for the usual full answer to something dictated when replies are not read aloud', async () => {
    const asks = watchAsks()
    const { user, dialog, record } = await openChat({ readAloud: false })
    const bar = await record('remind me to buy milk')
    await user.click(within(bar).getByRole('button', { name: 'Stop recording and send what you said' }))
    expect(await within(dialog).findByRole('log', { name: 'Conversation' })).toBeInTheDocument()
    await waitFor(() => expect(asks).toHaveLength(1))
    expect(asks[0]).toEqual({ text: 'Remind me to buy milk.', spoken: false })
  })

  it('shows three tiny circles in the conversation, and not the word Thinking, while it works on an answer', async () => {
    const { user, dialog, box } = await openChat()
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {}))) // no answer yet
    await user.type(box(), 'hello{enter}')
    const wait = await within(await within(dialog).findByRole('log')).findByRole('status')
    expect(wait.querySelectorAll('.typing-dot[aria-hidden="true"]')).toHaveLength(3)
    expect(wait.querySelector('.sr-only')).toHaveTextContent('Thinking') // the word is left for a screen reader
    expect(within(wait).queryByText('Thinking', { ignore: '.sr-only' })).not.toBeInTheDocument()
  })
})
