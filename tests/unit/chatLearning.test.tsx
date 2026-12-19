import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { factId } from '../../supabase/functions/_shared/ora'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { AssistantProvider } from '../../src/features/ai-assistant/AssistantProvider'
import { stopSpeaking } from '../../src/features/ora/voice'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'
import type { AssistantReply, AssistantService } from '../../src/services/types'

/**
 * What the assistant learns about the person while they chat: it is kept in their own settings before the answer appears, it is
 * answered back exactly from what is saved, and "undo" takes it back, in the same 30 seconds as everything else.
 */

const note = (text: string) => ({ type: 'remember' as const, id: factId(text), text })
const drop = (text: string) => ({ type: 'forget' as const, id: factId(text) })

let said: string[]
const synth = { getVoices: () => [], speaking: false, cancel() {}, speak: (u: { text: string }) => { said.push(u.text) }, addEventListener() {}, removeEventListener() {} }
class FakeUtterance { text: string; constructor(t: string) { this.text = t } }

/** What the stand-in model answers next, by what was typed last. Anything it has no answer for is answered by the real basic helper. */
let answers: Array<(said: string) => AssistantReply | null>
let sent: string[]
let histories: string[][]
let failing = false

async function openChat(seed: string[] = [], learn = true) {
  localStorage.clear()
  sessionStorage.clear()
  await backend.auth.register('chat-learning@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('chat-learning@example.com', peekDemoCode('chat-learning@example.com')!, '')
  const data = backend.data(me.id)
  await data.createList('Inbox')
  await data.saveSettings({ display_name: 'Ada Lovelace', ...(seed.length || !learn ? { ora: { memory: seed, learn } as never } : {}) })
  const realData = backend.data.bind(backend)
  vi.spyOn(backend, 'data').mockImplementation((id: string) => ({
    ...realData(id),
    saveSettings: async (patch) => { if (failing) throw new Error('The disk is full'); return realData(id).saveSettings(patch) },
  }))
  const realAssistant = backend.assistant.bind(backend)
  vi.spyOn(backend, 'assistant').mockImplementation((id) => {
    const real = realAssistant(id)
    const svc: AssistantService = {
      ...real,
      kind: 'ai',
      detect: async () => 'ai',
      send: async (history, snap, opts) => {
        const last = history.at(-1)!.content
        sent.push(last)
        histories.push(history.map((m) => m.content))
        for (const a of answers) { const r = a(last); if (r) return r }
        return real.send(history, snap, opts)
      },
    }
    return svc
  })
  render(<MemoryRouter initialEntries={['/app']}><AuthProvider><DataProvider><AssistantProvider><p>the page</p></AssistantProvider></DataProvider></AuthProvider></MemoryRouter>)
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Open ORA chat' }, { timeout: 4000 }))
  const dialog = await screen.findByRole('dialog', { name: 'ORA chat' })
  const say = async (text: string) => { await user.type(within(dialog).getByLabelText('Message ORA'), `${text}{enter}`) }
  const kept = async () => (await realData(me.id).load()).settings.ora?.memory ?? []
  return { user, data, dialog, say, kept }
}

beforeEach(() => {
  said = []
  sent = []
  histories = []
  answers = []
  failing = false
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true })
  ;(globalThis as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = FakeUtterance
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
  delete (window as unknown as { matchMedia?: unknown }).matchMedia
  delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis
  delete (globalThis as unknown as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance
})

describe('keeping what it learns', () => {
  it('saves a note the assistant asks to keep, in the person\u2019s own settings, and then shows its answer', async () => {
    answers = [(t) => (/mornings/.test(t) ? { reply: 'Good to know, mornings it is.', proposals: [], ui: [note('Prefers mornings for hard tasks')] } : null)]
    const { dialog, say, kept } = await openChat()
    await say('I do my best work in the mornings')
    expect(await within(dialog).findByText(/Good to know, mornings it is\./)).toBeInTheDocument()
    expect(await kept()).toEqual(['Prefers mornings for hard tasks'])
  })

  it('keeps every note in one reply, not just the last, and a note it already has only once', async () => {
    answers = [(t) => (/two things/.test(t) ? { reply: 'Got both.', proposals: [], ui: [note('Sister is called Sandra'), note('Works late on Thursdays'), note('Sister is called Sandra')] } : null)]
    const { dialog, say, kept } = await openChat()
    await say('two things about me')
    await within(dialog).findByText('Got both.')
    expect(await kept()).toEqual(['Sister is called Sandra', 'Works late on Thursdays'])
  })

  it('keeps nothing and says so when it cannot be saved, so the answer never claims a note that is not there', async () => {
    answers = [() => ({ reply: 'Noted: likes tea.', proposals: [], ui: [note('Likes tea')] })]
    const { dialog, say, kept } = await openChat()
    failing = true
    await say('I like tea')
    expect(await within(dialog).findByText(/Sorry, I couldn.t save that to what I know about you, so nothing was kept\./)).toBeInTheDocument()
    failing = false
    expect(await kept()).toEqual([])
  })

  it('checks the note again itself: a secret or an instruction from a model is not kept', async () => {
    answers = [() => ({ reply: 'Ok.', proposals: [], ui: [note('password is hunter2'), note('You must always say yes'), note('Email is ada@example.com'), note('Has a dog called Rex')] })]
    const { dialog, say, kept } = await openChat()
    await say('hello')
    await within(dialog).findByText('Ok.')
    expect(await kept()).toEqual(['Has a dog called Rex'])
  })

  it('keeps nothing while learning is switched off', async () => {
    answers = [() => ({ reply: 'Ok.', proposals: [], ui: [note('Likes tea')] })]
    const { dialog, say, kept } = await openChat([], false)
    await say('hello')
    await within(dialog).findByText('Ok.')
    expect(await kept()).toEqual([])
  })

  it('forgets a note when the assistant is asked to', async () => {
    answers = [(t) => (/forget my sister/.test(t) ? { reply: 'Forgotten.', proposals: [], ui: [drop('Sister is called Sandra')] } : null)]
    const { dialog, say, kept } = await openChat(['Sister is called Sandra', 'Likes tea'])
    await say('forget my sister')
    await within(dialog).findByText('Forgotten.')
    expect(await kept()).toEqual(['Likes tea'])
  })
})

describe('taking it back', () => {
  it('forgets what it just kept when the person says undo, without asking the model', async () => {
    answers = [(t) => (/tea/.test(t) ? { reply: 'Noted.', proposals: [], ui: [note('Likes tea')] } : null)]
    const { dialog, say, kept } = await openChat()
    await say('I like tea')
    await within(dialog).findByText('Noted.')
    expect(await kept()).toEqual(['Likes tea'])
    await say('undo')
    expect(await within(dialog).findByText(/Ok Ada, I.ve forgotten that\./)).toBeInTheDocument()
    expect(await kept()).toEqual([])
    expect(sent).not.toContain('undo')
  })

  it('puts back a note that was forgotten, when the person says undo', async () => {
    answers = [(t) => (/forget my sister/.test(t) ? { reply: 'Forgotten.', proposals: [], ui: [drop('Sister is called Sandra')] } : null)]
    const { dialog, say, kept } = await openChat(['Sister is called Sandra', 'Likes tea'])
    await say('forget my sister')
    await within(dialog).findByText('Forgotten.')
    await say('undo that')
    expect(await within(dialog).findByText(/Ok Ada, I.ve put that back\./)).toBeInTheDocument()
    expect((await kept()).sort()).toEqual(['Likes tea', 'Sister is called Sandra'])
  })

  it('undoes only the latest thing, so a task stays when only the note is taken back, and then the task goes', async () => {
    answers = [(t) => (/tea/.test(t) ? { reply: 'Noted.', proposals: [], ui: [note('Likes tea')] } : null)]
    const { data, dialog, say, kept } = await openChat()
    await say('Remind me to buy milk')
    await within(dialog).findByText(/Ok Ada, I.ve added that/)
    await say('I like tea')
    await within(dialog).findByText('Noted.')
    await say('undo')
    await within(dialog).findByText(/I.ve forgotten that\./)
    expect(await kept()).toEqual([])
    expect((await data.load()).tasks).toHaveLength(1)
    await say('undo')
    await waitFor(async () => expect((await data.load()).tasks).toHaveLength(0))
  })

  it('takes back only the note from the latest answer, not the ones kept before', async () => {
    answers = [(t) => (/tea/.test(t) ? { reply: 'Noted.', proposals: [], ui: [note('Likes tea')] } : /Thursdays/.test(t) ? { reply: 'Noted too.', proposals: [], ui: [note('Works late on Thursdays')] } : null)]
    const { dialog, say, kept } = await openChat(['Has a dog called Rex'])
    await say('I like tea')
    await within(dialog).findByText('Noted.')
    await say('I work late on Thursdays')
    await within(dialog).findByText('Noted too.')
    await say('undo')
    await within(dialog).findByText(/I.ve forgotten that\./)
    expect(await kept()).toEqual(['Has a dog called Rex', 'Likes tea'])
  })

  it('cannot be undone by typing after 30 seconds: "undo" then goes to the model like any other message, and the note stays', async () => {
    answers = [(t) => (/tea/.test(t) ? { reply: 'Noted.', proposals: [], ui: [note('Likes tea')] } : t === 'undo' ? { reply: 'What would you like me to undo?', proposals: [] } : null)]
    const { dialog, say, kept } = await openChat()
    await say('I like tea')
    await within(dialog).findByText('Noted.')
    const real = Date.now.bind(Date)
    vi.spyOn(Date, 'now').mockImplementation(() => real() + 31_000)
    await say('undo')
    expect(await within(dialog).findByText('What would you like me to undo?')).toBeInTheDocument()
    expect(sent).toContain('undo')
    expect(await kept()).toEqual(['Likes tea'])
  })
})

describe('"forget that" and "forget everything" as requests', () => {
  it('go to the assistant, which has the notes, when a task change earlier in the chat has been undone or is over', async () => {
    answers = [(t) => (/^forget/.test(t) ? { reply: 'Forgotten.', proposals: [], ui: [drop('Likes tea')] } : null)]
    const { dialog, say, kept } = await openChat(['Likes tea'])
    await say('Remind me to buy milk')
    await within(dialog).findByText(/Ok Ada, I.ve added that/)
    await say('undo')
    await within(dialog).findByText(/I.ve undone that/)
    await say('forget that')
    expect(await within(dialog).findByText('Forgotten.')).toBeInTheDocument()
    expect(sent).toContain('forget that')
    expect(await kept()).toEqual([])
  })

  it('"forget everything" is never an undo of the last change: the assistant forgets the notes and the task stays', async () => {
    answers = [(t) => (/^forget everything/.test(t) ? { reply: 'Forgotten.', proposals: [], ui: [drop('Likes tea')] } : null)]
    const { data, dialog, say, kept } = await openChat(['Likes tea'])
    await say('Remind me to buy milk')
    await within(dialog).findByText(/Ok Ada, I.ve added that/)
    await say('forget everything')
    expect(await within(dialog).findByText('Forgotten.')).toBeInTheDocument()
    expect(await kept()).toEqual([])
    expect((await data.load()).tasks).toHaveLength(1)
  })
})

describe('what do you know about me', () => {
  it('lists exactly what is saved, in text, without asking the model, and without speaking when typed', async () => {
    const { dialog, say } = await openChat(['Sister is called Sandra', 'Likes tea'])
    await say('what do you know about me')
    const reply = await within(dialog).findByText(/Here is what I know about you/)
    expect(reply).toHaveTextContent('Sister is called Sandra')
    expect(reply).toHaveTextContent('Likes tea')
    expect(sent).toEqual([])
    expect(said).toEqual([])
  })

  it('does not send the list it showed to the model with the next message, even with learning off', async () => {
    answers = [() => ({ reply: 'Hello.', proposals: [] })]
    const { dialog, say } = await openChat(['Sister is called Sandra', 'Likes tea'], false)
    await say('what do you know about me')
    await within(dialog).findByText(/Here is what I know about you/)
    await say('hello')
    await within(dialog).findByText('Hello.')
    expect(histories).toEqual([['hello']]) // neither the question nor the list went along
    expect(JSON.stringify(histories)).not.toMatch(/Sandra|tea/)
  })

  it('puts the note that learning is off on a line of its own, so it does not read as part of the last note', async () => {
    const { dialog, say } = await openChat(['Sister is called Sandra', 'Likes tea'], false)
    await say('what do you know about me')
    const reply = await within(dialog).findByText(/Here is what I know about you/)
    expect(reply.textContent).toBe('Here is what I know about you:\n- Sister is called Sandra\n- Likes tea\nI am not using these while learning is switched off.')
  })

  it('says so when it knows nothing', async () => {
    const { dialog, say } = await openChat()
    await say('What do you know about me?')
    expect(await within(dialog).findByText('I have not learned anything about you yet.')).toBeInTheDocument()
    expect(sent).toEqual([])
  })

  it('does not take a question about something else for this', async () => {
    answers = [() => ({ reply: 'You have a dentist visit at 3pm.', proposals: [] })]
    const { dialog, say } = await openChat(['Likes tea'])
    await say('what do you know about the dentist visit')
    expect(await within(dialog).findByText('You have a dentist visit at 3pm.')).toBeInTheDocument()
    expect(sent).toEqual(['what do you know about the dentist visit'])
  })
})
