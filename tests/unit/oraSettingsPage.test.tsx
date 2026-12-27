import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from '../../src/app/AuthProvider'
import { DataProvider, useStore } from '../../src/app/DataProvider'
import { useWakeOn, useWakeWord } from '../../src/features/ai-assistant/wake'
import { OraSettingsPage } from '../../src/features/ora/OraSettingsPage'
import { WAKE_NAMES } from '../../src/lib/wakeWord'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'
import { ServiceError } from '../../src/services/types'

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
  await screen.findByRole('heading', { name: 'Taskflo AI (ORA) settings', hidden: true }, { timeout: 4000 }) // there for screen readers only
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
  it('opens Voice & listening at the bare address, with three sections, and no Overview, AI engine, Command execution, Pause & stop, Advanced or Activity & logs', async () => {
    await open('/app/settings/ora')
    expect(screen.getByRole('region', { name: 'Voice & listening' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Taskflo AI (ORA) settings', hidden: true })).toHaveClass('sr-only') // no title on the page, only for screen readers
    const nav = screen.getByRole('navigation', { name: 'Taskflo AI (ORA) settings sections' })
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual([
      'Voice & listening', 'Personalize Voice', 'Voice & responses',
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

  it('sends the addresses of the sections that were taken out (History and Privacy & security among them) to the first section too', async () => {
    for (const old of ['engine', 'commands', 'advanced', 'activity', 'conversation', 'privacy']) {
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
    expect(hint).toHaveTextContent('Off until you turn it on. Listens only while Taskflo is open. No audio is recorded.')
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
