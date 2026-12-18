import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { AssistantProvider } from '../../src/features/ai-assistant/AssistantProvider'
import { loadDeleted } from '../../src/features/tasks/taskHistory'
import { stopSpeaking } from '../../src/features/ora/voice'
import { backend } from '../../src/services'
import { executeAction } from '../../src/services/actions'
import { peekDemoCode } from '../../src/services/demoService'
import { ServiceError, type AssistantService } from '../../src/services/types'
import type { AiAction } from '../../src/types'

/**
 * Asking ORA to change something, or to delete something, does it at once: there is nothing to approve. The person takes it back by
 * typing undo within 30 seconds, and not after. There is no button and no countdown. Without a model the basic helper answers (the page cannot reach one here), and it makes its changes the same way.
 */

async function openChat(name: string | null = 'Ada Lovelace', seed?: (data: ReturnType<typeof backend.data>) => Promise<void>) {
  localStorage.clear()
  sessionStorage.clear()
  await backend.auth.register('chat-changes@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('chat-changes@example.com', peekDemoCode('chat-changes@example.com')!, '')
  const data = backend.data(me.id)
  await data.createList('Inbox')
  if (name) await data.saveSettings({ display_name: name })
  await seed?.(data)
  render(<MemoryRouter initialEntries={['/app']}><AuthProvider><DataProvider><AssistantProvider><p>the page</p></AssistantProvider></DataProvider></AuthProvider></MemoryRouter>)
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Open ORA chat' }, { timeout: 4000 }))
  const dialog = await screen.findByRole('dialog', { name: 'ORA chat' })
  const say = async (text: string) => {
    await user.type(within(dialog).getByLabelText('Message ORA'), `${text}{enter}`)
  }
  return { user, data, dialog, say }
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
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  delete (window as unknown as { matchMedia?: unknown }).matchMedia
})

describe('asking ORA to change something', () => {
  it('makes the change at once, shows no Approve, Dismiss, Undo button or countdown, and answers by name', async () => {
    const { data, dialog, say } = await openChat()
    await say('Remind me to buy milk')
    expect(await within(dialog).findByText(/Ok Ada, I.ve added that/)).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: /approve|dismiss|undo|delete$/i })).not.toBeInTheDocument()
    expect(within(dialog).queryByText(/waiting for your approval|needs your approval|proposed change|\d+s\)/i)).not.toBeInTheDocument()
    const s = await data.load()
    expect(s.tasks.map((t) => t.text.toLowerCase())).toEqual([expect.stringContaining('milk')])
    expect(s.actions[0]!.status).toBe('applied')
    expect(within(dialog).getByTestId('change')).toHaveAttribute('data-status', 'applied')
    expect(within(dialog).getByText('Done')).toBeInTheDocument()
  })

  it('does not use a name it does not have', async () => {
    const { dialog, say } = await openChat(null)
    await say('Remind me to buy milk')
    expect(await within(dialog).findByText(/^Ok, I.ve added that/)).toBeInTheDocument()
  })

  it('takes the change back when the person types undo, and says so', async () => {
    const { data, dialog, say } = await openChat()
    await say('Remind me to buy milk')
    await within(dialog).findByText(/Ok Ada, I.ve added that/)
    await say('undo that')
    expect(await within(dialog).findByText(/Ok Ada, I.ve undone that/)).toBeInTheDocument()
    expect((await data.load()).tasks).toHaveLength(0)
    expect(within(dialog).getByTestId('change')).toHaveAttribute('data-status', 'undone')
    expect(within(dialog).getByText('Undone')).toBeInTheDocument()
    expect((await data.load()).actions[0]!.status).toBe('undone') // the activity log says so too
  })

  it('answers undo itself, without asking the model, so it is instant and always true to what was done', async () => {
    const send = vi.fn()
    const { dialog, say } = await openChat()
    const real = backend.assistant.bind(backend)
    vi.spyOn(backend, 'assistant').mockImplementation((id) => ({ ...real(id), send: (...a: Parameters<AssistantService['send']>) => { send(a[0].at(-1)!.content); return real(id).send(...a) } }))
    await say('Remind me to buy milk')
    await within(dialog).findByText(/Ok Ada, I.ve added that/)
    await say('undo')
    await within(dialog).findByText(/Ok Ada, I.ve undone that/)
    expect(send).not.toHaveBeenCalledWith('undo')
  })

  it('cannot be undone once the 30 seconds are over, and says so', async () => {
    const { data, dialog, say } = await openChat()
    await say('Remind me to buy milk')
    await within(dialog).findByText(/Ok Ada, I.ve added that/)
    const real = Date.now.bind(Date)
    vi.spyOn(Date, 'now').mockImplementation(() => real() + 31_000)
    await say('undo that')
    expect(await within(dialog).findByText(/Sorry Ada, that was more than 30 seconds ago, so I can no longer undo it from here/)).toBeInTheDocument()
    expect((await data.load()).tasks).toHaveLength(1) // the task stays
    expect(within(dialog).getByText('Done')).toBeInTheDocument()
    expect((await data.load()).actions[0]!.status).toBe('applied')
  })

  it('undoes the latest change first, then the one before it, and then says there is nothing left', async () => {
    const { data, dialog, say } = await openChat()
    await say('Remind me to buy milk')
    await within(dialog).findByText(/Ok Ada, I.ve added that/)
    await say('Remind me to call mum')
    await waitFor(() => expect(within(dialog).getAllByText(/Ok Ada, I.ve added that/)).toHaveLength(2))
    await say('undo')
    await waitFor(async () => expect((await data.load()).tasks.map((t) => t.text.toLowerCase())).toEqual([expect.stringContaining('milk')]))
    await say('undo')
    await waitFor(async () => expect((await data.load()).tasks).toHaveLength(0))
    await say('undo')
    expect(await within(dialog).findByText(/There is nothing left to undo, Ada/)).toBeInTheDocument()
  })

  it('treats undo as an ordinary message when nothing has been changed in this conversation', async () => {
    const { data, dialog, say } = await openChat()
    await say('undo')
    expect(await within(dialog).findByText(/I can answer/)).toBeInTheDocument() // the basic helper answered it, as it would any message
    expect(within(dialog).queryByText(/undone that|nothing left to undo|more than 30 seconds/)).not.toBeInTheDocument()
    expect((await data.load()).tasks).toHaveLength(0)
  })

  it('does not take a different request that happens to contain the word for an undo', async () => {
    const { data, dialog, say } = await openChat()
    await say('Remind me to buy milk')
    await within(dialog).findByText(/Ok Ada, I.ve added that/)
    await say('Remind me to undo the formatting')
    await waitFor(() => expect(within(dialog).getAllByText(/Ok Ada, I.ve added that/)).toHaveLength(2))
    expect((await data.load()).tasks).toHaveLength(2)
  })
})

describe('deleting', () => {
  const stubbed = (data: ReturnType<typeof backend.data>, makeProposal: (snap: Awaited<ReturnType<typeof data.load>>) => AiAction): AssistantService => {
    let proposal: AiAction | null = null
    return {
      kind: 'ai', describe: '',
      send: async (_h, snap) => { proposal = makeProposal(snap); return { reply: 'Ok Ada, I’ve deleted it.', proposals: [proposal] } },
      apply: async (_id, snap) => { await executeAction(data, proposal!, snap); return { ...proposal!, status: 'applied' } },
      reject: async (id) => ({ id } as AiAction),
      markUndone: async () => [],
    }
  }
  const deleteTask = (snap: { tasks: Array<{ id: string; text: string }> }): AiAction => ({
    id: crypto.randomUUID(), kind: 'delete_task', summary: `Delete “${snap.tasks[0]!.text}”`, payload: { task_id: snap.tasks[0]!.id }, status: 'proposed', error: null, created_at: '2030-01-01T00:00:00Z',
  })

  it('happens the moment it is asked for, with nothing to confirm, and can be undone for 30 seconds like anything else', async () => {
    vi.spyOn(backend, 'assistant').mockImplementation((id) => stubbed(backend.data(id), deleteTask))
    const opened = await openChat('Ada Lovelace', async (d) => { await d.createTask({ list_id: (await d.load()).lists[0]!.id, text: 'Old report' }) })
    const data = opened.data
    await opened.say('Delete Old report')
    expect(await within(opened.dialog).findByText(/Ok Ada, I.ve deleted it/)).toBeInTheDocument()
    expect(within(opened.dialog).queryByRole('button', { name: /approve|dismiss|confirm|delete|yes|no|undo/i })).not.toBeInTheDocument()
    expect((await data.load()).tasks).toHaveLength(0) // gone already
    expect(within(opened.dialog).getByTestId('change')).toHaveAttribute('data-status', 'applied')
    const me = (await backend.auth.getUser())!.id
    expect(loadDeleted(me).map((d) => [d.text, d.list])).toEqual([['Old report', 'Inbox']]) // it is in the task history, as deleted
    await opened.say('undo')
    expect(await within(opened.dialog).findByText(/Ok Ada, I.ve undone that/)).toBeInTheDocument()
    expect((await data.load()).tasks.map((t) => t.text)).toEqual(['Old report']) // back
    expect(loadDeleted(me)).toEqual([]) // and a task that is back is not history
  })

  it('cannot be undone after the 30 seconds', async () => {
    vi.spyOn(backend, 'assistant').mockImplementation((id) => stubbed(backend.data(id), deleteTask))
    const opened = await openChat('Ada Lovelace', async (d) => { await d.createTask({ list_id: (await d.load()).lists[0]!.id, text: 'Old report' }) })
    const data = opened.data
    await opened.say('Delete Old report')
    await within(opened.dialog).findByText(/Ok Ada, I.ve deleted it/)
    const real = Date.now.bind(Date)
    vi.spyOn(Date, 'now').mockImplementation(() => real() + 31_000)
    await opened.say('undo')
    expect(await within(opened.dialog).findByText(/more than 30 seconds ago/)).toBeInTheDocument()
    expect((await data.load()).tasks).toHaveLength(0) // it stays deleted
    expect(loadDeleted((await backend.auth.getUser())!.id).map((d) => d.text)).toEqual(['Old report']) // and stays in the history
  })
})

describe('a change that does not go through', () => {
  const proposal: AiAction = { id: 'p1', kind: 'create_list', summary: 'Create the list “Errands”', payload: { name: 'Errands' }, status: 'proposed', error: null, created_at: '2030-01-01T00:00:00Z' }
  const stub = (apply: AssistantService['apply']): AssistantService => ({
    kind: 'ai', describe: '',
    send: async () => ({ reply: 'Ok Ada, I’ve created the list Errands.', proposals: [proposal] }),
    apply,
    reject: async (id) => ({ ...proposal, id, status: 'rejected' }),
    markUndone: async () => [],
  })

  it('is shown as not done, with the reason, and ORA says so, instead of leaving "I’ve created it" standing', async () => {
    vi.spyOn(backend, 'assistant').mockReturnValue(stub(async () => {
      throw new ServiceError('ORA is paused', undefined, { ...proposal, status: 'failed', error: 'ORA is paused' })
    }))
    const { data, dialog, say } = await openChat()
    await say('Make a list called Errands')
    expect(await within(dialog).findByText(/Sorry, I couldn.t do “Create the list “Errands””: ORA is paused/)).toBeInTheDocument()
    expect(within(dialog).getByTestId('change')).toHaveAttribute('data-status', 'failed')
    expect(within(dialog).getByText('Didn’t go through')).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Undo that change' })).not.toBeInTheDocument()
    expect((await data.load()).lists.map((l) => l.name)).toEqual(['Inbox'])
  })

  it('is not made, and not left waiting, when the data cannot be read first', async () => {
    const reject = vi.fn(async (id: string) => ({ ...proposal, id, status: 'rejected' as const }))
    const apply = vi.fn()
    vi.spyOn(backend, 'assistant').mockReturnValue({ ...stub(apply), reject })
    let broken = false
    const real = backend.data.bind(backend)
    vi.spyOn(backend, 'data').mockImplementation((id) => {
      const d = real(id)
      return { ...d, load: async () => { if (broken) throw new ServiceError('Could not read your data'); return d.load() } }
    })
    const { dialog, say } = await openChat()
    broken = true
    await say('Make a list called Errands')
    expect(await within(dialog).findByText(/I couldn.t make that change, so nothing has been changed/)).toBeInTheDocument()
    broken = false
    expect(apply).not.toHaveBeenCalled()
    await waitFor(() => expect(reject).toHaveBeenCalledWith('p1'))
    expect(within(dialog).queryByRole('button', { name: 'Undo that change' })).not.toBeInTheDocument()
  })
})
