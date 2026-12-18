import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { AssistantProvider } from '../../src/features/ai-assistant/AssistantProvider'
import { CHAT_IDLE_MINUTES, loadChat, loadHistory } from '../../src/features/ai-assistant/chatMemory'
import { stopSpeaking } from '../../src/features/ora/voice'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'

/**
 * The head of the chat panel is the topic of the conversation: what it began with. It stays the same for the whole conversation
 * and changes when a new one starts. Nothing says "Your personal assistant" any more. And a conversation nobody has used for
 * 3 minutes is over by itself: it moves to the history and the chat starts afresh.
 */

async function openChat(advance?: (ms: number) => void) {
  localStorage.clear()
  sessionStorage.clear()
  await backend.auth.register('chat-topic@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('chat-topic@example.com', peekDemoCode('chat-topic@example.com')!, '')
  const data = backend.data(me.id)
  await data.createList('Inbox')
  await data.saveSettings({ display_name: 'Ada Lovelace' })
  render(<MemoryRouter initialEntries={['/app']}><AuthProvider><DataProvider><AssistantProvider><p>the page</p></AssistantProvider></DataProvider></AuthProvider></MemoryRouter>)
  const user = userEvent.setup(advance ? { advanceTimers: advance } : undefined)
  await user.click(await screen.findByRole('button', { name: 'Open ORA chat' }, { timeout: 4000 }))
  const dialog = await screen.findByRole('dialog', { name: 'ORA chat' })
  const say = async (text: string) => { await user.type(within(dialog).getByLabelText('Message ORA'), `${text}{enter}`) }
  return { user, me, dialog, say }
}

beforeEach(() => {
  window.matchMedia = ((q: string) => ({ media: q, matches: q.includes('min-width'), addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
  Element.prototype.scrollTo = (() => {}) as typeof Element.prototype.scrollTo
  Element.prototype.setPointerCapture = () => {}
  Element.prototype.releasePointerCapture = () => {}
  Element.prototype.hasPointerCapture = () => false
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} unobserve() {} })
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('no model server here'))))
})
afterEach(() => {
  cleanup()
  stopSpeaking()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  delete (window as unknown as { matchMedia?: unknown }).matchMedia
})

describe('the head of the chat panel', () => {
  it('says "New conversation" before anything has been said, and nothing about being a personal assistant or its own name', async () => {
    const { dialog } = await openChat()
    expect(within(dialog).getByRole('heading', { level: 2, name: 'New conversation' })).toBeInTheDocument()
    expect(within(dialog).queryByText(/your personal assistant/i)).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('heading', { name: 'Taskflo AI (ORA)' })).not.toBeInTheDocument()
    expect(within(dialog).queryByTestId('chat-status')).not.toBeInTheDocument() // nothing is happening, so nothing is said
  })

  it('shows only the suggestions on an empty chat: no explanation of what the assistant is or does', async () => {
    const { dialog } = await openChat()
    expect(within(dialog).getByRole('heading', { name: 'Ready when you are' })).toBeInTheDocument()
    expect(within(dialog).getByRole('list', { name: 'Suggestions' })).toBeInTheDocument()
    expect(within(dialog).queryByText(/not a copy of you/i)).not.toBeInTheDocument()
    expect(within(dialog).queryByText(/answer from your own data/i)).not.toBeInTheDocument()
  })

  it('becomes what the conversation is about once it starts, and stays that way through the whole conversation', async () => {
    const { dialog, say } = await openChat()
    await say('Remind me to buy milk')
    expect(await within(dialog).findByRole('heading', { level: 2, name: 'Remind me to buy milk' })).toBeInTheDocument()
    await within(dialog).findByText(/Ok Ada, I.ve added that/)
    await say('What is on my calendar tomorrow?')
    await waitFor(() => expect(within(dialog).getAllByText(/calendar|nothing|tomorrow/i).length).toBeGreaterThan(0))
    expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent('Remind me to buy milk') // the later question did not rename it
  })

  it('changes when the person starts a new conversation', async () => {
    const { user, dialog, say } = await openChat()
    await say('Remind me to buy milk')
    await within(dialog).findByText(/Ok Ada, I.ve added that/)
    await user.click(within(dialog).getByRole('button', { name: 'New chat' }))
    expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent('New conversation')
    await say('Plan my Friday')
    expect(await within(dialog).findByRole('heading', { level: 2, name: 'Plan my Friday' })).toBeInTheDocument()
  })
})

describe('a conversation nobody is using', () => {
  const advance = (ms: number) => act(async () => { vi.advanceTimersByTime(ms) })
  const minutes = (n: number) => advance(n * 60_000)

  it('is 3 minutes', () => {
    expect(CHAT_IDLE_MINUTES).toBe(3)
  })

  it('starts a new conversation by itself after 3 minutes, even with the chat open, and keeps the old one in the history', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'], shouldAdvanceTime: true })
    const { me, dialog, say } = await openChat((ms) => vi.advanceTimersByTime(ms))
    await say('Remind me to buy milk')
    await within(dialog).findByText(/Ok Ada, I.ve added that/)
    await minutes(2)
    expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent('Remind me to buy milk') // not yet
    await minutes(1.2)
    await waitFor(() => expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent('New conversation'))
    expect(within(dialog).queryByRole('log')).not.toBeInTheDocument() // the old messages are off the screen
    expect(loadChat(me.id, 'tab', 0)).toEqual([])
    expect(loadHistory(me.id, 'tab').map((p) => p.messages[0]!.content)).toEqual(['Remind me to buy milk']) // not lost
  })

  it('counts typing as using it', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'], shouldAdvanceTime: true })
    const { user, dialog, say } = await openChat((ms) => vi.advanceTimersByTime(ms))
    await say('Remind me to buy milk')
    await within(dialog).findByText(/Ok Ada, I.ve added that/)
    await minutes(2)
    await user.type(within(dialog).getByLabelText('Message ORA'), 'and also')
    await minutes(2) // 4 minutes since the last message, but only 2 since the last key
    expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent('Remind me to buy milk')
    await minutes(1.2)
    await waitFor(() => expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent('New conversation'))
    expect(within(dialog).getByLabelText('Message ORA')).toHaveValue('and also') // what they were writing is not taken away
  })

  it('does nothing to an empty chat', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'], shouldAdvanceTime: true })
    const { me, dialog } = await openChat((ms) => vi.advanceTimersByTime(ms))
    await minutes(10)
    expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent('New conversation')
    expect(loadHistory(me.id, 'tab')).toEqual([])
  })
})
