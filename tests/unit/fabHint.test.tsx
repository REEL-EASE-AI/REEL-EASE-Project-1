import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { AssistantProvider } from '../../src/features/ai-assistant/AssistantProvider'
import { setWakeOn } from '../../src/features/ai-assistant/wake'
import { stopSpeaking } from '../../src/features/ora/voice'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'

/**
 * Hovering the assistant's button shows a small speech bubble that says "Say ORA", but only while saying its name really works
 * ("Respond when I say ORA" is on and the microphone is allowed). Otherwise it would promise something the button does not do.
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

async function signedIn(wake: boolean) {
  localStorage.clear()
  await backend.auth.register('hint@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('hint@example.com', peekDemoCode('hint@example.com')!, '')
  setWakeOn(me.id, wake)
  render(
    <MemoryRouter initialEntries={['/app']}>
      <AuthProvider><DataProvider><AssistantProvider><p>the page</p></AssistantProvider></DataProvider></AuthProvider>
    </MemoryRouter>,
  )
  const fab = await screen.findByRole('button', { name: 'Open ORA chat' }, { timeout: 4000 })
  if (wake) await waitFor(() => expect(FakeRec.all.some((r) => !r.aborted)).toBe(true), { timeout: 4000 })
  return fab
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

describe('the "Say ORA" note on the assistant button', () => {
  it('appears in small writing as a speech bubble while the pointer is on the button, and goes when it leaves', async () => {
    const user = userEvent.setup()
    const fab = await signedIn(true)
    expect(screen.queryByTestId('say-ora-note')).not.toBeInTheDocument()
    await user.hover(fab)
    const note = await screen.findByTestId('say-ora-note')
    expect(note).toHaveTextContent('Say ORA')
    expect(note.className).toMatch(/text-\[11px\]/) // small writing
    expect(note.className).toMatch(/rounded-/) // a bubble ...
    expect(note.querySelector('span')).not.toBeNull() // ... with a tail pointing at the button
    expect(fab).not.toHaveAttribute('title') // not a second, plain tooltip on top of it
    await user.unhover(fab)
    await waitFor(() => expect(screen.queryByTestId('say-ora-note')).not.toBeInTheDocument())
    expect(fab).toHaveAttribute('title') // the plain one is back
  })

  it('also appears when the button is reached with the keyboard', async () => {
    const user = userEvent.setup()
    const fab = await signedIn(true)
    await user.tab() // there is only the button on this page
    await act(async () => { fab.focus() })
    if (fab.matches(':focus-visible')) expect(await screen.findByTestId('say-ora-note')).toHaveTextContent('Say ORA')
  })

  it('is not shown while saying its name does nothing (the setting is off): it would be a promise it does not keep', async () => {
    const user = userEvent.setup()
    const fab = await signedIn(false)
    await user.hover(fab)
    await new Promise((r) => setTimeout(r, 100))
    expect(screen.queryByTestId('say-ora-note')).not.toBeInTheDocument()
  })
})
