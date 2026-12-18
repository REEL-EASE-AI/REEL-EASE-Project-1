import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { AssistantProvider } from '../../src/features/ai-assistant/AssistantProvider'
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
  lang = ''
  interimResults = false
  continuous = false
  maxAlternatives = 1
  onaudiostart: (() => void) | null = null
  onresult: ((e: { resultIndex: number; results: unknown[] }) => void) | null = null
  onend: (() => void) | null = null
  onerror: ((e: { error?: string }) => void) | null = null
  start() {}
  stop() {
    window.setTimeout(() => {
      if (FakeRecognizer.heard) this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: FakeRecognizer.heard }], { isFinal: true })] })
      this.onend?.()
    }, 0)
  }
  abort() { window.setTimeout(() => this.onend?.(), 0) }
}

async function openChat() {
  localStorage.clear()
  sessionStorage.clear()
  await backend.auth.register('chat-voice@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('chat-voice@example.com', peekDemoCode('chat-voice@example.com')!, '')
  const data = backend.data(me.id)
  await data.createList('Inbox')
  await data.saveSettings({ display_name: 'Ada Lovelace' })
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
  FakeRecognizer.heard = ''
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
})
