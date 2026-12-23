import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { AssistantProvider } from '../../src/features/ai-assistant/AssistantProvider'
import { readWakeOn, setWakeOn } from '../../src/features/ai-assistant/wake'
import { writeOraDevice } from '../../src/features/ora/oraSettings'
import { stopSpeaking } from '../../src/features/ora/voice'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'

/**
 * Calling ORA by name is off until the person turns it on, and the choice is kept per device and per web address, so a device that has
 * never seen it starts with it off. The dashboard asks once, with a small card, whether to turn it on. Nothing listens until they say so.
 */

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
}

const listeningNow = () => FakeRec.all.some((r) => !r.aborted)
const card = () => screen.queryByRole('region', { name: 'Calling by voice' })

function show() {
  render(
    <MemoryRouter initialEntries={['/app']}>
      <AuthProvider><DataProvider><AssistantProvider><p>the page</p></AssistantProvider></DataProvider></AuthProvider>
    </MemoryRouter>,
  )
  return screen.findByRole('button', { name: 'Open ORA chat' }, { timeout: 4000 })
}

/** A new account on a device that has never seen the switch. `before` runs once the account exists and before the page is shown. */
async function newDevice(before?: (userId: string) => void) {
  localStorage.clear()
  await backend.auth.register('offer@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('offer@example.com', peekDemoCode('offer@example.com')!, '')
  before?.(me.id)
  const fab = await show()
  return { me, fab }
}

beforeEach(() => {
  FakeRec.all = []
  ;(window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition = FakeRec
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
  vi.unstubAllGlobals()
  delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
  delete (window as unknown as { matchMedia?: unknown }).matchMedia
})

describe('the one-time question about calling ORA by voice', () => {
  it('is asked on a device that has never seen the switch, in plain words, and nothing listens yet', async () => {
    const { me } = await newDevice()
    const asking = await screen.findByRole('region', { name: 'Calling by voice' })
    expect(asking).toHaveTextContent('Talk to Taskflo AI (ORA) by voice?')
    expect(asking).toHaveTextContent('Turn on “Respond when I say ORA” on this device. Your browser will ask to use the microphone.')
    expect(screen.getByRole('button', { name: 'Turn on' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Not now' })).toBeInTheDocument()
    expect(readWakeOn(me.id)).toBe(false)
    expect(listeningNow()).toBe(false) // asking is not turning it on
  })

  it('Turn on switches calling by name on for this device, and it starts listening', async () => {
    const user = userEvent.setup()
    const { me } = await newDevice()
    await user.click(await screen.findByRole('button', { name: 'Turn on' }))
    expect(readWakeOn(me.id)).toBe(true)
    await waitFor(() => expect(card()).not.toBeInTheDocument())
    await waitFor(() => expect(listeningNow()).toBe(true), { timeout: 4000 })
  })

  it('Not now leaves it off, starts nothing, and is never asked again on this device', async () => {
    const user = userEvent.setup()
    const { me } = await newDevice()
    await user.click(await screen.findByRole('button', { name: 'Not now' }))
    expect(readWakeOn(me.id)).toBe(false)
    await waitFor(() => expect(card()).not.toBeInTheDocument())
    expect(listeningNow()).toBe(false)
    cleanup() // the page is opened again, as on another day
    await show()
    await waitFor(() => expect(screen.getByText('the page')).toBeInTheDocument())
    expect(card()).not.toBeInTheDocument()
  })

  it('is not asked of someone who has already chosen in Settings, whichever way', async () => {
    await newDevice((id) => setWakeOn(id, false))
    expect(card()).not.toBeInTheDocument()
    cleanup()
    await newDevice((id) => setWakeOn(id, true))
    expect(card()).not.toBeInTheDocument()
  })

  it('is not asked when the microphone is switched off for this device, or the browser cannot recognise speech', async () => {
    await newDevice((id) => writeOraDevice(id, { micAllowed: false }))
    expect(card()).not.toBeInTheDocument()
    cleanup()
    delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
    await newDevice()
    expect(card()).not.toBeInTheDocument()
  })

  it('waits while the chat is open, and is still there when it is closed (not having been answered is not having been asked)', async () => {
    const user = userEvent.setup()
    const { fab } = await newDevice()
    await screen.findByRole('region', { name: 'Calling by voice' })
    await user.click(fab)
    await waitFor(() => expect(card()).not.toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Close ORA chat' }))
    expect(await screen.findByRole('region', { name: 'Calling by voice' })).toBeInTheDocument()
  })
})
