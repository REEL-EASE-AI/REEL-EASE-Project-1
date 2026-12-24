import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { LoginPage } from '../../src/features/auth/LoginPage'
import { RegisterPage } from '../../src/features/auth/RegisterPage'

function show(page: React.ReactNode, path: string) {
  localStorage.clear()
  return render(<MemoryRouter initialEntries={[path]}><AuthProvider>{page}</AuthProvider></MemoryRouter>)
}

afterEach(() => cleanup())

describe('signing in with an outside account', () => {
  it('shows Google and Discord as icon buttons on the log-in page, and no GitHub', async () => {
    show(<LoginPage />, '/login')
    expect(screen.queryByRole('button', { name: /GitHub/ })).not.toBeInTheDocument()
    for (const name of ['Google', 'Discord']) {
      const button = await screen.findByRole('button', { name: `Continue with ${name}` })
      expect(button).toBeEnabled()
      // Just the logo: no visible name and no box of text next to it.
      expect(button).toHaveTextContent('')
      expect(button.querySelector('svg')).not.toBeNull()
    }
  })

  it('does not offer them on the sign-up page', async () => {
    show(<RegisterPage />, '/register')
    await screen.findByRole('button', { name: /create account/i })
    expect(screen.queryByRole('button', { name: /Continue with/ })).not.toBeInTheDocument()
  })

  it('says plainly that it needs the online version in demo mode, and signs nobody in', async () => {
    const user = userEvent.setup()
    show(<LoginPage />, '/login')
    await user.click(await screen.findByRole('button', { name: 'Continue with Google' }))
    await waitFor(() => expect(screen.getByText(/Signing in with Google needs the online version/)).toBeInTheDocument())
    expect(localStorage.getItem('taskflow.demo.session')).toBeNull()
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeEnabled()
  })
})

describe('account page for someone who signs in through a provider', () => {
  it('has nothing about a password and no Log out: the card is the delete row alone', async () => {
    vi.resetModules()
    vi.doMock('../../src/app/AuthProvider', () => ({
      useAuth: () => ({ user: { id: 'u1', email: 'sam@example.com', provider: 'google' }, mode: 'supabase', logout: async () => {}, deleteAccount: async () => {}, changePassword: async () => {} }),
    }))
    const { AccountCard } = await import('../../src/features/settings/AccountCard')
    render(<MemoryRouter><AccountCard /></MemoryRouter>)
    expect(screen.queryByText(/no password here to change/)).not.toBeInTheDocument()
    expect(screen.queryByText('Password')).not.toBeInTheDocument()
    expect(screen.queryByText('Account type')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Change' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('listitem').map((li) => li.querySelector('p')?.textContent)).toEqual(['Delete account'])
    vi.doUnmock('../../src/app/AuthProvider')
  })

  it('deletes the account with no password asked for, since there is none to give', async () => {
    vi.resetModules()
    const deleteAccount = vi.fn(async () => {})
    vi.doMock('../../src/app/AuthProvider', () => ({
      useAuth: () => ({ user: { id: 'u1', email: 'sam@example.com', provider: 'google' }, mode: 'supabase', logout: async () => {}, deleteAccount, changePassword: async () => {} }),
    }))
    const { AccountCard } = await import('../../src/features/settings/AccountCard')
    const user = userEvent.setup()
    render(<MemoryRouter><AccountCard /></MemoryRouter>)
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete account' }))
    expect(deleteAccount).toHaveBeenCalledTimes(1)
    vi.doUnmock('../../src/app/AuthProvider')
  })

  it('still offers the password change to email accounts', async () => {
    vi.resetModules()
    vi.doMock('../../src/app/AuthProvider', () => ({
      useAuth: () => ({ user: { id: 'u2', email: 'sam@example.com', provider: 'email' }, mode: 'supabase', logout: async () => {}, deleteAccount: async () => {}, changePassword: async () => {} }),
    }))
    const { AccountCard } = await import('../../src/features/settings/AccountCard')
    render(<MemoryRouter><AccountCard /></MemoryRouter>)
    expect(screen.getByRole('button', { name: 'Change' })).toBeInTheDocument()
    vi.doUnmock('../../src/app/AuthProvider')
  })
})
