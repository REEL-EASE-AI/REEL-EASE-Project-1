import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { SettingsPage } from '../../src/features/settings/SettingsPage'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'
import { backend } from '../../src/services'

async function setup() {
  localStorage.clear()
  const me = await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
  render(
    <MemoryRouter initialEntries={['/app/settings']}>
      <AuthProvider><DataProvider><SettingsPage /></DataProvider></AuthProvider>
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { name: 'Demo user' }, { timeout: 4000 })
  return me
}

describe('profile and settings (demo backend)', () => {
  it('shows who is signed in, numbers from their tasks and their lists', async () => {
    await setup()
    expect(screen.getAllByText(DEMO_EMAIL).length).toBeGreaterThan(0)
    expect(screen.getByText(/Member since/)).toBeInTheDocument()
    const stats = screen.getByLabelText('Your work so far')
    expect(stats).toHaveTextContent('Lists')
    expect(stats).toHaveTextContent('Completed tasks')
    const lists = screen.getByRole('region', { name: 'My lists' })
    expect(within(lists).getByText('Website launch')).toBeInTheDocument()
    expect(within(lists).getByText('Home and errands')).toBeInTheDocument()
  })

  it('filters the lists table from the search box', async () => {
    const user = userEvent.setup()
    await setup()
    const lists = screen.getByRole('region', { name: 'My lists' })
    await user.type(within(lists).getByLabelText('Search your lists'), 'home')
    expect(within(lists).queryByText('Website launch')).not.toBeInTheDocument()
    expect(within(lists).getByText('Home and errands')).toBeInTheDocument()
    await user.clear(within(lists).getByLabelText('Search your lists'))
    await user.type(within(lists).getByLabelText('Search your lists'), 'zzz')
    expect(within(lists).getByText(/No list matches/)).toBeInTheDocument()
  })

  it('edits the display name and saves it only after storage confirms', async () => {
    const user = userEvent.setup()
    const me = await setup()
    await user.click(screen.getByRole('button', { name: 'Edit profile' }))
    const field = screen.getByLabelText('Display name')
    await user.clear(field)
    await user.type(field, 'Sandra Moyo')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByRole('heading', { name: 'Sandra Moyo' })).toBeInTheDocument()
    expect((await backend.data(me.id).load()).settings.display_name).toBe('Sandra Moyo')
  })

  it('rejects a wrong current password, then changes it so only the new one signs in', async () => {
    const user = userEvent.setup()
    await setup()
    await user.click(screen.getByRole('button', { name: 'Change' }))
    await user.type(screen.getByLabelText('Current password'), 'not-my-password')
    await user.type(screen.getByLabelText('New password'), 'short')
    await user.type(screen.getByLabelText('Repeat new password'), 'different')
    await user.click(screen.getByRole('button', { name: 'Update password' }))
    expect(await screen.findByText('Use at least 8 characters')).toBeInTheDocument()
    expect(screen.getByText('The two passwords do not match')).toBeInTheDocument()

    for (const label of ['Current password', 'New password', 'Repeat new password']) await user.clear(screen.getByLabelText(label))
    await user.type(screen.getByLabelText('Current password'), 'not-my-password')
    await user.type(screen.getByLabelText('New password'), 'Another-pass-2')
    await user.type(screen.getByLabelText('Repeat new password'), 'Another-pass-2')
    await user.click(screen.getByRole('button', { name: 'Update password' }))
    expect(await screen.findByText('Your current password is incorrect')).toBeInTheDocument()
    await expect(backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)).resolves.toBeTruthy()

    await user.clear(screen.getByLabelText('Current password'))
    await user.type(screen.getByLabelText('Current password'), DEMO_PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Update password' }))
    expect(await screen.findByText('Password updated')).toBeInTheDocument()
    await expect(backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)).rejects.toThrow('Email or password is incorrect')
    await expect(backend.auth.login(DEMO_EMAIL, 'Another-pass-2')).resolves.toBeTruthy()
  })

  it('saves the working day only when it makes sense', async () => {
    const user = userEvent.setup()
    const me = await setup()
    const save = screen.getByRole('button', { name: 'Save' })
    expect(save).toBeDisabled()
    const to = screen.getByLabelText('To')
    await user.clear(to)
    await user.type(to, '08:00') // before the 09:00 start
    await user.click(save)
    expect(await screen.findByText('Your day must end after it starts')).toBeInTheDocument()
    await user.clear(to)
    await user.type(to, '18:00')
    await user.click(save)
    expect(await screen.findByText('Saved')).toBeInTheDocument()
    expect((await backend.data(me.id).load()).settings.day_end).toBe('18:00')
  })
})
