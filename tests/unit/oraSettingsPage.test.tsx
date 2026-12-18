import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from '../../src/app/AuthProvider'
import { DataProvider, useStore } from '../../src/app/DataProvider'
import { useWakeOn, useWakeWord } from '../../src/features/ai-assistant/wake'
import { CHAT_CLEARED, archiveChat, clearChat, hasKeptChat, loadChat, loadHistory, saveChat } from '../../src/features/ai-assistant/chatMemory'
import { OraSettingsPage } from '../../src/features/ora/OraSettingsPage'
import { WAKE_NAMES } from '../../src/lib/wakeWord'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD, demoActions } from '../../src/services/demoService'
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

async function open(path = '/app/settings/ora', seed?: (userId: string) => void) {
  localStorage.clear()
  sessionStorage.clear()
  const me = await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
  await backend.data(me.id).load() // makes the demo data exist, so a test can add to it
  seed?.(me.id)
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
      'Voice & listening', 'Voice recognition', 'Voice & responses', 'Conversation', 'Privacy & security',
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

describe('Conversation', () => {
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
    expect(page).toHaveAttribute('aria-label', 'Conversation')
    expect(within(page).queryAllByRole('heading')).toHaveLength(0)
    for (const kind of ['switch', 'combobox', 'slider', 'radio']) expect(within(page).queryAllByRole(kind)).toHaveLength(0)
    for (const gone of [/While you talk/, /Let me interrupt/, /Ask when I am unclear/, /What it remembers of this chat/, /Chat history/, /Keep the conversation/,
      /Clear chat/, /Voice commands such as/, /Memory between chats/, /Resuming an interrupted task/, /Not available/]) {
      expect(screen.queryByText(gone)).not.toBeInTheDocument()
    }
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

describe('saving', () => {
  it('shows Saved only once storage has confirmed the change, and keeps it', async () => {
    const user = userEvent.setup()
    const me = await open('/app/settings/ora/privacy')
    const idle = screen.getByRole('combobox', { name: 'End the conversation after being idle for' })
    expect(idle).toHaveValue('0')
    await user.selectOptions(idle, '30')
    expect(await screen.findByText('Saved')).toBeInTheDocument()
    expect(idle).toHaveValue('30')
    expect((await stored(me.id)).ora?.chatEndsMin).toBe(30)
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
    await open('/app/settings/ora/privacy')
    failing = true
    const idle = screen.getByRole('combobox', { name: 'End the conversation after being idle for' })
    await user.selectOptions(idle, '30')
    expect(await screen.findByText('The disk is full. The change was not saved.')).toBeInTheDocument()
    expect(screen.getByText('Not saved')).toBeInTheDocument()
    expect(idle).toHaveValue('0')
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

describe('the conversation and the activity log', () => {
  it('deletes every saved conversation only after a confirmation, and tells an open chat to empty itself', async () => {
    const user = userEvent.setup()
    const me = await open('/app/settings/ora/privacy')
    saveChat(me.id, 'tab', [{ id: 'm1', role: 'user', content: 'what is on today' }])
    archiveChat(me.id, 'tab', [{ id: 'm0', role: 'user', content: 'plan my week' }])
    const cleared = vi.fn()
    window.addEventListener(CHAT_CLEARED, cleared)
    await user.click(screen.getByRole('button', { name: 'Delete conversations' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(hasKeptChat(me.id)).toBe(true) // "Cancel" changes nothing
    expect(cleared).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Delete conversations' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete them' }))
    window.removeEventListener(CHAT_CLEARED, cleared)
    expect(hasKeptChat(me.id)).toBe(false) // the one in progress and the finished ones
    expect(cleared).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Deleted')).toBeInTheDocument()
  })

  it('deletes finished activity after a confirmation, and never the changes still waiting for approval', async () => {
    const user = userEvent.setup()
    const waiting = action({ summary: 'Add two tasks' })
    const done = action({ summary: 'Mark one done', status: 'applied' })
    const me = await open('/app/settings/ora/privacy', (id) => { demoActions(id).add(done); demoActions(id).add(waiting) })
    await user.click(screen.getByRole('button', { name: 'Delete activity' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete activity' }))
    await waitFor(() => expect(demoActions(me.id).get(done.id)).toBeUndefined())
    expect(demoActions(me.id).get(waiting.id)?.status).toBe('proposed')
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

describe('Privacy & security', () => {
  const FULL = 'Taskflo AI (ORA)'
  const page = () => screen.getByRole('region', { name: 'Privacy & security' }) // the page itself: the settings page labels each section

  it('is the privacy statement: an introduction, six numbered parts in order, and the commitment that closes it', async () => {
    await open('/app/settings/ora/privacy')
    expect(within(page()).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Privacy & security', '1. Data Privacy', `2. ${FULL} Voice Privacy`, `3. ${FULL} Permissions`, '4. Account Security', '5. Data Protection', '6. User Control', 'Our privacy commitment',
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

  it('keeps every control the statement relies on, each under the part that speaks of it', async () => {
    await open('/app/settings/ora/privacy')
    const voice = within(screen.getByRole('region', { name: `2. ${FULL} Voice Privacy` }))
    expect(voice.getByRole('switch', { name: 'Microphone on this device' })).toBeInTheDocument()
    expect(voice.getByText('Browser permission')).toBeInTheDocument()
    const protection = within(screen.getByRole('region', { name: '5. Data Protection' }))
    expect(protection.getAllByRole('combobox').map((c) => c.getAttribute('aria-label') ?? c.id)).toHaveLength(3)
    for (const name of ['Keep the conversation', 'End the conversation after being idle for', 'Delete activity automatically after']) {
      expect(protection.getByRole('combobox', { name })).toBeInTheDocument()
    }
    const control = within(screen.getByRole('region', { name: '6. User Control' }))
    for (const name of ['Delete conversations', 'Delete activity', 'Download']) expect(control.getByRole('button', { name })).toBeInTheDocument()
    expect(control.getAllByRole('link', { name: 'Settings' }).every((a) => a.getAttribute('href') === '/app/settings')).toBe(true)
  })

  it('has the closing sentences of the owner\'s text word for word where they are true, and keeps the page free of secondary hints', async () => {
    await open('/app/settings/ora/privacy')
    for (const line of ['Personal information is kept private and protected.', 'User data is only accessed for authorised purposes.', 'Sensitive actions require your confirmation',
      'Unauthorised actions are restricted.', 'Clear your conversation and activity history.']) {
      expect(page()).toHaveTextContent(line)
    }
    expect(page().querySelectorAll('.meta')).toHaveLength(2) // the one warning on "Keep the conversation", and the entry count on the activity log
  })
})
