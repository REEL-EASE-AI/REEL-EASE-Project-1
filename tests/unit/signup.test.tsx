import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { ProtectedRoute } from '../../src/app/ProtectedRoute'
import { LoginPage } from '../../src/features/auth/LoginPage'
import { RegisterPage } from '../../src/features/auth/RegisterPage'
import { TermsPage } from '../../src/features/legal/TermsPage'
import { TERMS_UPDATED, TERMS_VERSION } from '../../src/lib/terms'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD, peekDemoCode } from '../../src/services/demoService'

const EMAIL = 'sam@example.com'
const PASSWORD = 'correct-horse-1'

function screens(start: string) {
  return render(
    <MemoryRouter initialEntries={[start]}>
      <AuthProvider>
        <Routes>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route element={<ProtectedRoute />}><Route path="/app" element={<p>Inside the app</p>} /></Route>
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

async function fillRegister(user: ReturnType<typeof userEvent.setup>, { agree = true } = {}) {
  await user.type(await screen.findByLabelText('Email'), EMAIL)
  await user.type(screen.getByLabelText('Password'), PASSWORD)
  if (agree) await user.click(screen.getByRole('checkbox', { name: /Terms of Service/ }))
}

beforeEach(() => localStorage.clear())
afterEach(() => cleanup())

describe('Terms of Service at sign-up', () => {
  it('keeps Create account off until the Terms are accepted, and links to them in a new tab', async () => {
    const user = userEvent.setup()
    screens('/register')
    await fillRegister(user, { agree: false })
    expect(screen.getByRole('button', { name: 'Create account' })).toBeDisabled()
    const link = screen.getByRole('link', { name: /Terms of Service/ })
    expect(link).toHaveAttribute('href', '/terms')
    expect(link).toHaveAttribute('target', '_blank')
    await user.click(screen.getByRole('checkbox', { name: /Terms of Service/ }))
    expect(screen.getByRole('button', { name: 'Create account' })).toBeEnabled()
    await user.click(screen.getByRole('checkbox', { name: /Terms of Service/ }))
    expect(screen.getByRole('button', { name: 'Create account' })).toBeDisabled()
  })

  it('refuses to create an account at all without agreement, whatever the screen does', async () => {
    await expect(backend.auth.register(EMAIL, PASSWORD, false)).rejects.toThrow(/Terms of Service/)
    expect(peekDemoCode(EMAIL)).toBeNull()
  })

  it('shows the ReelEase Terms in full to anyone, signed in or not', async () => {
    screens('/terms')
    expect(await screen.findByRole('heading', { level: 1, name: 'Terms of Service' })).toBeInTheDocument()
    // the header block of the document, without the old banner line above the title
    expect(screen.queryByText(/Prototype legal documentation/i)).not.toBeInTheDocument()
    expect(screen.getByText('African Technology Forum (ATF) AI Challenge', { selector: 'dd' })).toBeInTheDocument()
    expect(screen.getByText('ReelEase', { selector: 'dd' })).toBeInTheDocument()
    expect(screen.getByText('Last Updated')).toBeInTheDocument()
    expect(screen.getByText(TERMS_UPDATED)).toBeInTheDocument()
    // all twenty numbered sections, and nothing after them but the read-and-agree box
    const headings = screen.getAllByRole('heading', { level: 2 })
    expect(headings).toHaveLength(20)
    expect(headings[0]).toHaveTextContent('1. Acceptance of These Terms')
    expect(headings[19]).toHaveTextContent('20. Project and Contact Information')
    expect(screen.queryByText('END OF TERMS OF SERVICE')).not.toBeInTheDocument()
    expect(screen.queryByText(/Does not constitute an offer of commercial service/)).not.toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'I have read and agree to the Terms of Service' })).toBeInTheDocument()
    // the key terms of this version
    expect(screen.getByText(/laws of the Federal Republic of Nigeria/)).toBeInTheDocument()
    expect(screen.getByText(/does not represent an established commercial service or a registered corporate entity/)).toBeInTheDocument()
    // nothing is left as a bracketed blank to fill in
    expect(document.body.textContent).not.toMatch(/\[[^\]]+\]/)
  })

  it('ticking "I have read and agree" at the end of the Terms ticks the sign-up box, in the other tab', async () => {
    const user = userEvent.setup()
    screens('/register')
    const signUpBox = await screen.findByRole('checkbox', { name: 'I agree to the Terms of Service' })
    expect(signUpBox).toHaveAttribute('aria-checked', 'false')

    // the Terms page, in its own tab: same computer storage, a separate page that tells the sign-up tab
    const terms = render(<MemoryRouter initialEntries={['/terms']}><AuthProvider><TermsPage /></AuthProvider></MemoryRouter>)
    const readBox = await within(terms.container).findByRole('checkbox', { name: 'I have read and agree to the Terms of Service' })
    await user.click(readBox)
    expect(localStorage.getItem('taskflow.terms.agreed')).toContain(TERMS_VERSION)
    window.dispatchEvent(new StorageEvent('storage', { key: 'taskflow.terms.agreed' }))
    await waitFor(() => expect(signUpBox).toHaveAttribute('aria-checked', 'true'))

    // and the other way round
    await user.click(signUpBox)
    expect(readBox).toHaveAttribute('aria-checked', 'false')
  })

  it('does not show the read-and-agree box to someone who is already signed in', async () => {
    await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    screens('/terms')
    await screen.findByRole('heading', { level: 1, name: 'Terms of Service' })
    await waitFor(() => expect(screen.queryByRole('checkbox', { name: /read and agree/ })).not.toBeInTheDocument())
  })

  it('keeps the tick while sign-up is unfinished, and forgets it once the account is confirmed', async () => {
    const user = userEvent.setup()
    screens('/register')
    await fillRegister(user)
    expect(localStorage.getItem('taskflow.terms.agreed')).not.toBeNull()
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    const panel = await screen.findByRole('dialog', { name: 'Verify your account' })
    expect(localStorage.getItem('taskflow.terms.agreed')).not.toBeNull() // closing the panel to fix a typo must not untick it
    await user.type(within(panel).getByLabelText('6-digit code'), peekDemoCode(EMAIL)!)
    await user.click(await within(panel).findByRole('button', { name: 'Continue' }, { timeout: 5000 }))
    await screen.findByText('Inside the app')
    expect(localStorage.getItem('taskflow.terms.agreed')).toBeNull() // the next sign-up starts unticked
  })

  it('shows the lists and the provider table of the Terms as real lists and a real table', async () => {
    screens('/terms')
    const use = (await screen.findByRole('heading', { name: '9. Acceptable Use' })).closest('section')!
    expect(within(use).getAllByRole('listitem')).toHaveLength(6)
    expect(within(use).getByText(/Reverse engineer, decompile, or attempt to extract source code/)).toBeInTheDocument()
    const accounts = screen.getByRole('heading', { name: '2. Eligibility and User Accounts' }).closest('section')!
    expect(within(accounts).getAllByRole('listitem')).toHaveLength(4)

    const table = screen.getByRole('table')
    expect(within(table).getByRole('columnheader', { name: 'Provider' })).toBeInTheDocument()
    expect(within(table).getByRole('columnheader', { name: 'Role in Current Prototype Architecture' })).toBeInTheDocument()
    for (const name of ['OpenAI', 'Google Gemini', 'Supabase', 'Render & Vercel', 'Google Calendar']) {
      expect(within(table).getByRole('rowheader', { name })).toBeInTheDocument()
    }
    expect(within(within(table).getByRole('rowheader', { name: 'Supabase' }).closest('tr')!).getByText(/User authentication/)).toBeInTheDocument()
  })

  it('stops a signed-in person who has not agreed, until they agree, and remembers it', async () => {
    const user = userEvent.setup()
    await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD) // the demo account has never agreed
    screens('/app')
    expect(await screen.findByRole('heading', { name: 'Accept the Terms of Service' })).toBeInTheDocument()
    expect(screen.queryByText('Inside the app')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Agree and continue' })).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: /read and agree/ }))
    await user.click(screen.getByRole('button', { name: 'Agree and continue' }))
    expect(await screen.findByText('Inside the app')).toBeInTheDocument()

    cleanup() // a fresh visit: no second time
    screens('/app')
    expect(await screen.findByText('Inside the app')).toBeInTheDocument()
    expect((await backend.auth.getUser())?.terms_version).toBe(TERMS_VERSION)
  })

  it('logs out when the person declines', async () => {
    const user = userEvent.setup()
    await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    screens('/app')
    await user.click(await screen.findByRole('button', { name: 'Decline and log out' }))
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(await backend.auth.getUser()).toBeNull()
  })
})

describe('email code at sign-up', () => {
  type User = ReturnType<typeof userEvent.setup>
  async function toPanel(user: User) {
    screens('/register')
    await fillRegister(user)
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    return screen.findByRole('dialog', { name: 'Verify your account' })
  }
  const typeCode = (user: User, panel: HTMLElement, digits: string) => user.type(within(panel).getByLabelText('6-digit code'), digits)
  const wrongFor = (real: string) => (real === '000000' ? '111111' : '000000')
  const SLOW = { timeout: 5000 }

  it('does not let anyone in after the form: a code panel opens and nobody is signed in', async () => {
    const user = userEvent.setup()
    const panel = await toPanel(user)
    expect(within(panel).getByText(EMAIL)).toBeInTheDocument()
    expect(await backend.auth.getUser()).toBeNull()
    expect(screen.queryByText('Inside the app')).not.toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Verify' })).toBeDisabled()
    // Logging in before confirming is refused too.
    await expect(backend.auth.login(EMAIL, PASSWORD)).rejects.toMatchObject({ code: 'email_not_confirmed' })
  })

  it('takes only digits, six of them, and the sixth digit starts the check by itself', async () => {
    const user = userEvent.setup()
    const panel = await toPanel(user)
    const input = within(panel).getByLabelText('6-digit code')
    await user.type(input, '12a3-4')
    expect(input).toHaveValue('1234')
    expect(within(panel).queryByText('Checking your code…')).not.toBeInTheDocument()
    await user.clear(input)
    await user.click(input)
    await user.paste(`${wrongFor(peekDemoCode(EMAIL)!)}999`) // more than six: only six are taken
    expect(await within(panel).findByText('Checking your code…', {}, SLOW)).toBeInTheDocument()
    // no robot box here: demo mode has no server to run one
    expect(screen.queryByText(/not a robot/i)).not.toBeInTheDocument()
  })

  it('shakes the digits and clears them when the code is wrong, then accepts the right one', async () => {
    const user = userEvent.setup()
    const panel = await toPanel(user)
    const real = peekDemoCode(EMAIL)!
    await typeCode(user, panel, wrongFor(real))
    expect(await within(panel).findByText(/code is not right/i, {}, SLOW)).toBeInTheDocument()
    await waitFor(() => expect(within(panel).getByLabelText('6-digit code')).toHaveValue(''))
    expect(await backend.auth.getUser()).toBeNull()
    await typeCode(user, panel, real)
    expect(await within(panel).findByRole('heading', { name: 'Verified successfully' }, SLOW)).toBeInTheDocument()
  })

  it('checks, accepts, then verifies, and moves on only when Continue is pressed', async () => {
    const user = userEvent.setup()
    const panel = await toPanel(user)
    await typeCode(user, panel, peekDemoCode(EMAIL)!)
    expect(await within(panel).findByText('Checking your code…', {}, SLOW)).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Verifying…' })).toBeDisabled()
    expect(await within(panel).findByText('Code accepted', {}, SLOW)).toBeInTheDocument()
    // the finish: one seal with a check, a new title, and a plain Continue
    expect(await within(panel).findByRole('heading', { name: 'Verified successfully' }, SLOW)).toBeInTheDocument()
    const go = within(panel).getByRole('button', { name: 'Continue' })
    expect(go).toBeEnabled()
    expect(go).toHaveFocus()
    // they are signed in by now, but the page has not moved: the panel finishes first
    const me = await backend.auth.getUser()
    expect(me?.email).toBe(EMAIL)
    expect(me?.terms_version).toBe(TERMS_VERSION) // they agreed on the form, so no accept screen
    expect(screen.queryByText('Inside the app')).not.toBeInTheDocument()
    expect(peekDemoCode(EMAIL)).toBeNull() // the code is spent
    await user.click(go)
    expect(await screen.findByText('Inside the app')).toBeInTheDocument()
  })

  it('locks a code after five wrong tries and accepts a fresh one', async () => {
    await backend.auth.register(EMAIL, PASSWORD, true)
    const real = peekDemoCode(EMAIL)!
    for (let i = 0; i < 5; i++) await expect(backend.auth.confirmEmail(EMAIL, wrongFor(real), '')).rejects.toMatchObject({ code: 'invalid_code' })
    await expect(backend.auth.confirmEmail(EMAIL, real, '')).rejects.toThrow(/Too many wrong codes/)
    await backend.auth.resendCode(EMAIL)
    await backend.auth.confirmEmail(EMAIL, peekDemoCode(EMAIL)!, '')
    expect((await backend.auth.getUser())?.email).toBe(EMAIL)
  })

  it('rejects a code that has expired', async () => {
    await backend.auth.register(EMAIL, PASSWORD, true)
    const code = peekDemoCode(EMAIL)!
    const now = Date.now()
    const spy = vi.spyOn(Date, 'now').mockReturnValue(now + 11 * 60 * 1000)
    await expect(backend.auth.confirmEmail(EMAIL, code, '')).rejects.toThrow(/expired/)
    spy.mockRestore()
  })

  it('asks a returning, unconfirmed person for the code when they log in', async () => {
    const user = userEvent.setup()
    await backend.auth.register(EMAIL, PASSWORD, true) // signed up earlier, never entered the code
    screens('/login')
    await user.type(await screen.findByLabelText('Email'), EMAIL)
    await user.type(screen.getByLabelText('Password'), PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    const panel = await screen.findByRole('dialog', { name: 'Verify your account' })
    await act(async () => { await Promise.resolve() })
    await typeCode(user, panel, peekDemoCode(EMAIL)!)
    await user.click(await within(panel).findByRole('button', { name: 'Continue' }, SLOW))
    expect(await screen.findByText('Inside the app')).toBeInTheDocument()
  })

  it('can send a new code from the panel', async () => {
    const user = userEvent.setup()
    const panel = await toPanel(user)
    await user.click(within(panel).getByRole('button', { name: 'Send a new code' }))
    expect(await within(panel).findByText('A new code is on its way')).toBeInTheDocument()
    // the panel shows the code that is now valid
    expect(within(panel).getByText(peekDemoCode(EMAIL)!)).toBeInTheDocument()
  })

  it('closes with the X or Escape while typing, back to the form', async () => {
    const user = userEvent.setup()
    const panel = await toPanel(user)
    await user.click(within(panel).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveValue(EMAIL)
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    await screen.findByRole('dialog', { name: 'Verify your account' })
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
