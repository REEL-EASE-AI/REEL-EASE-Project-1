import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from '../../src/app/AuthProvider'
import { DataProvider, useStore } from '../../src/app/DataProvider'
import { useWakeOn, useWakeWord } from '../../src/features/ai-assistant/wake'
import { CHAT_CLEARED, archiveChat, clearChat, loadChat, loadHistory, saveChat } from '../../src/features/ai-assistant/chatMemory'
import { OraSettingsPage } from '../../src/features/ora/OraSettingsPage'
import { WAKE_NAMES } from '../../src/lib/wakeWord'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'
import { ServiceError } from '../../src/services/types'
import type { AiAction } from '../../src/types'

/** ORA's settings page, end to end on the demo backend (the browser's storage stands in for the database). */

/** A stand-in for the browser's speech recogniser. */
class FakeRec {
  static all: FakeRec[] = []
  continuous = false; interimResults = false; maxAlternatives = 1; lang = ''
  onaudiostart: (() => void) | null = null
  onresult: ((e: unknown) => void) | null = null
  onend: (() => void) | null = null
  onerror: ((e: { error?: string }) => void) | null = null
  constructor() { FakeRec.all.push(this) }
  start() {}
  stop() {}
  abort() {}
  say(text: string) { this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: true })] }) }
}
const rec = () => FakeRec.all[FakeRec.all.length - 1]!

/** Listens for the name the way the app does while the switch is on. */
function Listener() {
  const { user } = useAuth()
  const [on] = useWakeOn(user?.id)
  useWakeWord({ active: on, names: WAKE_NAMES, onHeard: () => {}, onBlocked: () => {} })
  return null
}

/** Shows a marker once the account's data has loaded, so a test never acts on a screen that is still filling in. */
function Ready() {
  const { loading } = useStore()
  return loading ? null : <i data-testid="ready" />
}

const action = (over: Partial<AiAction>): AiAction => ({
  id: crypto.randomUUID(), kind: 'create_tasks', summary: 'Add two tasks', payload: { tasks: [] }, status: 'proposed', error: null, created_at: new Date().toISOString(), ...over,
})

async function open(path = '/app/settings/ora', seed?: (userId: string) => void | Promise<void>) {
  localStorage.clear()
  sessionStorage.clear()
  const me = await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
  await backend.data(me.id).load() // makes the demo data exist, so a test can add to it
  await seed?.(me.id)
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider><DataProvider>
        <Listener />
        <Ready />
        <Routes><Route path="/app/settings/ora/:section?" element={<OraSettingsPage />} /></Routes>
      </DataProvider></AuthProvider>
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { name: 'Taskflo AI (ORA) settings' }, { timeout: 4000 })
  await screen.findByTestId('ready', {}, { timeout: 4000 })
  return me
}
const stored = async (id: string) => (await backend.data(id).load()).settings

beforeEach(() => {
  FakeRec.all = []
  ;(window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition = FakeRec
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
})

describe('the sections', () => {
  it('opens Voice & listening at the bare address, with five sections, and no Overview, AI engine, Command execution, Pause & stop, Advanced or Activity & logs', async () => {
    await open('/app/settings/ora')
    expect(screen.getByRole('region', { name: 'Voice & listening' })).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Taskflo AI (ORA) settings sections' })
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual([
      'Voice & listening', 'Personalize Voice', 'Voice & responses', 'History', 'Privacy & security',
    ])
    expect(within(nav).queryByRole('link', { name: 'Overview' })).not.toBeInTheDocument()
    for (const gone of ['AI engine', 'Command execution', 'Permissions & approvals', 'Pause & stop', 'Advanced', 'Activity & logs']) expect(within(nav).queryByRole('link', { name: gone })).not.toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: 'Voice & listening' })).toHaveAttribute('aria-current', 'page')
  })

  it('sends an address that is not a section to the first section, including the one that used to hold Permissions and Pause', async () => {
    await open('/app/settings/ora/nothing-here')
    expect(screen.getByRole('region', { name: 'Voice & listening' })).toBeInTheDocument()
    cleanup()
    await open('/app/settings/ora/permissions')
    expect(screen.getByRole('region', { name: 'Voice & listening' })).toBeInTheDocument()
    expect(screen.queryByRole('switch', { name: /Pause/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Stop everything' })).not.toBeInTheDocument()
  })

  it('sends the addresses of the sections that were taken out to the first section too', async () => {
    for (const old of ['engine', 'commands', 'advanced', 'activity']) {
      cleanup()
      await open(`/app/settings/ora/${old}`)
      expect(screen.getByRole('region', { name: 'Voice & listening' })).toBeInTheDocument()
    }
    expect(screen.queryByText('Stop waiting for an answer after')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Test connection' })).not.toBeInTheDocument()
  })

  it('has none of the things that were taken out of Voice & listening', async () => {
    await open('/app/settings/ora/voice')
    for (const gone of [/Push to talk/, /Listening in the background/, /Choosing a microphone/, /Voice authentication/, /Outline stays out/, /microphone mark/i,
      /How ORA is called/, /Check that the browser lets Taskflo use it/, /The name is fixed/, /Listening is not recording/, /Continuous listening/]) {
      expect(screen.queryByText(gone)).not.toBeInTheDocument()
    }
    expect(screen.queryByRole('heading', { name: 'Listening' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Listening' })).toBeInTheDocument() // still named for screen readers
    expect(screen.getByRole('heading', { name: 'Microphone' })).toBeInTheDocument()
    expect(screen.queryByText('Not available')).not.toBeInTheDocument()
  })

  it('does not label rows with where they are kept (This device, Your account) in any section', async () => {
    const user = userEvent.setup()
    await open('/app/settings/ora/voice')
    const nav = screen.getByRole('navigation', { name: 'Taskflo AI (ORA) settings sections' })
    for (const link of within(nav).getAllByRole('link')) {
      await user.click(link)
      expect(screen.queryByText('This device')).not.toBeInTheDocument()
      expect(screen.queryByText('Your account')).not.toBeInTheDocument()
    }
  })
})

describe('Respond when I say ORA', () => {
  it('is off until it is turned on, and the choice is kept for this device only', async () => {
    const user = userEvent.setup()
    const me = await open('/app/settings/ora/voice')
    const wake = screen.getByRole('switch', { name: 'Respond when I say ORA' })
    expect(wake).toHaveAttribute('aria-checked', 'false')
    expect(localStorage.getItem(`taskflow.wake.${me.id}`)).toBeNull()
    await user.click(wake)
    expect(wake).toHaveAttribute('aria-checked', 'true')
    expect(localStorage.getItem(`taskflow.wake.${me.id}`)).toBe('on')
    await user.click(wake)
    expect(localStorage.getItem(`taskflow.wake.${me.id}`)).toBeNull()
  })

  it('says so, and cannot be turned on, where the browser has no speech recognition', async () => {
    delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
    await open('/app/settings/ora/voice')
    expect(screen.getByRole('switch', { name: 'Respond when I say ORA' })).toBeDisabled()
    expect(screen.getByText(/cannot listen for speech/)).toBeInTheDocument()
  })

  it('explains itself in a few short sentences, and says no audio is recorded', async () => {
    await open('/app/settings/ora/voice')
    expect(screen.getByText(/Off until you turn it on\./)).toBeInTheDocument()
    const hint = screen.getByText(/Off until you turn it on\./).closest('p')!
    expect(hint).toHaveTextContent("Off until you turn it on. Listens only while Taskflo is open, using your browser's speech recognition. Say its name and what you want, and it answers out loud. No audio is recorded.")
  })

  it('only ever says "Listening. Say ORA.", and never writes out what was said', async () => {
    const user = userEvent.setup()
    await open('/app/settings/ora/voice')
    await user.click(screen.getByRole('switch', { name: 'Respond when I say ORA' }))
    act(() => rec().onaudiostart?.())
    expect(screen.getByText('Listening. Say ORA.')).toBeInTheDocument()
    act(() => rec().say('please call mum about the dentist appointment'))
    act(() => rec().say('hello hello hello hello'))
    expect(screen.queryByText(/dentist/)).not.toBeInTheDocument()
    expect(screen.queryByText(/hello/)).not.toBeInTheDocument()
    expect(screen.queryByText(/just heard/)).not.toBeInTheDocument()
    expect(screen.getByText('Listening. Say ORA.')).toBeInTheDocument()
  })

  it('is held back, and says why, when the microphone is switched off for this device', async () => {
    const user = userEvent.setup()
    const me = await open('/app/settings/ora/voice')
    await user.click(screen.getByRole('switch', { name: 'Respond when I say ORA' }))
    await user.click(screen.getByRole('switch', { name: 'Microphone on this device' }))
    expect(screen.getByRole('switch', { name: 'Respond when I say ORA' })).toBeDisabled()
    expect(screen.getByText(/Not listening: the microphone is switched off for this device/)).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(`taskflow.ora.device.${me.id}`)!).micAllowed).toBe(false) // kept on this computer
    expect((await stored(me.id)).ora).toBeUndefined() // and not on the account
  })
})

describe('History', () => {
  const said = [
    { id: 'm1', role: 'user' as const, content: 'what is on today' },
    { id: 'm2', role: 'assistant' as const, content: 'You have a dentist visit at 3pm.', proposals: [action({ summary: 'Add a task' })] },
    { id: 'm3', role: 'user' as const, content: 'remind me at 2' },
  ]
  const earlier = [{ id: 'e1', role: 'user' as const, content: 'plan my week please' }, { id: 'e2', role: 'assistant' as const, content: 'Here is a plan.' }]
  const oldest = [{ id: 'o1', role: 'user' as const, content: 'so when I say do this do that do this to that we should make sure you do those things' }]

  it('lists the conversations by title, newest first, and nothing else: no bubbles, controls, headings or explanations', async () => {
    await open('/app/settings/ora/conversation', (id) => {
      archiveChat(id, 'tab', oldest, 1000)
      archiveChat(id, 'tab', earlier, 2000)
      saveChat(id, 'tab', said)
    })
    const list = screen.getByRole('list', { name: 'Your conversations with Taskflo AI (ORA)' })
    const rows = within(list).getAllByRole('button', { expanded: false }) // the titles; each also has a delete button
    expect(rows.map((r) => r.textContent)).toEqual(['What is on today', 'Plan my week please', 'So when I say do this do that do this…'])
    expect(screen.queryByText('You have a dentist visit at 3pm.')).not.toBeInTheDocument() // nothing is opened until asked
    const page = list.closest('section')!
    expect(page).toHaveAttribute('aria-label', 'History')
    expect(within(page).queryAllByRole('heading')).toHaveLength(0)
    for (const kind of ['switch', 'combobox', 'slider', 'radio']) expect(within(page).queryAllByRole(kind)).toHaveLength(0)
    for (const gone of [/While you talk/, /Let me interrupt/, /Ask when I am unclear/, /What it remembers of this chat/, /Chat history/, /Keep the conversation/,
      /Clear chat/, /Voice commands such as/, /Memory between chats/, /Resuming an interrupted task/, /Not available/]) {
      expect(screen.queryByText(gone)).not.toBeInTheDocument()
    }
  })

  it('lets the person clear the whole history, after a question, and tells an open chat to empty itself', async () => {
    const user = userEvent.setup()
    const me = await open('/app/settings/ora/conversation', (id) => { archiveChat(id, 'tab', oldest, 1000); archiveChat(id, 'tab', earlier, 2000); saveChat(id, 'tab', said) })
    expect(screen.getByRole('heading', { name: 'Clear history' })).toBeInTheDocument()
    expect(screen.getByText('3 conversations kept')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear history' }))
    expect(screen.getByText('Clear all history?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(loadHistory(me.id, 'tab')).toHaveLength(2) // "Cancel" deletes nothing
    expect(screen.getByRole('button', { name: 'What is on today' })).toBeInTheDocument()

    const cleared = vi.fn()
    window.addEventListener(CHAT_CLEARED, cleared)
    await user.click(screen.getByRole('button', { name: 'Clear history' }))
    await user.click(screen.getByRole('button', { name: 'Yes, clear it' }))
    window.removeEventListener(CHAT_CLEARED, cleared)
    expect(cleared).toHaveBeenCalledTimes(1)
    expect(loadHistory(me.id, 'tab')).toEqual([])
    expect(loadChat(me.id, 'tab', 0)).toEqual([])
    expect(await screen.findByText('No conversation kept yet.')).toBeInTheDocument()
    expect(screen.getByText('History cleared')).toBeInTheDocument()
    expect(screen.getByText('0 conversations kept')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clear history' })).toBeDisabled() // nothing left to clear
    const clear = screen.getByRole('button', { name: 'Clear history' }) // red words with no box round them
    expect(clear.className).toMatch(/\btext-danger\b/)
    expect(clear.className).not.toMatch(/\bborder\b|\bbg-/)
  })

  it('does not touch tasks, the schedule or the activity log when the history is cleared', async () => {
    const user = userEvent.setup()
    const me = await open('/app/settings/ora/conversation', (id) => { saveChat(id, 'tab', said) })
    const before = await backend.data(me.id).load()
    await user.click(screen.getByRole('button', { name: 'Clear history' }))
    await user.click(screen.getByRole('button', { name: 'Yes, clear it' }))
    const after = await backend.data(me.id).load()
    expect(after.tasks).toEqual(before.tasks)
    expect(after.lists).toEqual(before.lists)
    expect(after.schedule).toEqual(before.schedule)
    expect(after.actions).toEqual(before.actions)
  })

  it('has nothing to clear, and says so, when no conversation is kept', async () => {
    await open('/app/settings/ora/conversation')
    expect(screen.getByText('0 conversations kept')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clear history' })).toBeDisabled()
    expect(screen.queryByText('History cleared')).not.toBeInTheDocument()
  })

  it('opens one conversation to show what was said, and closes it again', async () => {
    const user = userEvent.setup()
    await open('/app/settings/ora/conversation', (id) => { archiveChat(id, 'tab', earlier, 2000); saveChat(id, 'tab', said) })
    await user.click(screen.getByRole('button', { name: 'What is on today' }))
    const shown = screen.getByRole('list', { name: 'What is on today: what was said' })
    expect(within(shown).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['You: what is on today', 'ORA: You have a dentist visit at 3pm.', 'You: remind me at 2'])
    expect(screen.queryByText('Here is a plan.')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Plan my week please' })) // opening another closes the first
    expect(screen.getByText('Here is a plan.')).toBeInTheDocument()
    expect(screen.queryByText('You have a dentist visit at 3pm.')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Plan my week please' }))
    expect(screen.queryByText('Here is a plan.')).not.toBeInTheDocument()
  })

  it('deletes one conversation after a question, and leaves the others alone', async () => {
    const user = userEvent.setup()
    const me = await open('/app/settings/ora/conversation', (id) => { archiveChat(id, 'tab', oldest, 1000); archiveChat(id, 'tab', earlier, 2000); saveChat(id, 'tab', said) })
    await user.click(screen.getByRole('button', { name: 'Plan my week please' })) // open it, so closing it with the delete can be seen
    expect(screen.getByText('Here is a plan.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete conversation: Plan my week please' }))
    expect(screen.getByText('Delete this conversation?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Plan my week please' })).toBeInTheDocument() // "Cancel" deletes nothing
    await user.click(screen.getByRole('button', { name: 'Delete conversation: Plan my week please' }))
    await user.click(screen.getByRole('button', { name: 'Delete conversation' }))
    expect(screen.queryByRole('button', { name: 'Plan my week please' })).not.toBeInTheDocument()
    expect(screen.queryByText('Here is a plan.')).not.toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'Your conversations with Taskflo AI (ORA)' })
    expect(within(list).getAllByRole('button', { expanded: false }).map((r) => r.textContent)).toEqual(['What is on today', 'So when I say do this do that do this…'])
    expect(loadHistory(me.id, 'tab').map((p) => p.id)).toEqual(['o1'])
    expect(loadChat(me.id, 'tab', 0)).toHaveLength(3)
  })

  it('deleting the conversation in progress tells an open chat to empty itself', async () => {
    const user = userEvent.setup()
    const me = await open('/app/settings/ora/conversation', (id) => { archiveChat(id, 'tab', earlier, 2000); saveChat(id, 'tab', said) })
    const cleared = vi.fn()
    window.addEventListener(CHAT_CLEARED, cleared)
    await user.click(screen.getByRole('button', { name: 'Delete conversation: What is on today' }))
    await user.click(screen.getByRole('button', { name: 'Delete conversation' }))
    window.removeEventListener(CHAT_CLEARED, cleared)
    expect(cleared).toHaveBeenCalledTimes(1)
    expect(loadChat(me.id, 'tab', 0)).toEqual([])
    expect(screen.queryByRole('button', { name: 'What is on today' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Plan my week please' })).toBeInTheDocument()
  })

  it('says so when there is nothing kept, and follows the chat as it is written, ended and deleted', async () => {
    const me = await open('/app/settings/ora/conversation')
    expect(screen.getByText('No conversation kept yet.')).toBeInTheDocument()
    act(() => saveChat(me.id, 'tab', said.slice(0, 1)))
    expect(await screen.findByRole('button', { name: 'What is on today' })).toBeInTheDocument()
    act(() => { archiveChat(me.id, 'tab', said.slice(0, 1)); saveChat(me.id, 'tab', []) }) // New chat: the one in progress moves down, nothing is lost
    expect(await screen.findByRole('button', { name: 'What is on today' })).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Your conversations with Taskflo AI (ORA)' })).getAllByRole('button', { expanded: false })).toHaveLength(1) // moved, not listed twice
    act(() => { clearChat(me.id) })
    expect(await screen.findByText('No conversation kept yet.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'What is on today' })).not.toBeInTheDocument()
  })

  it('reads the place the person chose to keep them in, and nowhere else', async () => {
    await open('/app/settings/ora/conversation', (id) => { archiveChat(id, 'device', earlier); saveChat(id, 'device', said.slice(0, 1)) })
    expect(screen.getByText('No conversation kept yet.')).toBeInTheDocument() // kept on the device, but the choice is "until this tab is closed"
  })
})

describe('what it knows about me', () => {
  const notes = ['Likes to plan the evening before', 'Sister is called Sandra']
  const card = () => screen.getByRole('region', { name: 'What Taskflo AI (ORA) knows about you' })
  const withNotes = (over: Record<string, unknown> = {}) => (id: string) => backend.data(id).saveSettings({ ora: { memory: notes, ...over } as never }).then(() => {})
  /** Whether a model answers on this computer: only asked of the dev server. */
  const model = (configured: boolean) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ configured }), { headers: { 'content-type': 'application/json' } })))
  afterEach(() => { vi.unstubAllGlobals() })

  it('is on the History page, named in full, with one real switch that is on until the person turns it off, and says so when nothing is kept', async () => {
    model(true)
    await open('/app/settings/ora/conversation')
    expect(within(card()).getByRole('switch', { name: 'Learn about me' })).toBeChecked()
    expect(within(card()).getByText('Nothing yet.')).toBeInTheDocument()
    expect(within(card()).queryByRole('list')).not.toBeInTheDocument()
    expect(within(card()).getByRole('button', { name: 'Forget everything' })).toBeDisabled()
    expect(card().textContent!.replaceAll('Taskflo AI (ORA)', '')).not.toMatch(/\bORA\b/) // only ever by its full name
    const nav = screen.getByRole('navigation', { name: 'Taskflo AI (ORA) settings sections' })
    expect(within(nav).getAllByRole('link')).toHaveLength(5) // no new section for it
  })

  it('lists what is kept, each with a button that forgets just that one', async () => {
    model(true)
    const user = userEvent.setup()
    const me = await open('/app/settings/ora/conversation', withNotes())
    const list = within(card()).getByRole('list', { name: 'What it knows about you' })
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(notes)
    await user.click(within(list).getByRole('button', { name: 'Forget: Sister is called Sandra' }))
    expect(await screen.findByText('Saved')).toBeInTheDocument()
    expect(within(card()).queryByText('Sister is called Sandra')).not.toBeInTheDocument()
    expect(within(card()).getByText('Likes to plan the evening before')).toBeInTheDocument()
    expect((await stored(me.id)).ora?.memory).toEqual(['Likes to plan the evening before'])
  })

  it('keeps what is left when two notes are forgotten one straight after the other, before the first save has landed', async () => {
    model(true)
    const user = userEvent.setup()
    let slow = false
    const real = backend.data.bind(backend)
    vi.spyOn(backend, 'data').mockImplementation((id: string) => ({
      ...real(id),
      saveSettings: async (patch) => { if (slow) await new Promise((r) => setTimeout(r, 150)); return real(id).saveSettings(patch) },
    }))
    const three = ['Likes tea', 'Sister is called Sandra', 'Works late on Thursdays']
    const me = await open('/app/settings/ora/conversation', async (id) => { await backend.data(id).saveSettings({ ora: { memory: three } as never }) })
    slow = true
    await user.click(within(card()).getByRole('button', { name: 'Forget: Likes tea' }))
    await user.click(within(card()).getByRole('button', { name: 'Forget: Sister is called Sandra' }))
    await vi.waitFor(async () => expect((await stored(me.id)).ora?.memory).toEqual(['Works late on Thursdays']))
    expect(within(card()).getAllByRole('listitem')).toHaveLength(1)
  })

  it('hands the keyboard focus to the next note when one is forgotten, and to the switch when none is left', async () => {
    model(true)
    const user = userEvent.setup()
    await open('/app/settings/ora/conversation', withNotes())
    await user.click(within(card()).getByRole('button', { name: 'Forget: Likes to plan the evening before' }))
    expect(within(card()).getByRole('button', { name: 'Forget: Sister is called Sandra' })).toHaveFocus()
    await user.click(within(card()).getByRole('button', { name: 'Forget: Sister is called Sandra' }))
    expect(within(card()).getByRole('switch', { name: 'Learn about me' })).toHaveFocus()
  })

  it('forgets everything only after asking, and not at all if the person says no', async () => {
    model(true)
    const user = userEvent.setup()
    const me = await open('/app/settings/ora/conversation', withNotes())
    await user.click(within(card()).getByRole('button', { name: 'Forget everything' }))
    const dialog = await screen.findByRole('dialog', { name: 'Forget everything?' })
    expect(dialog).toHaveTextContent('Your conversations, tasks and schedule are not touched.')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Forget everything?' })).not.toBeInTheDocument()
    expect((await stored(me.id)).ora?.memory).toEqual(notes)
    await user.click(within(card()).getByRole('button', { name: 'Forget everything' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Forget everything?' })).getByRole('button', { name: 'Yes, forget it all' }))
    expect(await within(card()).findByText('Nothing yet.')).toBeInTheDocument()
    expect((await stored(me.id)).ora?.memory).toEqual([])
  })

  it('switches learning off for real: saved, and the notes that are kept are said to be unused', async () => {
    model(true)
    const user = userEvent.setup()
    const me = await open('/app/settings/ora/conversation', withNotes())
    await user.click(within(card()).getByRole('switch', { name: 'Learn about me' }))
    expect(await screen.findByText('Saved')).toBeInTheDocument()
    expect(within(card()).getByRole('switch', { name: 'Learn about me' })).not.toBeChecked()
    expect(within(card()).getByText('Switched off. These notes are kept, but not used or sent.')).toBeInTheDocument()
    const ora = (await stored(me.id)).ora!
    expect(ora.learn).toBe(false)
    expect(ora.memory).toEqual(notes) // switching off does not delete: that is the person's choice, with its own button
  })

  it('says plainly that nothing is learned when no AI model is connected', async () => {
    model(false)
    await open('/app/settings/ora/conversation')
    expect(await within(card()).findByText('Nothing is learned here: no AI model is connected.')).toBeInTheDocument()
  })

  it('is part of what is downloaded, and clearing the conversations leaves it alone', async () => {
    model(true)
    const user = userEvent.setup()
    const me = await open('/app/settings/ora/conversation', async (id) => { await withNotes()(id); saveChat(id, 'tab', [{ id: 'm1', role: 'user', content: 'hello there' }]) })
    await user.click(screen.getByRole('button', { name: 'Clear history' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Clear all history?' })).getByRole('button', { name: 'Yes, clear it' }))
    expect(await screen.findByText('History cleared')).toBeInTheDocument()
    expect((await stored(me.id)).ora?.memory).toEqual(notes)
    expect(within(card()).getAllByRole('listitem')).toHaveLength(2)
  })

  it('is in the download from Privacy & security', async () => {
    model(true)
    const user = userEvent.setup()
    await open('/app/settings/ora/privacy', withNotes())
    let blob: Blob | undefined
    URL.createObjectURL = vi.fn((b: Blob) => { blob = b; return 'blob:test' }) as never
    URL.revokeObjectURL = vi.fn() as never
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await user.click(screen.getByRole('button', { name: 'Download' }))
    const text = await new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsText(blob!) })
    expect(JSON.parse(text).accountSettings.memory).toEqual(notes)
  })
})

describe('saving', () => {
  it('shows Saved only once storage has confirmed the change, and keeps it', async () => {
    const user = userEvent.setup()
    const me = await open('/app/settings/ora/responses')
    const style = screen.getByRole('combobox', { name: 'Speaking style' })
    expect(style).toHaveValue('natural')
    await user.selectOptions(style, 'concise')
    expect(await screen.findByText('Saved')).toBeInTheDocument()
    expect(style).toHaveValue('concise')
    expect((await stored(me.id)).ora?.style).toBe('concise')
  })

  it('shows why a save failed, and leaves the control as it was', async () => {
    const user = userEvent.setup()
    // The page takes its data service once, when it loads, so the failure is built in first and switched on afterwards.
    let failing = false
    const real = backend.data.bind(backend)
    vi.spyOn(backend, 'data').mockImplementation((id: string) => ({
      ...real(id),
      saveSettings: async (patch) => { if (failing) throw new ServiceError('The disk is full'); return real(id).saveSettings(patch) },
    }))
    await open('/app/settings/ora/responses')
    failing = true
    const style = screen.getByRole('combobox', { name: 'Speaking style' })
    await user.selectOptions(style, 'concise')
    expect(await screen.findByText('The disk is full. The change was not saved.')).toBeInTheDocument()
    expect(screen.getByText('Not saved')).toBeInTheDocument()
    expect(style).toHaveValue('natural')
    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText(/The change was not saved/)).not.toBeInTheDocument()
  })
})

describe('what ORA may do', () => {
  it('is not a setting anywhere: no level to choose, no rules for applying by itself, no pause and no emergency stop', async () => {
    for (const id of ['voice', 'recognition', 'responses', 'conversation', 'privacy']) {
      await open(`/app/settings/ora/${id}`)
      expect(screen.queryByRole('radio')).not.toBeInTheDocument()
      for (const gone of [/Level [123]/, /Suggest only/, /Conditional autonomy/, /apply by itself/i, /Pause ORA/, /Emergency stop/, /Stop everything/]) {
        expect(screen.queryByText(gone)).not.toBeInTheDocument()
      }
      cleanup()
    }
  })
})

describe('my words', () => {
  it('adds a word once, refuses it again, and removes it', async () => {
    const user = userEvent.setup()
    const me = await open('/app/settings/ora/recognition')
    const card = screen.getByRole('region', { name: 'My words' })
    await user.type(within(card).getByLabelText('Add a word or name'), 'Okonkwo')
    await user.click(within(card).getByRole('button', { name: 'Add' }))
    expect(await within(card).findByRole('button', { name: 'Remove Okonkwo' })).toBeInTheDocument()
    expect((await stored(me.id)).ora?.vocabulary).toEqual(['Okonkwo'])

    await user.type(within(card).getByLabelText('Add a word or name'), 'okonkwo')
    await user.click(within(card).getByRole('button', { name: 'Add' }))
    expect(within(card).getAllByRole('listitem')).toHaveLength(1)
    expect((await stored(me.id)).ora?.vocabulary).toEqual(['Okonkwo'])

    await user.click(within(card).getByRole('button', { name: 'Remove Okonkwo' }))
    expect(await within(card).findByText('No words yet.')).toBeInTheDocument()
    expect((await stored(me.id)).ora?.vocabulary).toEqual([])
  })
})

describe('voice knobs', () => {
  const synth = { getVoices: () => [], speaking: false, cancel() {}, speak() {}, addEventListener() {}, removeEventListener() {} }
  beforeEach(() => { Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true }) })
  afterEach(() => { delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis })

  it('sets speed, pitch and volume with knobs, kept on this device and not on the account', async () => {
    const user = userEvent.setup()
    const me = await open('/app/settings/ora/responses')
    expect(screen.getAllByRole('slider').map((s) => s.getAttribute('aria-label'))).toEqual(['Speaking speed', 'Voice pitch', 'Voice volume'])
    expect(document.querySelector('input[type="range"]')).toBeNull()

    const speed = screen.getByRole('slider', { name: 'Speaking speed' })
    expect(speed).toHaveAttribute('aria-valuetext', '1.0×')
    speed.focus()
    await user.keyboard('{ArrowRight}{ArrowRight}')
    expect(speed).toHaveAttribute('aria-valuetext', '1.2×')
    expect(JSON.parse(localStorage.getItem(`taskflow.ora.device.${me.id}`)!).rate).toBeCloseTo(1.2)

    const volume = screen.getByRole('slider', { name: 'Voice volume' })
    volume.focus()
    await user.keyboard('{ArrowLeft}')
    expect(volume).toHaveAttribute('aria-valuetext', '95%')
    expect(JSON.parse(localStorage.getItem(`taskflow.ora.device.${me.id}`)!).volume).toBeCloseTo(0.95)
    expect((await stored(me.id)).ora).toBeUndefined()
  })

  it('has knobs that cannot be turned, and says why, where the browser cannot speak', async () => {
    delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis
    await open('/app/settings/ora/responses')
    for (const s of screen.getAllByRole('slider')) expect(s).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByText(/cannot speak text aloud/)).toBeInTheDocument()
  })
})

describe('female or male voice', () => {
  const voice = (name: string, lang = 'en-US') => ({ name, lang, localService: true, voiceURI: name, default: false })
  let voices = [voice('Microsoft David - English (United States)'), voice('Microsoft Zira - English (United States)')]
  const synth = { getVoices: () => voices, speaking: false, cancel() {}, speak() {}, addEventListener() {}, removeEventListener() {} }
  const device = (id: string) => JSON.parse(localStorage.getItem(`taskflow.ora.device.${id}`) ?? '{}')
  beforeEach(() => {
    voices = [voice('Microsoft David - English (United States)'), voice('Microsoft Zira - English (United States)')]
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true })
  })
  afterEach(() => { delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis })

  it('is female until it is changed, and the choice is kept on this device', async () => {
    const user = userEvent.setup()
    const me = await open('/app/settings/ora/responses')
    const pick = screen.getByRole('combobox', { name: 'Female or male voice' })
    expect(pick).toHaveValue('female')
    expect(within(pick).getAllByRole('option').map((o) => o.textContent)).toEqual(['Female', 'Male'])
    await user.selectOptions(pick, 'male')
    expect(device(me.id).voiceGender).toBe('male')
    await user.selectOptions(pick, 'female')
    expect(device(me.id).voiceGender).toBe('female')
    expect((await stored(me.id)).ora).toBeUndefined() // not on the account
  })

  it('lets go of a voice chosen by name when a kind is chosen, and takes the kind of a voice that is chosen by name', async () => {
    const user = userEvent.setup()
    const me = await open('/app/settings/ora/responses')
    const byName = screen.getByRole('combobox', { name: /'s voice$/ })
    await user.selectOptions(byName, 'Microsoft David - English (United States)')
    expect(device(me.id)).toMatchObject({ voiceURI: 'Microsoft David - English (United States)', voiceGender: 'male' })
    expect(screen.getByRole('combobox', { name: 'Female or male voice' })).toHaveValue('male')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Female or male voice' }), 'female')
    expect(device(me.id)).toMatchObject({ voiceURI: '', voiceGender: 'female' })
  })

  it('does not keep speaking a man\'s voice that was saved before there was a setting, and does not show it as chosen', async () => {
    voices = [voice('Microsoft George - English (United States)'), voice('Microsoft Hazel - English (United States)')]
    await open('/app/settings/ora/responses', (id) => localStorage.setItem(`taskflow.ora.device.${id}`, JSON.stringify({ voiceURI: 'Microsoft George - English (United States)', volume: 0.9 })))
    expect(screen.getByRole('combobox', { name: 'Female or male voice' })).toHaveValue('female')
    expect(screen.getByRole('combobox', { name: /'s voice$/ })).toHaveValue('') // "Best match for the language", which is what is spoken
  })

  it('says so, and cannot be chosen, when this browser has no voice of a kind for the reply language', async () => {
    voices = [voice('Microsoft Zira - English (United States)')]
    await open('/app/settings/ora/responses')
    const male = within(screen.getByRole('combobox', { name: 'Female or male voice' })).getByRole('option', { name: 'Male (none available)' })
    expect(male).toBeDisabled()
    expect(within(screen.getByRole('combobox', { name: 'Female or male voice' })).getByRole('option', { name: 'Female' })).toBeEnabled()
  })
})

describe('Privacy & security', () => {
  const FULL = 'Taskflo AI (ORA)'
  const page = () => screen.getByRole('region', { name: 'Privacy & security' }) // the page itself: the settings page labels each section

  it('is the privacy statement: an introduction, five numbered parts in order, and the commitment that closes it', async () => {
    await open('/app/settings/ora/privacy')
    expect(within(page()).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Privacy & security', '1. Data Privacy', `2. ${FULL} Voice Privacy`, `3. ${FULL} Permissions`, '4. Data Protection', '5. User Control', 'Our privacy commitment',
    ])
    expect(page()).toHaveTextContent(`Taskflo is committed to protecting user information, maintaining data privacy and ensuring secure interactions across the platform. ${FULL}, your AI assistant, operates only within the permissions you give it`)
    const closing = screen.getByRole('region', { name: 'Our privacy commitment' })
    expect(closing).toHaveTextContent(`At Taskflo, we believe intelligent assistance should never compromise personal privacy. ${FULL} is designed to work for you, not independently of your control.`)
    expect(closing).toHaveTextContent('Your data. Your permissions. Your control.')
    expect(within(screen.getByRole('region', { name: '1. Data Privacy' })).getAllByRole('listitem')).toHaveLength(4)
    expect(within(screen.getByRole('region', { name: '3. ' + FULL + ' Permissions' })).getAllByRole('listitem')).toHaveLength(5)
  })

  it('uses the new names, and never the old one or the assistant\'s short name on its own', async () => {
    await open('/app/settings/ora/privacy')
    const text = page().textContent!.replaceAll(FULL, '')
    expect(page().textContent).not.toMatch(/TaskFlo/) // "Taskflo" is right; "TaskFlo" and "TaskFlow" are not
    expect(text).not.toMatch(/\bORA\b/)
    expect(text).toContain('Taskflo')
  })

  it('does not promise what the app does not have', async () => {
    await open('/app/settings/ora/privacy')
    const text = page().textContent!
    for (const claim of [/two-factor|2FA/i, /suspicious/i, /active sessions?|device management|connected devices/i, /digital twin/i, /review and revoke|manage .* permissions/i,
      /disconnect connected/i, /manage or delete their voice history/i, /encryption of sensitive/i, /not available/i]) {
      expect(text).not.toMatch(claim)
    }
    // what it says instead is what is true
    expect(text).toContain('No voice history is kept, because audio is never recorded.')
    expect(text).toContain('There are no standing permissions to revoke.')
  })

  it('has a Back link above the heading that returns to Settings', async () => {
    await open('/app/settings/ora/privacy')
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/app/settings')
  })

  it('has one control left, Download, and none of the ones that were taken off it', async () => {
    await open('/app/settings/ora/privacy')
    expect(within(page()).getAllByRole('button').map((b) => b.textContent)).toEqual(['Download'])
    for (const kind of ['switch', 'combobox']) expect(within(page()).queryAllByRole(kind)).toHaveLength(0)
    for (const gone of [/Microphone on this device/, /Browser permission/, /Account Security/, /Keep the conversation/, /idle for/, /Delete activity/, /Delete (all )?conversations/, /delete your account/i]) {
      expect(page()).not.toHaveTextContent(gone)
    }
    const control = within(screen.getByRole('region', { name: '5. User Control' }))
    expect(control.getByRole('link', { name: 'History' })).toHaveAttribute('href', '/app/settings/ora/conversation') // clearing conversations is there
    expect(control.getAllByRole('link', { name: 'Settings' }).every((a) => a.getAttribute('href') === '/app/settings')).toBe(true)
  })

  it('has the closing sentences of the owner\'s text word for word where they are true, and keeps the page free of secondary hints', async () => {
    await open('/app/settings/ora/privacy')
    for (const line of ['Personal information is kept private and protected.', 'User data is only accessed for authorised purposes.', 'as soon as you ask for it, deletions included',
      'Unauthorised actions are restricted.', 'Clear your conversation history, in History.']) {
      expect(page()).toHaveTextContent(line)
    }
    // what is no longer true is gone: nothing is saved only after approval any more, and it says undo is for 30 seconds
    expect(page()).not.toHaveTextContent(/nothing is saved until you approve|Approve or dismiss|proposed first/i)
    expect(page()).toHaveTextContent('within 30 seconds')
    expect(page()).toHaveTextContent('your first name (never your email address)')
    expect(page().querySelectorAll('.meta')).toHaveLength(0) // no secondary hints at all
  })
})
