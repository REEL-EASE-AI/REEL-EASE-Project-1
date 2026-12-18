import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { AssistantProvider } from '../../src/features/ai-assistant/AssistantProvider'
import { archiveChat, loadChat, loadHistory, saveChat } from '../../src/features/ai-assistant/chatMemory'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'
import type { ChatMessage } from '../../src/types'

/** The clock icon in the chat's header opens the earlier conversations with ORA, not the list of changes it made. */

const say = (id: string, role: ChatMessage['role'], content: string): ChatMessage => ({ id, role, content })

async function openChat(seed: boolean, current: ChatMessage[] = []) {
  localStorage.clear()
  sessionStorage.clear()
  await backend.auth.register('history@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('history@example.com', peekDemoCode('history@example.com')!, '')
  if (seed) {
    archiveChat(me.id, 'tab', [say('a1', 'user', 'What is on my calendar tomorrow?'), say('a2', 'assistant', 'You have the dentist at 13:00.')], Date.now() - 86_400_000)
    archiveChat(me.id, 'tab', [say('b1', 'user', 'Remind me to call mum'), say('b2', 'assistant', 'Ok, I will remind you.')], Date.now() - 3_600_000)
  }
  if (current.length) saveChat(me.id, 'tab', current)
  render(<MemoryRouter initialEntries={['/app']}><AuthProvider><DataProvider><AssistantProvider><p>the page</p></AssistantProvider></DataProvider></AuthProvider></MemoryRouter>)
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Open ORA chat' }, { timeout: 4000 }))
  return Object.assign(user, { me })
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
  vi.unstubAllGlobals()
  delete (window as unknown as { matchMedia?: unknown }).matchMedia
})

describe('the history icon in the chat', () => {
  it('lists the earlier conversations, newest first, and not the list of changes', async () => {
    const user = await openChat(true)
    expect(screen.queryByRole('button', { name: 'Assistant activity' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Conversation history' }))
    const dialog = await screen.findByRole('dialog', { name: 'Conversation history' })
    const rows = within(dialog).getAllByRole('button').filter((b) => /call mum|calendar/i.test(b.textContent ?? ''))
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining('Remind me to call mum'), expect.stringContaining('What is on my calendar tomorrow')])
    expect(within(dialog).queryByText(/Changes the assistant/)).not.toBeInTheDocument()
  })

  it('has no buttons or links along the bottom: no "All conversations", no "Close"', async () => {
    const user = await openChat(true)
    await user.click(screen.getByRole('button', { name: 'Conversation history' }))
    const dialog = await screen.findByRole('dialog', { name: 'Conversation history' })
    expect(within(dialog).queryByRole('link', { name: 'All conversations' })).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
    expect(within(dialog).getAllByRole('button')).toHaveLength(2) // only the two conversations
  })

  it('says so when there are no earlier conversations, and Escape closes it', async () => {
    const user = await openChat(false)
    await user.click(screen.getByRole('button', { name: 'Conversation history' }))
    const dialog = await screen.findByRole('dialog', { name: 'Conversation history' })
    expect(within(dialog).getByText(/Earlier conversations with Taskflo AI \(ORA\) will be listed here/)).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Conversation history' })).not.toBeInTheDocument())
  })
})

describe('continuing an earlier conversation', () => {
  /** Opens the history and clicks one conversation: that is all there is to it. */
  const pick = async (user: Awaited<ReturnType<typeof openChat>>, title: RegExp) => {
    await user.click(screen.getByRole('button', { name: 'Conversation history' }))
    const dialog = await screen.findByRole('dialog', { name: 'Conversation history' })
    await user.click(within(dialog).getByRole('button', { name: title }))
  }

  it('carries on from it as soon as it is clicked: no preview and no question first', async () => {
    const user = await openChat(true)
    await pick(user, /What is on my calendar tomorrow/)
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Conversation history' })).not.toBeInTheDocument()) // the history closes by itself
    expect(screen.getAllByRole('dialog').map((d) => d.getAttribute('aria-label'))).toEqual(['ORA chat']) // and nothing else opens: no preview
    expect(screen.queryByRole('button', { name: 'Continue this conversation' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument()
    const log = await screen.findByRole('log', { name: 'Conversation' })
    expect(within(log).getByText('What is on my calendar tomorrow?')).toBeInTheDocument()
    expect(within(log).getByText('You have the dentist at 13:00.')).toBeInTheDocument()
  })

  it('takes it out of the history because it is the chat again, and kept as the chat in progress, with the cursor in the box', async () => {
    const user = await openChat(true)
    await pick(user, /What is on my calendar tomorrow/)
    await screen.findByRole('log', { name: 'Conversation' })
    expect(loadHistory(user.me.id, 'tab').map((p) => p.id)).toEqual(['b1']) // the other one is still there, this one is not
    expect(loadChat(user.me.id, 'tab', 0).map((m) => m.id)).toEqual(['a1', 'a2'])
    expect(screen.getByLabelText('Message ORA')).toHaveFocus()
  })

  it('does not lose the conversation that was on screen: it goes to the history first', async () => {
    const now = [say('c1', 'user', 'Plan my Friday'), say('c2', 'assistant', 'Here is a plan for Friday.')]
    const user = await openChat(true, now)
    const log = await screen.findByRole('log', { name: 'Conversation' })
    expect(within(log).getByText('Plan my Friday')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Plan my Friday' })).toBeInTheDocument() // the topic heads the panel
    await pick(user, /What is on my calendar tomorrow/)
    await waitFor(() => expect(screen.queryByText('Plan my Friday')).not.toBeInTheDocument())
    expect(loadHistory(user.me.id, 'tab').map((p) => p.id).sort()).toEqual(['b1', 'c1'])
    // and it can be picked up again the same way
    await pick(user, /Plan my Friday/)
    expect(await screen.findByText('Here is a plan for Friday.')).toBeInTheDocument()
    expect(loadHistory(user.me.id, 'tab').map((p) => p.id).sort()).toEqual(['a1', 'b1'])
  })

  it('cannot be picked while ORA is still answering, so the answer does not land in the wrong conversation', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {}))) // the answer never comes during this test
    const user = await openChat(true)
    await user.type(screen.getByLabelText('Message ORA'), 'hello there{Enter}')
    await user.click(screen.getByRole('button', { name: 'Conversation history' }))
    const dialog = await screen.findByRole('dialog', { name: 'Conversation history' })
    for (const row of within(dialog).getAllByRole('button')) expect(row).toBeDisabled()
    await user.click(within(dialog).getByRole('button', { name: /What is on my calendar tomorrow/ }))
    expect(loadHistory(user.me.id, 'tab').map((p) => p.id).sort()).toEqual(['a1', 'b1']) // nothing was picked up
  })
})
