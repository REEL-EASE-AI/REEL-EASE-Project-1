import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { ProtectedRoute } from '../../src/app/ProtectedRoute'
import { LoginPage } from '../../src/features/auth/LoginPage'
import { RegisterPage } from '../../src/features/auth/RegisterPage'
import { TermsPage } from '../../src/features/legal/TermsPage'
import { TERMS_UPDATED, TERMS_VERSION } from '../../src/lib/terms'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD, issueDemoHumanToken, peekDemoCode } from '../../src/services/demoService'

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
    // the header block of the document
    expect(screen.getByText('TaskFlow AI — Prototype legal documentation')).toBeInTheDocument()
    expect(screen.getByText('African Technology Forum (ATF) AI Challenge', { selector: 'dd' })).toBeInTheDocument()
    expect(screen.getByText('ReelEase', { selector: 'dd' })).toBeInTheDocument()
    expect(screen.getByText('Last Updated')).toBeInTheDocument()
    expect(screen.getByText(TERMS_UPDATED)).toBeInTheDocument()
    // all twenty numbered sections, and the closing note
    const headings = screen.getAllByRole('heading', { level: 2 })
    expect(headings).toHaveLength(20)
    expect(headings[0]).toHaveTextContent('1. Acceptance of These Terms')
    expect(headings[19]).toHaveTextContent('20. Project and Contact Information')
    expect(screen.getByText('END OF TERMS OF SERVICE')).toBeInTheDocument()
    expect(screen.getByText(/Does not constitute an offer of commercial service/)).toBeInTheDocument()
    // the key terms of this version
    expect(screen.getByText(/laws of the Federal Republic of Nigeria/)).toBeInTheDocument()
    expect(screen.getByText(/does not represent an established commercial service or a registered corporate entity/)).toBeInTheDocument()
    // nothing is left as a bracketed blank to fill in
    expect(document.body.textContent).not.toMatch(/\[[^\]]+\]/)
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

describe('email code and robot check at sign-up', () => {
  async function toCodePanel(user: ReturnType<typeof userEvent.setup>) {
    screens('/register')
    await fillRegister(user)
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    return screen.findByRole('dialog', { name: 'Confirm your email' })
  }

  it('does not let anyone in after the form: a code panel opens and nobody is signed in', async () => {
    const user = userEvent.setup()
    const panel = await toCodePanel(user)
    expect(within(panel).getByText(EMAIL)).toBeInTheDocument()
    expect(await backend.auth.getUser()).toBeNull()
    expect(screen.queryByText('Inside the app')).not.toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Continue' })).toBeDisabled()
    // Logging in before confirming is refused too.
    await expect(backend.auth.login(EMAIL, PASSWORD)).rejects.toMatchObject({ code: 'email_not_confirmed' })
  })

  it('takes only digits, six of them, however they arrive', async () => {
    const user = userEvent.setup()
    const panel = await toCodePanel(user)
    const input = within(panel).getByLabelText('6-digit code')
    await user.type(input, '12a3-4')
    expect(input).toHaveValue('1234')
    expect(within(panel).getByRole('button', { name: 'Continue' })).toBeDisabled()
    await user.clear(input)
    await user.click(input)
    await user.paste('987654321')
    expect(input).toHaveValue('987654')
    expect(within(panel).getByRole('button', { name: 'Continue' })).toBeEnabled()
  })

  it('sends them back to the code when it is wrong, after the robot check', async () => {
    const user = userEvent.setup()
    const panel = await toCodePanel(user)
    const real = peekDemoCode(EMAIL)!
    const wrong = real === '000000' ? '111111' : '000000'
    await user.type(within(panel).getByLabelText('6-digit code'), wrong)
    await user.click(within(panel).getByRole('button', { name: 'Continue' }))
    const robot = await screen.findByRole('dialog', { name: 'One last check' })
    await user.click(within(robot).getByRole('checkbox', { name: /not a robot/i }))
    const again = await screen.findByRole('dialog', { name: 'Confirm your email' })
    expect(await within(again).findByText(/code is not right/i)).toBeInTheDocument()
    expect(within(again).getByLabelText('6-digit code')).toHaveValue('')
    expect(await backend.auth.getUser()).toBeNull()
  })

  it('lets them in only after the right code and the robot check, then to the app', async () => {
    const user = userEvent.setup()
    const panel = await toCodePanel(user)
    await user.type(within(panel).getByLabelText('6-digit code'), peekDemoCode(EMAIL)!)
    await user.click(within(panel).getByRole('button', { name: 'Continue' }))
    const robot = await screen.findByRole('dialog', { name: 'One last check' })
    expect(await backend.auth.getUser()).toBeNull() // the right code alone is not enough
    await user.click(within(robot).getByRole('checkbox', { name: /not a robot/i }))
    expect(await screen.findByText('Inside the app', {}, { timeout: 4000 })).toBeInTheDocument()
    const me = await backend.auth.getUser()
    expect(me?.email).toBe(EMAIL)
    expect(me?.terms_version).toBe(TERMS_VERSION) // they agreed on the form, so no accept screen
    expect(peekDemoCode(EMAIL)).toBeNull() // the code is spent
  })

  it('refuses a right code without a passed robot check', async () => {
    await backend.auth.register(EMAIL, PASSWORD, true)
    const code = peekDemoCode(EMAIL)!
    await expect(backend.auth.confirmEmail(EMAIL, code, 'not-a-real-token')).rejects.toMatchObject({ code: 'human_check_failed' })
    expect(await backend.auth.getUser()).toBeNull()
    const token = issueDemoHumanToken()
    await backend.auth.confirmEmail(EMAIL, code, token)
    expect((await backend.auth.getUser())?.email).toBe(EMAIL)
    // a check can be used once
    await backend.auth.logout()
    await expect(backend.auth.confirmEmail(EMAIL, code, token)).rejects.toMatchObject({ code: 'human_check_failed' })
  })

  it('locks a code after five wrong tries and accepts a fresh one', async () => {
    await backend.auth.register(EMAIL, PASSWORD, true)
    const real = peekDemoCode(EMAIL)!
    const wrong = real === '000000' ? '111111' : '000000'
    for (let i = 0; i < 5; i++) await expect(backend.auth.confirmEmail(EMAIL, wrong, issueDemoHumanToken())).rejects.toMatchObject({ code: 'invalid_code' })
    await expect(backend.auth.confirmEmail(EMAIL, real, issueDemoHumanToken())).rejects.toThrow(/Too many wrong codes/)
    await backend.auth.resendCode(EMAIL)
    await backend.auth.confirmEmail(EMAIL, peekDemoCode(EMAIL)!, issueDemoHumanToken())
    expect((await backend.auth.getUser())?.email).toBe(EMAIL)
  })

  it('rejects a code that has expired', async () => {
    await backend.auth.register(EMAIL, PASSWORD, true)
    const code = peekDemoCode(EMAIL)!
    const now = Date.now()
    const spy = vi.spyOn(Date, 'now').mockReturnValue(now + 11 * 60 * 1000)
    await expect(backend.auth.confirmEmail(EMAIL, code, issueDemoHumanToken())).rejects.toThrow(/expired/)
    spy.mockRestore()
  })

  it('asks a returning, unconfirmed person for the code when they log in', async () => {
    const user = userEvent.setup()
    await backend.auth.register(EMAIL, PASSWORD, true) // signed up earlier, never entered the code
    screens('/login')
    await user.type(await screen.findByLabelText('Email'), EMAIL)
    await user.type(screen.getByLabelText('Password'), PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    const panel = await screen.findByRole('dialog', { name: 'Confirm your email' })
    await act(async () => { await Promise.resolve() })
    await user.type(within(panel).getByLabelText('6-digit code'), peekDemoCode(EMAIL)!)
    await user.click(within(panel).getByRole('button', { name: 'Continue' }))
    await user.click(await screen.findByRole('checkbox', { name: /not a robot/i }))
    expect(await screen.findByText('Inside the app', {}, { timeout: 4000 })).toBeInTheDocument()
  })

  it('can send a new code from the panel', async () => {
    const user = userEvent.setup()
    const panel = await toCodePanel(user)
    await user.click(within(panel).getByRole('button', { name: 'Send a new code' }))
    expect(await within(panel).findByText('A new code is on its way')).toBeInTheDocument()
    // the panel shows the code that is now valid
    expect(within(panel).getByText(peekDemoCode(EMAIL)!)).toBeInTheDocument()
  })
})
