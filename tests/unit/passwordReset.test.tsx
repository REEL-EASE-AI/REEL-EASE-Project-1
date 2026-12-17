import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { LoginPage } from '../../src/features/auth/LoginPage'
import { RegisterPage } from '../../src/features/auth/RegisterPage'
import { ResetPasswordPage } from '../../src/features/auth/ResetPasswordPage'
import { backend } from '../../src/services'
import { peekDemoCode, peekDemoResetLink } from '../../src/services/demoService'

const EMAIL = 'sam@example.com'
const OLD = 'correct-horse-1'
const NEW = 'brand-new-pass-2'

function screens(start: string) {
  return render(
    <MemoryRouter initialEntries={[start]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/app" element={<p>Inside the app</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

async function accountExists() {
  await backend.auth.register(EMAIL, OLD, true)
  await backend.auth.confirmEmail(EMAIL, peekDemoCode(EMAIL)!, '')
  await backend.auth.logout()
}

/** The path and query of the link that would have been emailed. */
async function emailedLink(email = EMAIL) {
  await backend.auth.requestPasswordReset(email)
  const url = new URL(peekDemoResetLink(email)!)
  return { path: `${url.pathname}${url.search}`, token: url.searchParams.get('token')! }
}

beforeEach(() => localStorage.clear())
afterEach(() => cleanup())

describe('forgot password: asking for the link', () => {
  it('is on the log-in page only, not the sign-up page', async () => {
    screens('/login')
    expect(await screen.findByRole('button', { name: 'Forgot password?' })).toBeInTheDocument()
    cleanup()
    screens('/register')
    await screen.findByRole('button', { name: 'Create account' })
    expect(screen.queryByText(/forgot password/i)).not.toBeInTheDocument()
  })

  it('sends a link, not a code', async () => {
    const user = userEvent.setup()
    await accountExists()
    screens('/login')
    await user.click(await screen.findByRole('button', { name: 'Forgot password?' }))

    let dlg = await screen.findByRole('dialog', { name: 'Reset your password' })
    await user.type(within(dlg).getByLabelText('Email'), EMAIL)
    await user.click(within(dlg).getByRole('button', { name: 'Send reset link' }))

    dlg = await screen.findByRole('dialog', { name: 'Check your email' })
    expect(within(dlg).getByText(EMAIL)).toBeInTheDocument()
    expect(within(dlg).queryByLabelText('6-digit code')).not.toBeInTheDocument()
    // demo mode has no mail server, so the "email" is the link shown here, and it says so
    const link = within(dlg).getByRole('link', { name: 'your reset link' })
    expect(link).toHaveAttribute('href', peekDemoResetLink(EMAIL))
    expect(link.getAttribute('href')).toMatch(/\/reset-password\?token=[0-9a-f]{32}$/)
    expect(within(dlg).getByText(/Demo mode sends no email/)).toBeInTheDocument()
    // nobody is signed in by asking
    expect(await backend.auth.getUser()).toBeNull()
  })

  it('can send it again, and the newest link is the only good one', async () => {
    const user = userEvent.setup()
    await accountExists()
    const first = await emailedLink()
    screens('/login')
    await user.click(await screen.findByRole('button', { name: 'Forgot password?' }))
    let dlg = await screen.findByRole('dialog', { name: 'Reset your password' })
    await user.type(within(dlg).getByLabelText('Email'), EMAIL)
    await user.click(within(dlg).getByRole('button', { name: 'Send reset link' }))
    dlg = await screen.findByRole('dialog', { name: 'Check your email' })
    await waitFor(() => expect(within(dlg).getByRole('button', { name: 'Send it again' })).toBeEnabled(), { timeout: 5000 })
    await user.click(within(dlg).getByRole('button', { name: 'Send it again' }))
    expect(await within(dlg).findByText('Another link is on its way')).toBeInTheDocument()
    expect(await backend.auth.checkResetLink(first.token)).toBe(false) // the older one stopped working
    expect(await backend.auth.checkResetLink(new URL(peekDemoResetLink(EMAIL)!).searchParams.get('token'))).toBe(true)
  })

  it('answers the same for an email with no account, and makes no link', async () => {
    const user = userEvent.setup()
    screens('/login')
    await user.click(await screen.findByRole('button', { name: 'Forgot password?' }))
    let dlg = await screen.findByRole('dialog', { name: 'Reset your password' })
    await user.type(within(dlg).getByLabelText('Email'), 'nobody@example.com')
    await user.click(within(dlg).getByRole('button', { name: 'Send reset link' }))
    dlg = await screen.findByRole('dialog', { name: 'Check your email' }) // the same screen
    expect(peekDemoResetLink('nobody@example.com')).toBeNull()
    expect(within(dlg).getByText(/there is no account with this email/)).toBeInTheDocument() // demo mode only says so
  })

  it('checks the email address is valid, and Back to log in closes the panel', async () => {
    const user = userEvent.setup()
    await accountExists()
    screens('/login')
    await user.click(await screen.findByRole('button', { name: 'Forgot password?' }))
    let dlg = await screen.findByRole('dialog', { name: 'Reset your password' })
    await user.click(within(dlg).getByRole('button', { name: 'Send reset link' }))
    expect(await within(dlg).findByText('Enter your email')).toBeInTheDocument()
    await user.type(within(dlg).getByLabelText('Email'), 'not-an-email')
    await user.click(within(dlg).getByRole('button', { name: 'Send reset link' }))
    expect(await within(dlg).findByText('Enter a valid email address')).toBeInTheDocument()
    await user.clear(within(dlg).getByLabelText('Email'))
    await user.type(within(dlg).getByLabelText('Email'), EMAIL)
    await user.click(within(dlg).getByRole('button', { name: 'Send reset link' }))
    dlg = await screen.findByRole('dialog', { name: 'Check your email' })
    await user.click(within(dlg).getByRole('button', { name: 'Back to log in' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('forgot password: choosing the new password from the emailed link', () => {
  it('resets the password, the old one stops working, and nobody is signed in by it', async () => {
    const user = userEvent.setup()
    await accountExists()
    const { path } = await emailedLink()
    screens(path)

    expect(await screen.findByRole('heading', { name: 'Choose a new password' })).toBeInTheDocument()
    await user.type(screen.getByLabelText('New password'), 'short')
    await user.click(screen.getByRole('button', { name: 'Reset password' }))
    expect(await screen.findByText('Use at least 8 characters')).toBeInTheDocument()

    await user.clear(screen.getByLabelText('New password'))
    await user.type(screen.getByLabelText('New password'), NEW)
    await user.click(screen.getByRole('button', { name: 'Reset password' }))
    expect(await screen.findByRole('heading', { name: 'Password updated' })).toBeInTheDocument()

    await expect(backend.auth.login(EMAIL, OLD)).rejects.toThrow(/incorrect/)
    expect(await backend.auth.getUser()).toBeNull() // the reset did not log anyone in
    expect((await backend.auth.login(EMAIL, NEW)).email).toBe(EMAIL)

    await user.click(screen.getByRole('link', { name: 'Log in' }))
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  })

  it('works once: the same link a second time is expired', async () => {
    const user = userEvent.setup()
    await accountExists()
    const { path } = await emailedLink()
    screens(path)
    await user.type(await screen.findByLabelText('New password'), NEW)
    await user.click(screen.getByRole('button', { name: 'Reset password' }))
    await screen.findByRole('heading', { name: 'Password updated' })
    cleanup()
    screens(path)
    expect(await screen.findByRole('heading', { name: 'This link has expired' })).toBeInTheDocument()
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument()
    await expect(backend.auth.resetPassword('another-pass-3', new URL(`http://x${path}`).searchParams.get('token'))).rejects.toMatchObject({ code: 'invalid_link' })
  })

  it('treats a missing, made-up or old link as expired, with no way to set a password', async () => {
    await accountExists()
    for (const path of ['/reset-password', '/reset-password?token=nope', '/reset-password?token=0123456789abcdef0123456789abcdef']) {
      const view = screens(path)
      expect(await screen.findByRole('heading', { name: 'This link has expired' })).toBeInTheDocument()
      expect(screen.queryByLabelText('New password')).not.toBeInTheDocument()
      view.unmount()
    }
    const { path } = await emailedLink()
    const spy = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61 * 60 * 1000) // an hour later
    screens(path)
    expect(await screen.findByRole('heading', { name: 'This link has expired' })).toBeInTheDocument()
    spy.mockRestore()
  })

  it('refuses a link when the account is signed in but did not come through the link', async () => {
    // being logged in is not enough to change a password here: only the emailed link is
    await accountExists()
    await backend.auth.login(EMAIL, OLD)
    screens('/reset-password')
    expect(await screen.findByRole('heading', { name: 'This link has expired' })).toBeInTheDocument()
    await expect(backend.auth.resetPassword(NEW, null)).rejects.toMatchObject({ code: 'invalid_link' })
    expect((await backend.auth.login(EMAIL, OLD)).email).toBe(EMAIL) // unchanged
  })
})
