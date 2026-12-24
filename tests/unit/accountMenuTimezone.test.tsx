import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { AccountMenu } from '../../src/components/layout/AccountMenu'
import { activeZone, setTimeZone } from '../../src/lib/dates'
import { normalisePreferences } from '../../src/lib/preferences'
import { deviceZone, zoneOptions } from '../../src/lib/timezones'
import { backend, ServiceError } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'

const assistant = vi.hoisted(() => ({ open: vi.fn(), close: vi.fn(), isOpen: false }))
vi.mock('../../src/features/ai-assistant/AssistantProvider', () => ({ useAssistantUi: () => assistant }))

async function show(setup?: (userId: string) => Promise<unknown>) {
  localStorage.clear()
  const me = await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
  await setup?.(me.id)
  render(
    <MemoryRouter initialEntries={['/app']}>
      <AuthProvider><DataProvider><AccountMenu /></DataProvider></AuthProvider>
    </MemoryRouter>,
  )
  return me
}

const saved = async (id: string) => normalisePreferences((await backend.data(id).load()).settings.preferences)
/** Lets time pass inside act, so the menu's own timers are allowed to fire. */
const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })

/** Opens the account menu and rests the pointer on the Timezone row, which opens the list beside it. */
async function openList(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Your account' }))
  const menu = screen.getByRole('menu', { name: 'Your account' })
  const row = within(menu).getByRole('menuitem', { name: /^Timezone/ })
  await user.hover(row)
  const list = await screen.findByRole('listbox', { name: 'Timezone' })
  return { menu, row, list }
}

afterEach(() => { cleanup(); setTimeZone(''); assistant.open.mockClear() })

describe('the ORA row in the account menu', () => {
  it('opens the chat, and closes the menu, instead of going to a page', async () => {
    const user = userEvent.setup()
    await show()
    await user.click(await screen.findByRole('button', { name: 'Your account' }))
    const row = within(screen.getByRole('menu', { name: 'Your account' })).getByRole('menuitem', { name: 'ORA' })
    expect(row.tagName).toBe('BUTTON') // not a link to somewhere else
    await user.click(row)
    expect(assistant.open).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu', { name: 'Your account' })).not.toBeInTheDocument()
  })
})

describe('the Timezone row in the account menu', () => {
  it('sits just before Log out, and says what is in use: Auto and the device\'s own zone', async () => {
    const user = userEvent.setup()
    await show()
    await user.click(await screen.findByRole('button', { name: 'Your account' }))
    const items = within(screen.getByRole('menu')).getAllByRole('menuitem')
    expect(items.map((i) => i.textContent)).toEqual(['My profile', 'ORA', 'Return to web', `TimezoneAuto (${deviceZone()})`, 'Log out'])
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument() // closed until the pointer rests on it
  })

  it('opens a list beside the card when the pointer rests on the row: a search box, "Auto detect" first, then the zones west to east', async () => {
    const user = userEvent.setup()
    await show()
    const { list } = await openList(user)
    expect(screen.getByRole('combobox', { name: 'Search timezone' })).toHaveAttribute('placeholder', 'Search timezone...')
    const options = within(list).getAllByRole('option')
    expect(options[0]).toHaveTextContent(`Auto detect${deviceZone()}`)
    expect(options[0]).toHaveAttribute('aria-selected', 'true') // nothing chosen yet, so Auto is what is in use
    const labels = options.slice(1).map((o) => o.textContent)
    expect(labels).toEqual(zoneOptions().map((z) => z.label))
    expect(labels).toContain('(UTC+00:00) Coordinated Universal Time')
    expect(options.slice(1).filter((o) => o.getAttribute('aria-selected') === 'true')).toHaveLength(0)
  })

  it('does not open on a passing touch of the pointer, and closes when the pointer leaves', async () => {
    const user = userEvent.setup()
    await show()
    await user.click(await screen.findByRole('button', { name: 'Your account' }))
    const row = within(screen.getByRole('menu')).getByRole('menuitem', { name: /^Timezone/ })
    await user.hover(row)
    await user.unhover(row) // gone again before the short pause is over
    await wait(250)
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()

    await user.hover(row)
    await screen.findByRole('listbox', { name: 'Timezone' })
    await user.unhover(row)
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
    expect(screen.getByRole('menu')).toBeInTheDocument() // the card stays
  })

  it('stays open while the pointer is on the list itself', async () => {
    const user = userEvent.setup()
    await show()
    const { list } = await openList(user)
    await user.hover(within(list).getAllByRole('option')[2]!)
    await wait(400)
    expect(screen.getByRole('listbox', { name: 'Timezone' })).toBeInTheDocument()
  })

  it('narrows the list as you type, by city, region or offset, and says so when nothing matches', async () => {
    const user = userEvent.setup()
    await show()
    const { list } = await openList(user)
    const box = screen.getByRole('combobox', { name: 'Search timezone' })
    await user.type(box, 'tokyo')
    expect(within(list).getAllByRole('option').map((o) => o.textContent)).toEqual(['(UTC+09:00) Tokyo'])
    await user.clear(box)
    await user.type(box, 'utc+05:30')
    expect(within(list).getAllByRole('option').map((o) => o.textContent).every((t) => t!.startsWith('(UTC+05:30)'))).toBe(true)
    await user.clear(box)
    await user.type(box, 'auto')
    expect(within(list).getAllByRole('option')[0]).toHaveTextContent('Auto detect')
    await user.clear(box)
    await user.type(box, 'zzzzqq')
    expect(within(list).queryAllByRole('option')).toHaveLength(0)
    expect(within(list).getByText('No timezone matches')).toBeInTheDocument()
  })

  it('saves the zone that is picked with the account, shows it on the row, ticks it, and keeps the other preferences', async () => {
    const user = userEvent.setup()
    const me = await show((id) => backend.data(id).saveSettings({ preferences: { oraNotify: false, reminderNotify: true, emailNotify: false, timeZone: '' } }))
    const { menu, list } = await openList(user)
    await user.click(within(list).getByRole('option', { name: '(UTC+09:00) Tokyo' }))
    await waitFor(async () => expect((await saved(me.id)).timeZone).toBe('Asia/Tokyo'))
    expect(await saved(me.id)).toMatchObject({ oraNotify: false, reminderNotify: true, emailNotify: false, timeZone: 'Asia/Tokyo' })
    expect(activeZone()).toBe('Asia/Tokyo') // and the app now reads its days and clocks in it
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
    const row = within(menu).getByRole('menuitem', { name: /^Timezone/ })
    expect(row).toHaveTextContent('(UTC+09:00) Tokyo')
    expect(row).not.toHaveTextContent('Auto')

    await user.click(row) // pressing opens it as well
    const again = await screen.findByRole('listbox', { name: 'Timezone' })
    expect(within(again).getByRole('option', { name: '(UTC+09:00) Tokyo' })).toHaveAttribute('aria-selected', 'true')
    expect(within(again).getByRole('option', { name: /^Auto detect/ })).toHaveAttribute('aria-selected', 'false')
  })

  it('"Auto detect" puts it back to the device\'s own zone', async () => {
    const user = userEvent.setup()
    const me = await show((id) => backend.data(id).saveSettings({ preferences: { oraNotify: true, reminderNotify: true, emailNotify: false, timeZone: 'Asia/Tokyo' } }))
    const { list } = await openList(user)
    await user.click(within(list).getByRole('option', { name: /^Auto detect/ }))
    await waitFor(async () => expect((await saved(me.id)).timeZone).toBe(''))
    expect(activeZone()).toBe(deviceZone())
    expect(within(screen.getByRole('menu')).getByRole('menuitem', { name: /^Timezone/ })).toHaveTextContent(`Auto (${deviceZone()})`)
  })

  it('works from the keyboard: the right arrow opens it, the arrows move, Enter picks, and Escape closes the list before the card', async () => {
    const user = userEvent.setup()
    const me = await show()
    await user.click(await screen.findByRole('button', { name: 'Your account' }))
    const row = within(screen.getByRole('menu')).getByRole('menuitem', { name: /^Timezone/ })
    row.focus()
    await user.keyboard('{ArrowRight}')
    const box = screen.getByRole('combobox', { name: 'Search timezone' })
    await waitFor(() => expect(box).toHaveFocus())

    await user.keyboard('{Escape}') // the list only
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(row).toHaveFocus()

    await user.keyboard('{ArrowRight}')
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Search timezone' })).toHaveFocus())
    await user.keyboard('tokyo')
    await user.keyboard('{ArrowDown}') // one entry: Auto detect is gone from the list, so this stays on Tokyo
    await user.keyboard('{Enter}')
    await waitFor(async () => expect((await saved(me.id)).timeZone).toBe('Asia/Tokyo'))

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('moves the highlight with the arrows and picks the highlighted one with Enter', async () => {
    const user = userEvent.setup()
    const me = await show()
    const { list } = await openList(user)
    screen.getByRole('combobox', { name: 'Search timezone' }).focus()
    await user.keyboard('{ArrowDown}{ArrowDown}')
    const target = within(list).getAllByRole('option')[2]!
    expect(screen.getByRole('combobox', { name: 'Search timezone' })).toHaveAttribute('aria-activedescendant', target.id)
    const id = zoneOptions()[1]!.id // the second zone in the list: Auto detect, then the first, then this one
    await user.keyboard('{Enter}')
    await waitFor(async () => expect((await saved(me.id)).timeZone).toBe(id))
  })

  it('says why it was not saved, keeps the list open, and does not change the zone', async () => {
    const user = userEvent.setup()
    const real = backend.data.bind(backend)
    vi.spyOn(backend, 'data').mockImplementation((id: string) => ({
      ...real(id), saveSettings: async () => { throw new ServiceError('Your time zone could not be saved. Check your connection and try again') },
    }))
    const me = await show()
    const { list } = await openList(user)
    await user.click(within(list).getByRole('option', { name: '(UTC+09:00) Tokyo' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Your time zone could not be saved. Check your connection and try again')
    expect(screen.getByRole('listbox', { name: 'Timezone' })).toBeInTheDocument()
    expect(activeZone()).toBe(deviceZone())
    expect((await saved(me.id)).timeZone).toBe('')
    vi.restoreAllMocks()
  })
})
