import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { SettingsPage } from '../../src/features/settings/SettingsPage'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'
import { backend } from '../../src/services'

// jsdom cannot decode pictures, so the browser-only resize step is replaced by a fixed result here.
const PICTURE = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBD'
let fail = false
vi.mock('../../src/lib/avatarImage', () => ({
  AVATAR_ACCEPT: 'image/png,image/jpeg,image/webp,image/gif',
  fileToAvatar: async () => {
    if (fail) throw new Error('Choose a PNG, JPG, WebP or GIF picture')
    return PICTURE
  },
}))

async function setup() {
  fail = false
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
  it('shows who is signed in and numbers from their tasks and lists, but no lists table (lists live on the Tasks page)', async () => {
    await setup()
    expect(screen.getAllByText(DEMO_EMAIL).length).toBeGreaterThan(0)
    expect(screen.getByText(/Member since/)).toBeInTheDocument()
    const stats = screen.getByLabelText('Your work so far')
    expect(stats).toHaveTextContent('Lists')
    expect(stats).toHaveTextContent('Completed tasks')
    expect(screen.queryByRole('region', { name: 'My lists' })).not.toBeInTheDocument()
    expect(screen.queryByText('Website launch')).not.toBeInTheDocument()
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

  it('has no working-hours form, and notifications and appearance share one card', async () => {
    await setup()
    expect(screen.queryByText('Your day')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('From')).not.toBeInTheDocument()
    const card = screen.getByRole('region', { name: 'Notifications and appearance' })
    expect(within(card).getByRole('heading', { name: 'Notifications' })).toBeInTheDocument()
    expect(within(card).getByRole('switch', { name: 'Browser notifications' })).toBeInTheDocument()
    expect(within(card).getByRole('heading', { name: 'Appearance' })).toBeInTheDocument()
    const theme = within(card).getByRole('radiogroup', { name: 'Theme' })
    expect(within(theme).getAllByRole('radio').map((r) => r.textContent)).toEqual(['System', 'Dark', 'Light'])
  })

  it('keeps a profile picture until the user picks another one', async () => {
    const user = userEvent.setup()
    const me = await setup()
    expect(screen.getByRole('button', { name: 'Add profile picture' })).toBeInTheDocument()

    await user.upload(screen.getByLabelText('Choose a profile picture'), new File(['x'], 'me.png', { type: 'image/png' }))
    expect(await screen.findByRole('button', { name: 'Change profile picture' })).toBeInTheDocument()
    expect((await backend.data(me.id).load()).settings.avatar_url).toBe(PICTURE)
    expect(document.querySelector('img[src="' + PICTURE + '"]')).not.toBeNull()

    // A later session (reload, or logging in again) loads it from storage.
    cleanup()
    render(
      <MemoryRouter initialEntries={['/app/settings']}>
        <AuthProvider><DataProvider><SettingsPage /></DataProvider></AuthProvider>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('button', { name: 'Change profile picture' }, { timeout: 4000 })).toBeInTheDocument()

    // The edit dialog is for the name only; the picture is changed from the camera button.
    await user.click(screen.getByRole('button', { name: 'Edit profile' }))
    expect(screen.queryByText('Profile picture')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Upload photo' })).not.toBeInTheDocument()
  })

  it('lets the user choose one of seven covers and keeps the choice', async () => {
    const user = userEvent.setup()
    const me = await setup()
    await user.click(screen.getByRole('button', { name: 'Change cover' }))
    const dialog = screen.getByRole('dialog', { name: 'Choose a cover' })
    const covers = within(dialog).getAllByRole('button', { name: /cover$/ })
    expect(covers).toHaveLength(7)
    expect(within(within(dialog).getByRole('group', { name: 'Gradients' })).getAllByRole('button')).toHaveLength(4)
    expect(within(within(dialog).getByRole('group', { name: 'Solid colours' })).getAllByRole('button')).toHaveLength(3)
    expect(within(dialog).getByRole('button', { name: 'Dawn cover' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(within(dialog).getByRole('button', { name: 'Forest cover' }))
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Forest cover' })).toHaveAttribute('aria-pressed', 'true'))
    expect(within(dialog).getByRole('button', { name: 'Dawn cover' })).toHaveAttribute('aria-pressed', 'false')
    expect((await backend.data(me.id).load()).settings.cover_style).toBe('forest')
  })

  it('shows why a picture was refused and leaves the saved one alone', async () => {
    const user = userEvent.setup({ applyAccept: false })
    const me = await setup()
    await user.upload(screen.getByLabelText('Choose a profile picture'), new File(['x'], 'bad.png', { type: 'image/png' }))
    await screen.findByRole('button', { name: 'Change profile picture' })
    const keep = (await backend.data(me.id).load()).settings.avatar_url

    fail = true
    await user.upload(screen.getByLabelText('Choose a profile picture'), new File(['x'], 'bad.txt', { type: 'text/plain' }))
    expect(await screen.findByText('Choose a PNG, JPG, WebP or GIF picture')).toBeInTheDocument()
    expect((await backend.data(me.id).load()).settings.avatar_url).toBe(keep)
  })

  it('has no ORA card of its own beyond one way in to ORA\'s settings: no picture, name block or listening switch here', async () => {
    await setup()
    const card = screen.getByRole('region', { name: 'ORA' })
    expect(screen.queryByRole('region', { name: 'Your Twin' })).not.toBeInTheDocument()
    expect(within(card).queryByRole('switch')).not.toBeInTheDocument()
    expect(card.querySelector('img, input')).toBeNull()
    const link = within(card).getByRole('link', { name: /ORA settings/ })
    expect(link).toHaveAttribute('href', '/app/settings/ora/voice')
  })
})
