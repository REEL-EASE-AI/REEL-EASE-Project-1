import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider, useStore } from '../../src/app/DataProvider'
import { SettingsPage } from '../../src/features/settings/SettingsPage'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD, peekDemoCode, peekPhoneCode } from '../../src/services/demoService'

// jsdom cannot decode pictures, so the browser-only resize step is replaced by a fixed result here.
const PICTURE = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBD'
let refuse = false
vi.mock('../../src/lib/avatarImage', () => ({
  AVATAR_ACCEPT: 'image/png,image/jpeg,image/webp,image/gif',
  fileToAvatar: async () => {
    if (refuse) throw new Error('Choose a PNG, JPG, WebP or GIF picture')
    return PICTURE
  },
}))

// What a browser does to be sent notifications with the page closed is replaced here; tests/unit/pushLib.test.ts checks it with a pretend browser.
const pushLib = vi.hoisted(() => ({ ensurePush: vi.fn(async (_key: string) => undefined), forgetPush: vi.fn(async () => undefined), supported: true }))
vi.mock('../../src/lib/push', () => ({ ensurePush: pushLib.ensurePush, forgetPush: pushLib.forgetPush, pushSupported: () => pushLib.supported }))

// The Activity map (a square for each day of a year) makes every query on this page slow, and has tests of its own in activityCard.test.tsx.
vi.mock('../../src/features/settings/ActivityCard', () => ({ ActivityCard: () => null }))

const SAM = 'sam@example.com'
const PASSWORD = 'correct-horse-1'

/** Shows a marker once the account's data has loaded, so a test never acts on a screen that is still filling in. */
function Ready() { return useStore().loading ? null : <i data-testid="ready" /> }

async function makeSam() {
  await backend.auth.register(SAM, PASSWORD, true)
  return backend.auth.confirmEmail(SAM, peekDemoCode(SAM)!, '')
}

/**
 * The settings page for the demo person, or (`as: 'sam'`) for an ordinary account, which the demo account is not: it puts itself
 * back whenever it is missing. `setup` runs after storage is cleared and before the page is drawn.
 */
async function open({ as, setup }: { as?: 'sam'; setup?: () => Promise<void> } = {}) {
  localStorage.clear(); sessionStorage.clear()
  refuse = false
  await setup?.()
  let me
  if (as) {
    await makeSam()
    me = await backend.auth.login(SAM, PASSWORD)
  } else {
    me = await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
  }
  await backend.data(me.id).load()
  render(
    <MemoryRouter initialEntries={['/app/settings']}>
      <AuthProvider><DataProvider>
        <Ready />
        <Routes>
          <Route path="/" element={<p>The home page</p>} />
          <Route path="/app/settings" element={<SettingsPage />} />
        </Routes>
      </DataProvider></AuthProvider>
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { level: 1 }, { timeout: 4000 })
  await screen.findByTestId('ready', {}, { timeout: 4000 })
  return me
}
const stored = async (id: string) => (await backend.data(id).load()).settings
const card = (name: string) => within(screen.getByRole('region', { name }))
/** The button that shows the country code now chosen, and opens the list of codes. */
const codeButton = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: /^Country code/ })
/** Opens the list of codes and picks one. The list is drawn over the page, outside the dialog. */
async function pickCode(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, dial: string) {
  await user.click(codeButton(dialog))
  await user.click(await screen.findByRole('option', { name: `+${dial}` }))
}

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('the page', () => {
  it('is the profile header, one way in to ORA, then Notifications, and the account card last', async () => {
    await open()
    expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual(['Personal information', 'Taskflo AI (ORA)', 'Notifications', 'Account'])
    expect(card('Taskflo AI (ORA)').getByRole('link', { name: /ORA settings/ })).toHaveAttribute('href', '/app/settings/ora/voice')
  })

  it('has no Policies and guide card: the guide and the policies are in the footer of the public pages', async () => {
    await open()
    expect(screen.queryByRole('region', { name: 'Policies and guide' })).not.toBeInTheDocument()
    expect(screen.queryByText('Policies and guide')).not.toBeInTheDocument()
    for (const to of ['/guide', '/privacy', '/security', '/terms']) expect(document.querySelector(`a[href="${to}"]`)).toBeNull()
  })

  it('has nothing of what was taken out: no work numbers, no connections, no preferences, appearance, or privacy and security', async () => {
    await open()
    for (const gone of [
      /Completion rate/, /Open tasks/, /Calendar sync/, /Bookings/, /Connections/, /Theme colour/, /Light or dark/, /Reduce motion/, /^Clock$/, /Date order/,
      /Time zone/, /Two-factor/, /Active sessions/, /Connected devices/, /Log out other devices/,
    ]) expect(screen.queryByText(gone)).not.toBeInTheDocument()
    for (const name of ['Preferences', 'Appearance', 'Privacy & security']) expect(screen.queryByRole('region', { name })).not.toBeInTheDocument()
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
  })
})

describe('Personal information', () => {
  it('shows the picture, full name, username, email address and phone number', async () => {
    const me = await open()
    await backend.data(me.id).saveSettings({ username: 'sandra', phone: '+234 803 555 0123' })
    cleanup()
    render(<MemoryRouter><AuthProvider><DataProvider><Ready /><SettingsPage /></DataProvider></AuthProvider></MemoryRouter>)
    const info = await screen.findByRole('region', { name: 'Personal information' })
    await waitFor(() => expect(within(info).getByText('sandra')).toBeInTheDocument())
    expect(within(info).getByRole('heading', { name: 'Demo user' })).toBeInTheDocument()
    expect(within(info).getByText(DEMO_EMAIL)).toBeInTheDocument()
    expect(within(info).getByText('+234 8035550123')).toBeInTheDocument() // with its country code
    expect(within(info).getByText(/Member since/)).toBeInTheDocument()
    expect(within(info).getByRole('button', { name: 'Add profile picture' })).toBeInTheDocument()
  })

  it('saves the full name and username at once, and the phone number once the code emailed to the account has confirmed it', async () => {
    const user = userEvent.setup()
    const me = await open()
    await user.click(screen.getByRole('button', { name: 'Edit profile' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit profile' })
    const name = within(dialog).getByLabelText('Full name')
    await user.clear(name)
    await user.type(name, 'Sandra Moyo')
    await user.type(within(dialog).getByLabelText('Username'), 'Sandra_M')
    await pickCode(user, dialog, '234')
    await user.type(within(dialog).getByLabelText('Phone number'), '0813 245 2315')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('heading', { name: 'Sandra Moyo' })).toBeInTheDocument()
    const first = await stored(me.id)
    expect(first).toMatchObject({ display_name: 'Sandra Moyo', username: 'sandra_m' }) // capitals lowered
    expect(first.phone).toBeUndefined() // not saved yet: it waits for its code
    expect(screen.queryByRole('dialog', { name: 'Edit profile' })).not.toBeInTheDocument()

    const confirm = await screen.findByRole('dialog', { name: 'Confirm your phone number' })
    expect(confirm).toHaveTextContent(DEMO_EMAIL) // the code goes to the account's own address
    expect(confirm).toHaveTextContent('+234 8132452315') // the 0 that starts a number dialled at home is not part of it abroad
    const code = (await within(confirm).findByText(/Your code is/)).textContent!.match(/\d{6}/)![0] // demo mode shows it, as at sign-up
    expect(code).toBe(peekPhoneCode(me.id))
    await user.type(within(confirm).getByLabelText('6-digit code'), code)
    expect(await screen.findByText('Phone number confirmed and saved')).toBeInTheDocument()
    expect((await stored(me.id)).phone).toBe('+2348132452315')
    expect(screen.queryByRole('dialog', { name: 'Confirm your phone number' })).not.toBeInTheDocument()
    expect(screen.getByText('+234 8132452315')).toBeInTheDocument()
    expect(screen.getByText('sandra_m')).toBeInTheDocument()
  })

  it('saves no number on a wrong code, says so, and lets the right one through; Cancel saves nothing', async () => {
    const user = userEvent.setup()
    const me = await open()
    const addNumber = async () => {
      await user.click(screen.getByRole('button', { name: 'Edit profile' }))
      const dialog = screen.getByRole('dialog', { name: 'Edit profile' })
      await pickCode(user, dialog, '44')
      await user.type(within(dialog).getByLabelText('Phone number'), '07700 900123')
      await user.click(within(dialog).getByRole('button', { name: 'Save' }))
      return screen.findByRole('dialog', { name: 'Confirm your phone number' })
    }
    let confirm = await addNumber()
    const code = (await within(confirm).findByText(/Your code is/)).textContent!.match(/\d{6}/)![0]
    const wrong = code === '000000' ? '111111' : '000000'
    await user.type(within(confirm).getByLabelText('6-digit code'), wrong)
    expect(await within(confirm).findByText('That code is not right. Check it and try again')).toBeInTheDocument()
    expect((await stored(me.id)).phone).toBeUndefined()
    await waitFor(() => expect(within(confirm).getByLabelText('6-digit code')).toHaveValue('')) // the digits clear for another go
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog', { name: 'Confirm your phone number' })).not.toBeInTheDocument()
    expect((await stored(me.id)).phone).toBeUndefined() // closed without the code: nothing saved
    expect(screen.queryByText('+44 7700900123')).not.toBeInTheDocument()

    confirm = await addNumber() // asks again, with a new code
    const again = (await within(confirm).findByText(/Your code is/)).textContent!.match(/\d{6}/)![0]
    await user.type(within(confirm).getByLabelText('6-digit code'), again)
    expect(await screen.findByText('Phone number confirmed and saved')).toBeInTheDocument()
    expect((await stored(me.id)).phone).toBe('+447700900123')
  })

  it('picks the country by itself from a number typed or pasted with its code, and shows a saved number as its country and the rest', async () => {
    const user = userEvent.setup()
    const me = await open()
    await backend.data(me.id).saveSettings({ phone: '+2348035550123' })
    cleanup()
    render(<MemoryRouter><AuthProvider><DataProvider><Ready /><SettingsPage /></DataProvider></AuthProvider></MemoryRouter>)
    await screen.findByText('+234 8035550123')
    await user.click(screen.getByRole('button', { name: 'Edit profile' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit profile' })
    expect(codeButton(dialog)).toHaveTextContent('+234')
    expect(within(dialog).getByLabelText('Phone number')).toHaveValue('8035550123')
    const box = within(dialog).getByLabelText('Phone number')
    await user.clear(box)
    await user.type(box, '+44 7700 900123')
    expect(codeButton(dialog)).toHaveTextContent('+44')
    expect(box).toHaveValue('7700 900123') // the code has gone into the list, the rest stays as typed
  })

  it('lists country codes only, each once and from the lowest up, with no country names', async () => {
    const user = userEvent.setup()
    await open()
    await user.click(screen.getByRole('button', { name: 'Edit profile' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit profile' })
    expect(codeButton(dialog)).toHaveTextContent(/^\+\d+$/) // closed, it is just the code
    expect(within(dialog).queryByRole('combobox')).not.toBeInTheDocument() // not the browser's own list
    await user.click(codeButton(dialog))
    const options = within(await screen.findByRole('listbox', { name: 'Country code' })).getAllByRole('option')
    const codes = options.map((o) => o.textContent!)
    for (const c of codes) expect(c).toMatch(/^\+\d{1,4}$/)
    expect(new Set(codes).size).toBe(codes.length) // +1 is one row, not two
    expect(codes.map((c) => Number(c.slice(1)))).toEqual([...codes.map((c) => Number(c.slice(1)))].sort((a, b) => a - b))
    expect(codes).toContain('+234')
    expect(screen.queryByText(/Nigeria|United States|Singapore/)).not.toBeInTheDocument()
    expect(options.filter((o) => o.getAttribute('aria-selected') === 'true').map((o) => o.textContent)).toEqual([codeButton(dialog).textContent]) // the chosen code is marked
  })

  it('picks a code with the keyboard: digits go to the code that starts with them, Enter picks, and Escape closes only the list', async () => {
    const user = userEvent.setup()
    await open()
    await user.click(screen.getByRole('button', { name: 'Edit profile' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit profile' })
    codeButton(dialog).focus()
    await user.keyboard('{ArrowDown}')
    const list = await screen.findByRole('listbox', { name: 'Country code' })
    expect(list).toHaveFocus()
    await user.keyboard('234')
    expect(list.querySelector('[data-active="true"]')).toHaveTextContent('+234')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Edit profile' })).toBeInTheDocument() // the dialog stays
    expect(codeButton(dialog)).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    await user.keyboard('234{Enter}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(codeButton(dialog)).toHaveTextContent('+234')
  })

  it('closes the list of codes when something else is pressed, with the code unchanged', async () => {
    const user = userEvent.setup()
    await open()
    await user.click(screen.getByRole('button', { name: 'Edit profile' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit profile' })
    const before = codeButton(dialog).textContent
    await user.click(codeButton(dialog))
    expect(await screen.findByRole('listbox')).toBeInTheDocument()
    await user.click(within(dialog).getByLabelText('Full name'))
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(codeButton(dialog)).toHaveTextContent(before!)
  })

  it('does not ask for a code when the number is not changed, including an old one saved with no country code', async () => {
    const user = userEvent.setup()
    const me = await open()
    await backend.data(me.id).saveSettings({ phone: '08132452315' }) // as people could write it before country codes
    cleanup()
    render(<MemoryRouter><AuthProvider><DataProvider><Ready /><SettingsPage /></DataProvider></AuthProvider></MemoryRouter>)
    await screen.findByText('08132452315')
    await user.click(screen.getByRole('button', { name: 'Edit profile' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit profile' })
    const name = within(dialog).getByLabelText('Full name')
    await user.clear(name)
    await user.type(name, 'Sandra Moyo')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('heading', { name: 'Sandra Moyo' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Confirm your phone number' })).not.toBeInTheDocument()
    expect((await stored(me.id)).phone).toBe('08132452315') // untouched
  })

  it('refuses a bad username or phone number with the reason, and saves nothing', async () => {
    const user = userEvent.setup()
    const me = await open()
    await user.click(screen.getByRole('button', { name: 'Edit profile' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit profile' })
    await user.type(within(dialog).getByLabelText('Username'), 'no spaces')
    await user.type(within(dialog).getByLabelText('Phone number'), 'call me')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText('Use only letters, numbers and underscores')).toBeInTheDocument()
    expect(within(dialog).getByText('Use only digits, spaces and - ( ) .')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Confirm your phone number' })).not.toBeInTheDocument()
    expect((await stored(me.id)).username).toBeUndefined()
    expect((await stored(me.id)).phone).toBeUndefined()
    expect(screen.getByRole('dialog', { name: 'Edit profile' })).toBeInTheDocument() // still open, to be fixed
  })

  it('says when a username is taken by another account, and keeps what was saved', async () => {
    const user = userEvent.setup()
    const me = await open({
      setup: async () => {
        const sam = await makeSam()
        await backend.data(sam.id).saveSettings({ username: 'taken' })
        await backend.auth.logout()
      },
    })
    await user.click(screen.getByRole('button', { name: 'Edit profile' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit profile' })
    await user.type(within(dialog).getByLabelText('Username'), 'Taken')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText('That username is taken')).toBeInTheDocument()
    expect((await stored(me.id)).username).toBeUndefined()
  })

  it('removes the username and the phone number when their fields are emptied', async () => {
    const user = userEvent.setup()
    const me = await open({ setup: async () => undefined })
    await backend.data(me.id).saveSettings({ username: 'sandra', phone: '+2348035550123' })
    cleanup()
    render(<MemoryRouter><AuthProvider><DataProvider><Ready /><SettingsPage /></DataProvider></AuthProvider></MemoryRouter>)
    await screen.findByText('sandra')
    await user.click(screen.getByRole('button', { name: 'Edit profile' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit profile' })
    await user.clear(within(dialog).getByLabelText('Username'))
    await user.clear(within(dialog).getByLabelText('Phone number'))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(async () => expect(await stored(me.id)).toMatchObject({ username: null, phone: null })) // taking a number away needs no code
    expect(screen.queryByText('sandra')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Confirm your phone number' })).not.toBeInTheDocument()
  })

  it('keeps a profile picture until another is picked, and says why a picture was refused', async () => {
    const user = userEvent.setup({ applyAccept: false })
    const me = await open()
    await user.upload(screen.getByLabelText('Choose a profile picture'), new File(['x'], 'me.png', { type: 'image/png' }))
    expect(await screen.findByRole('button', { name: 'Change profile picture' })).toBeInTheDocument()
    expect((await stored(me.id)).avatar_url).toBe(PICTURE)
    expect(screen.getByText('Profile picture updated')).toBeInTheDocument()

    refuse = true
    await user.upload(screen.getByLabelText('Choose a profile picture'), new File(['x'], 'bad.txt', { type: 'text/plain' }))
    expect(await screen.findByText('Choose a PNG, JPG, WebP or GIF picture')).toBeInTheDocument()
    expect((await stored(me.id)).avatar_url).toBe(PICTURE) // the saved one is left alone

    await user.click(screen.getByRole('button', { name: 'Edit profile' })) // there is no way to remove it, only to change it
    expect(within(screen.getByRole('dialog', { name: 'Edit profile' })).queryByRole('button', { name: /Remove/ })).not.toBeInTheDocument()
  })

  it('has everything on the profile card in one column, centred on a phone and on a desktop: the picture, the name, the details and the Edit profile button', async () => {
    await open()
    const profile = within(screen.getByRole('region', { name: 'Personal information' }))
    const name = profile.getByRole('heading', { level: 1 })
    const column = name.closest('.items-center.text-center') as HTMLElement
    expect(column).not.toBeNull() // one column, its contents centred
    expect(column).toHaveClass('flex-col')
    expect(column).toContainElement(profile.getByRole('button', { name: /profile picture/ })) // the picture's own button is on the picture
    expect(column).toContainElement(profile.getByRole('button', { name: 'Edit profile' }))
    expect(profile.getByText(DEMO_EMAIL).closest('p')).toHaveClass('justify-center') // and the details line is centred when it wraps
    expect(column.className).not.toMatch(/justify-between/) // not the old left and right halves
    expect(column.className).not.toMatch(/items-start|text-left/) // centred on a phone, and not moved to the left on a desktop
    expect(column.className).not.toMatch(/lg:flex-row/) // one column, not a row
    expect(profile.getByText(DEMO_EMAIL).closest('p')!.className).not.toMatch(/justify-start/)
  })

  it('draws the picture 96px on a phone and 141px on a desktop, 0.7 times the 201px it was', async () => {
    const size = () => {
      const circle = screen.getByRole('button', { name: /profile picture/ }).parentElement as HTMLElement
      return (circle.firstElementChild as HTMLElement).style.width
    }
    await open()
    expect(size()).toBe('96px') // no matchMedia here: a phone
    cleanup()
    Object.defineProperty(window, 'matchMedia', {
      configurable: true, writable: true,
      value: (query: string) => ({ matches: query === '(min-width: 1024px)', media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false }),
    })
    try {
      render(<MemoryRouter><AuthProvider><DataProvider><Ready /><SettingsPage /></DataProvider></AuthProvider></MemoryRouter>)
      await screen.findByRole('region', { name: 'Personal information' })
      await waitFor(() => expect(size()).toBe('141px'))
    } finally { delete (window as { matchMedia?: unknown }).matchMedia }
  })

  it('has only a pencil for Change cover, with its name for a screen reader and the tooltip', async () => {
    await open()
    const button = screen.getByRole('button', { name: 'Change cover' })
    expect(button).toHaveTextContent('') // no words
    expect(button).toHaveAttribute('title', 'Change cover')
    expect(button.querySelector('svg')).toHaveClass('pixel-pencil')
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('draws the tick beside the country code in use when the list opens, like every plain tick', async () => {
    const user = userEvent.setup()
    await open()
    await user.click(screen.getByRole('button', { name: 'Edit profile' }))
    await user.click(codeButton(screen.getByRole('dialog', { name: 'Edit profile' })))
    const chosen = (await screen.findAllByRole('option', { selected: true }))[0]!
    expect(chosen.querySelector('svg')).toHaveClass('pixel-check', 'tick-draw')
  })

  describe('sharing the profile', () => {
    const setNav = (key: 'share' | 'clipboard', value: unknown) => Object.defineProperty(navigator, key, { value, configurable: true })
    afterEach(() => { delete (navigator as unknown as Record<string, unknown>).share; delete (navigator as unknown as Record<string, unknown>).clipboard })
    /** The page for a person with a username, a bio and a phone number, which must never go out. */
    async function openSandra() {
      const me = await open()
      await backend.data(me.id).saveSettings({ username: 'sandra', bio: 'I plan my week on Sunday.', phone: '+2348035550123' })
      cleanup()
      render(<MemoryRouter><AuthProvider><DataProvider><Ready /><SettingsPage /></DataProvider></AuthProvider></MemoryRouter>)
      await screen.findByText('sandra')
    }

    it('is a round icon beside the pencil on the cover, with its name for a screen reader and the tooltip', async () => {
      await open()
      const share = screen.getByRole('button', { name: 'Share profile' })
      expect(share).toHaveTextContent('') // no words
      expect(share).toHaveAttribute('title', 'Share profile')
      expect(share.querySelector('svg')).toHaveClass('pixel-share')
      expect(share.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
      expect(share.nextElementSibling).toBe(screen.getByRole('button', { name: 'Change cover' }))
    })

    it('opens the share sheet of the browser with the name, username, bio and the link to Taskflo, and never the email address or the phone number', async () => {
      const user = userEvent.setup()
      const share = vi.fn(async (_data: ShareData) => undefined)
      await openSandra()
      setNav('share', share)
      await user.click(screen.getByRole('button', { name: 'Share profile' }))
      expect(share).toHaveBeenCalledTimes(1)
      const data = share.mock.calls[0]![0]
      expect(data.title).toBe('Demo user on Taskflo')
      expect(data.text).toBe('Demo user (@sandra) on Taskflo\nI plan my week on Sunday.')
      expect(data.url).toBe(`${window.location.origin}/`)
      expect(JSON.stringify(data)).not.toContain(DEMO_EMAIL)
      expect(JSON.stringify(data)).not.toContain('803')
      expect(screen.queryByRole('status')).not.toBeInTheDocument() // the sheet is its own answer
    })

    it('says nothing when the sheet is closed without choosing an app', async () => {
      const user = userEvent.setup()
      const writeText = vi.fn(async (_text: string) => undefined)
      await open()
      setNav('share', vi.fn(async () => { throw new DOMException('closed', 'AbortError') }))
      setNav('clipboard', { writeText })
      await user.click(screen.getByRole('button', { name: 'Share profile' }))
      expect(writeText).not.toHaveBeenCalled()
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })

    it('copies the profile, and says so, in a browser that has no share sheet', async () => {
      const user = userEvent.setup()
      await openSandra()
      const writeText = vi.fn(async (_text: string) => undefined)
      setNav('clipboard', { writeText })
      await user.click(screen.getByRole('button', { name: 'Share profile' }))
      expect(writeText).toHaveBeenCalledWith(`Demo user (@sandra) on Taskflo\nI plan my week on Sunday.\n${window.location.origin}/`)
      expect(await screen.findByRole('status')).toHaveTextContent('Profile copied. Paste it anywhere to share it.')
    })

    it('says so, and does not pretend, when the browser can neither share nor copy', async () => {
      const user = userEvent.setup()
      await open()
      setNav('clipboard', { writeText: vi.fn(async () => { throw new Error('denied') }) })
      await user.click(screen.getByRole('button', { name: 'Share profile' }))
      expect(await screen.findByRole('status')).toHaveTextContent('This browser could not share or copy the profile')
    })
  })

  it('lets the user choose one of eight gradient covers, with no solid colours, and keeps the choice', async () => {
    const user = userEvent.setup()
    const me = await open()
    await user.click(screen.getByRole('button', { name: 'Change cover' }))
    const dialog = screen.getByRole('dialog', { name: 'Choose a cover' })
    const covers = within(dialog).getAllByRole('button', { name: /cover$/ })
    expect(covers.map((c) => c.getAttribute('aria-label'))).toEqual(['Dawn cover', 'Ocean cover', 'Aurora cover', 'Sunset cover', 'Blossom cover', 'Meadow cover', 'Midnight cover', 'Ember cover'])
    expect(within(dialog).getByRole('group', { name: 'Gradients' })).toBeInTheDocument()
    expect(within(dialog).queryByText('Solid colours')).not.toBeInTheDocument()
    for (const gone of ['Blue', 'Graphite', 'Forest']) expect(within(dialog).queryByRole('button', { name: `${gone} cover` })).not.toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Dawn cover' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(dialog).getByRole('button', { name: 'Ember cover' }))
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Ember cover' })).toHaveAttribute('aria-pressed', 'true'))
    expect((await stored(me.id)).cover_style).toBe('ember')
  })

  it('changes the email after the password is checked, and says where it was applied', async () => {
    const user = userEvent.setup()
    const me = await open({ as: 'sam' })
    await user.click(screen.getByRole('button', { name: 'Edit profile' }))
    await user.click(within(screen.getByRole('dialog', { name: 'Edit profile' })).getByRole('button', { name: 'Change email' }))
    const dialog = screen.getByRole('dialog', { name: 'Change your email' })
    await user.type(within(dialog).getByLabelText('New email'), 'not-an-email')
    await user.click(within(dialog).getByRole('button', { name: 'Change email' }))
    expect(await within(dialog).findByText('Enter a valid email address')).toBeInTheDocument()
    expect(within(dialog).getByText('Enter your password')).toBeInTheDocument()

    await user.clear(within(dialog).getByLabelText('New email'))
    await user.type(within(dialog).getByLabelText('New email'), 'sam.new@example.com')
    await user.type(within(dialog).getByLabelText('Your password'), 'wrong-password')
    await user.click(within(dialog).getByRole('button', { name: 'Change email' }))
    expect(await within(dialog).findByText('Your password is incorrect')).toBeInTheDocument()
    expect((await backend.auth.getUser())?.email).toBe(SAM)

    await user.clear(within(dialog).getByLabelText('Your password'))
    await user.type(within(dialog).getByLabelText('Your password'), PASSWORD)
    await user.click(within(dialog).getByRole('button', { name: 'Change email' }))
    expect(await screen.findByText('Your email is now sam.new@example.com')).toBeInTheDocument()
    expect(await backend.auth.getUser()).toMatchObject({ id: me.id, email: 'sam.new@example.com' })
    expect(card('Personal information').getByText('sam.new@example.com')).toBeInTheDocument()
  })
})

describe('The account card, last on the page', () => {
  it('rejects a wrong current password, then changes it so only the new one signs in', async () => {
    const user = userEvent.setup()
    await open()
    await user.click(card('Account').getByRole('button', { name: 'Change' }))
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

  it('lets the person write a bio, shows it centred under the name, tidies it, and keeps it', async () => {
    const user = userEvent.setup()
    const me = await open()
    expect(screen.queryByTestId('bio')).not.toBeInTheDocument() // nothing under the name until there is one
    await user.click(screen.getByRole('button', { name: 'Edit profile' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit profile' })
    const box = within(dialog).getByLabelText('Bio') as HTMLTextAreaElement
    expect(box.tagName).toBe('TEXTAREA')
    expect(box).toHaveAttribute('maxlength', '160')
    expect(box).toHaveValue('')
    await user.type(box, '  Product designer in Lagos.{Enter}{Enter}   Tea first, then tasks.  ')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit profile' })).not.toBeInTheDocument())
    const text = 'Product designer in Lagos. Tea first, then tasks.'
    expect((await stored(me.id)).bio).toBe(text) // one paragraph, no stray spaces or line breaks
    const profile = within(screen.getByRole('region', { name: 'Personal information' }))
    const shown = profile.getByText(text)
    expect(shown.closest('.items-center.text-center')).not.toBeNull() // in the centred column
    const name = profile.getByRole('heading', { level: 1 })
    expect(name.compareDocumentPosition(shown) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy() // under the name
    expect(profile.getByText(DEMO_EMAIL).compareDocumentPosition(shown) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy() // and above the email line
  })

  it('opens the edit box with the saved bio, and emptying it takes the bio away', async () => {
    const user = userEvent.setup()
    const me = await open()
    await user.click(screen.getByRole('button', { name: 'Edit profile' }))
    await user.type(within(screen.getByRole('dialog', { name: 'Edit profile' })).getByLabelText('Bio'), 'Here to get things done')
    await user.click(within(screen.getByRole('dialog', { name: 'Edit profile' })).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit profile' })).not.toBeInTheDocument())
    expect(screen.getByText('Here to get things done')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Edit profile' }))
    const box = within(screen.getByRole('dialog', { name: 'Edit profile' })).getByLabelText('Bio')
    expect(box).toHaveValue('Here to get things done')
    await user.clear(box)
    await user.click(within(screen.getByRole('dialog', { name: 'Edit profile' })).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit profile' })).not.toBeInTheDocument())
    expect(screen.queryByText('Here to get things done')).not.toBeInTheDocument()
    expect((await stored(me.id)).bio).toBeNull() // an empty bio is none, not an empty string
  })

  it('stops a bio at 160 characters, and Cancel keeps what was saved', async () => {
    const user = userEvent.setup()
    const me = await open()
    await user.click(screen.getByRole('button', { name: 'Edit profile' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit profile' })
    const box = within(dialog).getByLabelText('Bio') as HTMLTextAreaElement
    await user.click(box)
    await user.paste('x'.repeat(200))
    expect(box.value).toHaveLength(160) // no more goes in
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect((await stored(me.id)).bio ?? null).toBeNull() // nothing was saved
    await user.click(screen.getByRole('button', { name: 'Edit profile' }))
    expect(within(screen.getByRole('dialog', { name: 'Edit profile' })).getByLabelText('Bio')).toHaveValue('') // and the box starts again from what is saved
  })

  it('has the Delete beside Delete account as red words, with no box round them', async () => {
    await open()
    const del = card('Account').getByRole('button', { name: 'Delete' })
    expect(del).toHaveClass('text-danger')
    expect(del.className).not.toMatch(/bg-danger|bg-red|border/) // no filled box
  })

  it('has the password row and delete account, with no heading, no Log out and no account type', async () => {
    await open()
    const account = card('Account')
    expect(account.getAllByRole('listitem').map((li) => li.querySelector('p')?.textContent)).toEqual(['Password', 'Delete account'])
    expect(account.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
    expect(account.queryByRole('heading')).not.toBeInTheDocument()
    expect(account.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument() // Log out is in the menu on the avatar
    expect(account.queryByText('Account type')).not.toBeInTheDocument()
    expect(screen.queryByText('Account settings')).not.toBeInTheDocument()
  })

  it('deletes the account only with the right password, then goes to the home page; a missing or wrong password deletes nothing and says so', async () => {
    const user = userEvent.setup()
    await open({ as: 'sam' })
    const account = card('Account')
    await user.click(account.getByRole('button', { name: 'Delete' }))
    expect(account.getByText(/permanently deletes your account and everything in it/)).toBeInTheDocument()
    await user.click(account.getByRole('button', { name: 'Delete account' }))
    expect(await account.findByText('Enter your password')).toBeInTheDocument()
    await user.type(account.getByLabelText('Password'), 'wrong-password-1')
    await user.click(account.getByRole('button', { name: 'Delete account' }))
    expect(await account.findByText('Your password is incorrect')).toBeInTheDocument()
    expect(await backend.auth.getUser()).not.toBeNull() // still there
    await user.clear(account.getByLabelText('Password'))
    await user.type(account.getByLabelText('Password'), PASSWORD)
    await user.click(account.getByRole('button', { name: 'Delete account' }))
    expect(await screen.findByText('The home page')).toBeInTheDocument()
    expect(await backend.auth.getUser()).toBeNull()
    await expect(backend.auth.login(SAM, PASSWORD)).rejects.toThrow('Email or password is incorrect') // the account is gone
  })

  it('closes the delete form on Cancel, with nothing deleted and the password forgotten', async () => {
    const user = userEvent.setup()
    await open({ as: 'sam' })
    const account = card('Account')
    await user.click(account.getByRole('button', { name: 'Delete' }))
    await user.type(account.getByLabelText('Password'), PASSWORD)
    await user.click(account.getByRole('button', { name: 'Cancel' }))
    expect(account.queryByLabelText('Password')).not.toBeInTheDocument()
    expect(account.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
    await user.click(account.getByRole('button', { name: 'Delete' }))
    expect(account.getByLabelText('Password')).toHaveValue('')
    expect(await backend.auth.getUser()).not.toBeNull()
  })
})

describe('Notifications', () => {
  /** A browser that supports notifications, and answers the permission question as told. */
  function browser(answer: NotificationPermission) {
    const ask = vi.fn(async () => answer)
    vi.stubGlobal('Notification', Object.assign(function Notification() {}, { permission: 'default' as NotificationPermission, requestPermission: ask }))
    return ask
  }

  beforeEach(() => {
    pushLib.ensurePush.mockReset().mockResolvedValue(undefined)
    pushLib.forgetPush.mockReset().mockResolvedValue(undefined)
    pushLib.supported = true
  })

  /** The page, with the Notifications card opened by its arrow (it starts shut). */
  async function openNotifications() {
    const me = await open()
    await userEvent.click(await screen.findByRole('button', { name: 'Open Notifications' }))
    return me
  }

  it('starts shut as its heading and an arrow at the top right, which opens it in full and shuts it again', async () => {
    browser('granted')
    const user = userEvent.setup()
    await open()
    const notifications = card('Notifications')
    expect(notifications.getByRole('heading', { name: 'Notifications' })).toBeInTheDocument()
    expect(notifications.queryByRole('switch')).not.toBeInTheDocument() // nothing of it is drawn while it is shut
    const arrow = notifications.getByRole('button', { name: 'Open Notifications' })
    expect(arrow).toHaveAttribute('aria-expanded', 'false')
    expect(arrow.parentElement).toHaveClass('justify-between') // at the far end of the heading's line
    expect(arrow.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    await user.click(arrow)
    expect(arrow).toHaveAttribute('aria-expanded', 'true')
    expect(arrow).toHaveAccessibleName('Close Notifications')
    expect(notifications.getAllByRole('switch')).toHaveLength(3)
    expect(document.getElementById(arrow.getAttribute('aria-controls')!)).toContainElement(notifications.getAllByRole('switch')[0]!)
    await user.click(arrow)
    expect(arrow).toHaveAttribute('aria-expanded', 'false')
    expect(notifications.queryByRole('switch')).not.toBeInTheDocument()
    expect(card('Personal information').queryByRole('button', { name: /^(Open|Close) / })).not.toBeInTheDocument() // only this card has an arrow
  })

  it('has the three switches in order, and nothing marked as not available', async () => {
    browser('granted')
    await openNotifications()
    const notifications = card('Notifications')
    expect(notifications.getAllByRole('switch').map((s) => s.getAttribute('aria-label'))).toEqual(['Email notifications', 'Push notifications', 'Task reminders'])
    expect(notifications.queryByText(/not available/i)).not.toBeInTheDocument()
    expect(notifications.queryByText(/shows notifications|tell me when|a dot on|emails you/i)).not.toBeInTheDocument() // no secondary text under any of them
  })

  it('cannot turn email on in demo mode, which has no server to send it, and says so', async () => {
    browser('granted')
    await openNotifications()
    expect(screen.getByRole('switch', { name: 'Email notifications' })).toBeDisabled()
    expect(screen.getByRole('switch', { name: 'Email notifications' })).not.toBeChecked()
    expect(screen.getByRole('switch', { name: 'Email notifications' }).closest('span[title]')).toHaveAttribute('title', 'Emails are sent by the online version of Taskflo. Demo mode sends none.')
  })

  describe('online', () => {
    afterEach(() => { (backend as { mode: string }).mode = 'demo' })
    const online = (ready: boolean) => {
      browser('granted');
      (backend as { mode: string }).mode = 'supabase'
      return vi.spyOn(backend.notify, 'emailReady').mockResolvedValue(ready)
    }

    it('turns email on when the server can send it, saves that with the account, and turns it off without asking the server', async () => {
      const user = userEvent.setup()
      const ready = online(true)
      const me = await openNotifications()
      await user.click(screen.getByRole('switch', { name: 'Email notifications' }))
      await waitFor(async () => expect((await stored(me.id)).preferences).toEqual({ emailNotify: true }))
      expect(ready).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('switch', { name: 'Email notifications' })).toBeChecked()
      await user.click(screen.getByRole('switch', { name: 'Email notifications' }))
      await waitFor(async () => expect((await stored(me.id)).preferences).toEqual({ emailNotify: false }))
      expect(ready).toHaveBeenCalledTimes(1) // turning it off needs nothing from the server
    })

    it('subscribes this browser to the server\'s notifications when push is turned on, so reminders arrive with Taskflo closed, and lets go of it when it is turned off', async () => {
      const user = userEvent.setup()
      online(true)
      vi.spyOn(backend.notify, 'pushKey').mockResolvedValue('server-key')
      const me = await openNotifications()
      await user.click(screen.getByRole('switch', { name: 'Push notifications' }))
      await waitFor(async () => expect((await stored(me.id)).browser_notifications).toBe(true))
      expect(pushLib.ensurePush).toHaveBeenCalledWith('server-key')
      await user.click(screen.getByRole('switch', { name: 'Push notifications' }))
      await waitFor(async () => expect((await stored(me.id)).browser_notifications).toBe(false))
      expect(pushLib.forgetPush).toHaveBeenCalledTimes(1)
    })

    it('stays on, and says what will and will not happen, when this browser would not set up notifications for when Taskflo is closed', async () => {
      const user = userEvent.setup()
      online(true)
      vi.spyOn(backend.notify, 'pushKey').mockResolvedValue('server-key')
      pushLib.ensurePush.mockRejectedValue(new Error('push service error'))
      const me = await openNotifications()
      await user.click(screen.getByRole('switch', { name: 'Push notifications' }))
      expect(await screen.findByText('Reminders will show while Taskflo is open, but this browser would not set up notifications for when it is closed.')).toBeInTheDocument()
      expect((await stored(me.id)).browser_notifications).toBe(true) // they do show while the page is open, so it is on
    })

    it('does not set up notifications for when Taskflo is closed when the server has no key for them, or when this browser cannot', async () => {
      const user = userEvent.setup()
      online(true)
      const key = vi.spyOn(backend.notify, 'pushKey').mockResolvedValue(null)
      const me = await openNotifications()
      await user.click(screen.getByRole('switch', { name: 'Push notifications' }))
      await waitFor(async () => expect((await stored(me.id)).browser_notifications).toBe(true))
      expect(pushLib.ensurePush).not.toHaveBeenCalled()
      expect(screen.queryByText(/would not set up/)).not.toBeInTheDocument() // nothing to complain about: they show while it is open
      await user.click(screen.getByRole('switch', { name: 'Push notifications' }))
      await waitFor(async () => expect((await stored(me.id)).browser_notifications).toBe(false))
      key.mockResolvedValue('server-key')
      pushLib.supported = false
      await user.click(screen.getByRole('switch', { name: 'Push notifications' }))
      expect(await screen.findByText(/would not set up notifications/)).toBeInTheDocument()
      expect(pushLib.ensurePush).not.toHaveBeenCalled()
    })

    it('does not ask the server, or the browser for permission, when push is turned off', async () => {
      const user = userEvent.setup()
      const ask = browser('granted')
      ;(backend as { mode: string }).mode = 'supabase'
      const key = vi.spyOn(backend.notify, 'pushKey').mockResolvedValue('server-key')
      const me = await openNotifications()
      await user.click(screen.getByRole('switch', { name: 'Push notifications' }))
      await waitFor(async () => expect((await stored(me.id)).browser_notifications).toBe(true))
      ask.mockClear(); key.mockClear()
      await user.click(screen.getByRole('switch', { name: 'Push notifications' }))
      await waitFor(async () => expect((await stored(me.id)).browser_notifications).toBe(false))
      expect(ask).not.toHaveBeenCalled()
      expect(key).not.toHaveBeenCalled()
    })

    it('does not leave what the email switch said on the screen once another switch has worked', async () => {
      const user = userEvent.setup()
      online(false)
      await openNotifications()
      await user.click(screen.getByRole('switch', { name: 'Email notifications' }))
      expect(await screen.findByText(/Email reminders are not set up on this server yet/)).toBeInTheDocument()
      await user.click(screen.getByRole('switch', { name: 'Task reminders' }))
      await waitFor(() => expect(screen.queryByText(/Email reminders are not set up on this server yet/)).not.toBeInTheDocument())
      await user.click(screen.getByRole('switch', { name: 'Push notifications' }))
      await waitFor(() => expect(screen.getByRole('switch', { name: 'Push notifications' })).toBeChecked())
      expect(screen.queryByText(/not set up/)).not.toBeInTheDocument()
    })

    it('stays off, and says why, when the server cannot send email yet: it is never on for something that would not happen', async () => {
      const user = userEvent.setup()
      online(false)
      const me = await openNotifications()
      await user.click(screen.getByRole('switch', { name: 'Email notifications' }))
      expect(await screen.findByText('Email reminders are not set up on this server yet, so nothing would be sent. Nothing was changed.')).toBeInTheDocument()
      expect(screen.getByRole('switch', { name: 'Email notifications' })).not.toBeChecked()
      expect((await stored(me.id)).preferences).toBeUndefined()
    })
  })

  it('turns push notifications on only once the browser has allowed them, and off again', async () => {
    const user = userEvent.setup()
    const ask = browser('granted')
    const me = await openNotifications()
    await user.click(screen.getByRole('switch', { name: 'Push notifications' }))
    await waitFor(async () => expect((await stored(me.id)).browser_notifications).toBe(true))
    expect(ask).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('switch', { name: 'Push notifications' }))
    await waitFor(async () => expect((await stored(me.id)).browser_notifications).toBe(false))
  })

  it('keeps task reminders on until they are turned off, with the account', async () => {
    const user = userEvent.setup()
    browser('granted')
    const me = await openNotifications()
    expect(screen.getByRole('switch', { name: 'Task reminders' })).toBeChecked()
    await user.click(screen.getByRole('switch', { name: 'Task reminders' }))
    await waitFor(async () => expect((await stored(me.id)).preferences).toEqual({ reminderNotify: false }))
    expect(screen.getByRole('switch', { name: 'Task reminders' })).not.toBeChecked()
  })

  it('stays off, and says why, when the browser refuses', async () => {
    const user = userEvent.setup()
    browser('denied')
    const me = await openNotifications()
    await user.click(screen.getByRole('switch', { name: 'Push notifications' }))
    expect(await screen.findByText(/Permission was not granted/)).toBeInTheDocument()
    expect((await stored(me.id)).browser_notifications).toBe(false)
  })

  it('cannot be turned on in a browser without notifications, and says so', async () => {
    vi.stubGlobal('Notification', undefined)
    await openNotifications()
    expect(screen.getByRole('switch', { name: 'Push notifications' })).toBeDisabled()
    expect(screen.getByRole('switch', { name: 'Push notifications' }).closest('span[title]')).toHaveAttribute('title', 'This browser does not support notifications.')
  })

  it('has no switch for ORA notifications: ORA makes changes as soon as it is asked, so nothing waits to be called out', async () => {
    browser('granted')
    await openNotifications()
    expect(screen.queryByRole('switch', { name: 'Taskflo AI (ORA) notifications' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('switch').map((s) => s.getAttribute('aria-label') ?? s.textContent)).not.toContain('Taskflo AI (ORA) notifications')
  })
})
