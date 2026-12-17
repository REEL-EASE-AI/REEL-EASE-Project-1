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

  it('lets the user name their twin and give it a picture, and puts both back to default on request', async () => {
    const user = userEvent.setup()
    const me = await setup()
    const twin = screen.getByRole('region', { name: 'Your Twin' })
    const name = within(twin).getByLabelText('Name')
    const save = within(twin).getByRole('button', { name: 'Save' })
    expect(name).toHaveValue('')
    expect(name).toHaveAttribute('placeholder', 'TaskFlow AI')
    expect(save).toBeDisabled()

    await user.type(name, '  Nova  ')
    await user.click(save)
    expect(await within(twin).findByText('Name saved')).toBeInTheDocument()
    expect((await backend.data(me.id).load()).settings.twin_name).toBe('Nova')

    await user.upload(within(twin).getByLabelText('Choose a picture for your twin'), new File(['x'], 'nova.png', { type: 'image/png' }))
    expect(await within(twin).findByRole('button', { name: 'Remove picture' })).toBeInTheDocument()
    expect((await backend.data(me.id).load()).settings.twin_avatar_url).toBe(PICTURE)
    expect(twin.querySelector('img')).not.toBeNull()

    await user.click(within(twin).getByRole('button', { name: 'Remove picture' }))
    await waitFor(() => expect(within(twin).queryByRole('button', { name: 'Remove picture' })).not.toBeInTheDocument())
    expect((await backend.data(me.id).load()).settings.twin_avatar_url).toBeNull()

    await user.clear(name)
    await user.click(save)
    expect(await within(twin).findByText('Back to TaskFlow AI')).toBeInTheDocument()
    expect((await backend.data(me.id).load()).settings.twin_name).toBeNull()
  })

  it('answering to the twin\'s name is off until the user turns it on, per device', async () => {
    const user = userEvent.setup()
    class Rec { continuous = false; interimResults = false; lang = ''; onresult = null; onend = null; onerror = null; start() {} stop() {} abort() {} }
    ;(window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition = Rec
    const me = await setup()
    const panel = screen.getByRole('region', { name: 'Your Twin' })
    const sw = within(panel).getByRole('switch', { name: 'Respond when I say TaskFlow AI' })
    expect(sw).toHaveAttribute('aria-checked', 'false')
    expect(localStorage.getItem(`taskflow.wake.${me.id}`)).toBeNull()
    expect(within(panel).getByText(/Listens only while TaskFlow is open/)).toBeInTheDocument()
    await user.click(sw)
    expect(sw).toHaveAttribute('aria-checked', 'true')
    expect(localStorage.getItem(`taskflow.wake.${me.id}`)).toBe('on')
    await user.click(sw)
    expect(sw).toHaveAttribute('aria-checked', 'false')
    expect(localStorage.getItem(`taskflow.wake.${me.id}`)).toBeNull()
    delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
  })

  it('says so, and cannot be turned on, where the browser has no speech recognition', async () => {
    delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
    await setup()
    const panel = screen.getByRole('region', { name: 'Your Twin' })
    expect(within(panel).getByRole('switch', { name: 'Respond when I say TaskFlow AI' })).toBeDisabled()
    expect(within(panel).getByText(/cannot listen for speech/)).toBeInTheDocument()
  })

})
