import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { AppHeader, TopBar } from '../../src/components/layout/TopBar'
import { pageOf } from '../../src/components/layout/FeedbackButton'
import { backend, ServiceError } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'

vi.mock('../../src/features/ai-assistant/AssistantProvider', () => ({ useAssistantUi: () => ({ open: vi.fn(), close: vi.fn(), isOpen: false }) }))

/** A screen this wide counts as a desktop; anything else is a phone or tablet. */
function screenIs(desktop: boolean) {
  window.matchMedia = ((query: string) => ({
    media: query, matches: desktop && query.includes('min-width: 1024px'), addEventListener: () => {}, removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
}

async function show(path = '/app', { desktop = true }: { desktop?: boolean } = {}) {
  localStorage.clear()
  screenIs(desktop)
  const me = await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
  const lists = (await backend.data(me.id).load()).lists
  const target = path === 'LIST' ? `/app/tasks/${lists[0]!.id}` : path
  render(<MemoryRouter initialEntries={[target]}><AuthProvider><DataProvider><AppHeader /><TopBar /></DataProvider></AuthProvider></MemoryRouter>)
  return me
}
const kept = (id: string) => JSON.parse(localStorage.getItem(`taskflow.demo.feedback.${id}`) ?? '[]') as Array<{ message: string; page: string; created_at: string }>

afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('the Feedback button', () => {
  it('is in front of the search box in the top bar', async () => {
    await show('/app')
    const button = await screen.findByRole('button', { name: 'Feedback' })
    const search = screen.getByRole('textbox', { name: 'Search tasks and lists' })
    expect(button.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy() // the search comes after it
    expect(button).toHaveTextContent('Feedback')
  })

  it('is not in the phone header: there Help sits in front of the search, and the desktop bar keeps Feedback', async () => {
    await show('/app', { desktop: false })
    const search = await screen.findByRole('textbox', { name: 'Search tasks and lists' })
    expect(screen.queryByRole('button', { name: 'Feedback' })).not.toBeInTheDocument()
    const help = screen.getByRole('button', { name: 'Help' })
    expect(help.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    cleanup()
    await show('/app')
    expect(await screen.findAllByRole('button', { name: 'Feedback' })).toHaveLength(1) // one, not a hidden second set
  })

  it('opens a form, which cannot be sent empty or blank', async () => {
    const user = userEvent.setup()
    await show('/app')
    await user.click(await screen.findByRole('button', { name: 'Feedback' }))
    const dialog = screen.getByRole('dialog', { name: 'Send feedback' })
    const send = within(dialog).getByRole('button', { name: 'Send feedback' })
    expect(send).toBeDisabled()
    await user.type(within(dialog).getByRole('textbox'), '   ')
    expect(send).toBeDisabled()
    await user.type(within(dialog).getByRole('textbox'), 'Dark mode on the calendar, please')
    expect(send).toBeEnabled()
  })

  it('stores what was written with the page it was sent from, says thank you only afterwards, and in demo mode says nobody gets it', async () => {
    const user = userEvent.setup()
    const me = await show('LIST')
    await user.click(await screen.findByRole('button', { name: 'Feedback' }))
    const dialog = screen.getByRole('dialog', { name: 'Send feedback' })
    expect(within(dialog).getByText('Demo mode: this stays in this browser and nobody receives it.')).toBeInTheDocument()
    await user.type(within(dialog).getByRole('textbox'), '  Let me reorder my lists  ')
    expect(kept(me.id)).toEqual([]) // nothing is sent until Send is pressed
    await user.click(within(dialog).getByRole('button', { name: 'Send feedback' }))
    expect(await within(dialog).findByText(/Thank you\./)).toHaveTextContent('Thank you. It is saved in this browser. This is demo mode, so nobody receives it.')
    const [one] = kept(me.id)
    expect(kept(me.id)).toHaveLength(1)
    expect(one).toMatchObject({ message: 'Let me reorder my lists', page: '/app/tasks' }) // tidied, and with no list id in the page
    expect(Number.isNaN(Date.parse(one!.created_at))).toBe(false)
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('starts a fresh form each time, and Cancel sends nothing', async () => {
    const user = userEvent.setup()
    const me = await show('/app')
    await user.click(await screen.findByRole('button', { name: 'Feedback' }))
    await user.type(within(screen.getByRole('dialog')).getByRole('textbox'), 'never mind')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(kept(me.id)).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Feedback' }))
    expect(within(screen.getByRole('dialog')).getByRole('textbox')).toHaveValue('')
  })

  it('says why it could not be sent, keeps what was written, and does not say thank you', async () => {
    const user = userEvent.setup()
    // The store takes its data service once, when it loads, so the failure is built in first.
    const real = backend.data.bind(backend)
    vi.spyOn(backend, 'data').mockImplementation((id: string) => ({
      ...real(id), sendFeedback: async () => { throw new ServiceError('Your feedback could not be sent. Check your connection and try again') },
    }))
    await show('/app')
    await user.click(await screen.findByRole('button', { name: 'Feedback' }))
    const dialog = screen.getByRole('dialog', { name: 'Send feedback' })
    await user.type(within(dialog).getByRole('textbox'), 'Something to say')
    await user.click(within(dialog).getByRole('button', { name: 'Send feedback' }))
    expect(await within(dialog).findByText('Your feedback could not be sent. Check your connection and try again')).toBeInTheDocument()
    expect(within(dialog).queryByText(/Thank you/)).not.toBeInTheDocument()
    expect(within(dialog).getByRole('textbox')).toHaveValue('Something to say') // not lost
  })

  it('stops at 2000 characters, which is all the database accepts', async () => {
    const user = userEvent.setup()
    await show('/app')
    await user.click(await screen.findByRole('button', { name: 'Feedback' }))
    expect(within(screen.getByRole('dialog')).getByRole('textbox')).toHaveAttribute('maxlength', '2000')
  })
})

describe('the page that is sent', () => {
  it('is only the first two parts of the address, so no list or task id leaves the browser', () => {
    expect(pageOf('/app')).toBe('/app')
    expect(pageOf('/app/tasks')).toBe('/app/tasks')
    expect(pageOf('/app/tasks/4f1c9a52-0e5b-4c3e-9d1a-77aa00bb11cc')).toBe('/app/tasks')
    expect(pageOf('/app/settings/ora/voice')).toBe('/app/settings')
  })
})
