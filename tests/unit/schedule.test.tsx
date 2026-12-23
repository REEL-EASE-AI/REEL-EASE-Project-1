import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { SchedulePage } from '../../src/features/schedule/SchedulePage'
import { monthName, monthOf, yearOf } from '../../src/lib/dates'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'

async function setup(prepare?: (data: ReturnType<typeof backend.data>) => Promise<unknown>) {
  localStorage.clear()
  const me = await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
  if (prepare) await prepare(backend.data(me.id))
  render(<MemoryRouter><AuthProvider><DataProvider><SchedulePage /></DataProvider></AuthProvider></MemoryRouter>)
  await screen.findByRole('heading', { name: 'My Schedule' }, { timeout: 4000 })
  return me
}

afterEach(() => cleanup())

describe('the schedule page', () => {
  it('has no week range line under its heading', async () => {
    await setup()
    expect(screen.getByRole('heading', { name: 'My Schedule' }).parentElement!.children).toHaveLength(1)
  })
})

describe('deleting from the schedule', () => {
  it('still deletes an appointment', async () => {
    const user = userEvent.setup()
    const me = await setup()
    const row = (await screen.findByText('Dentist')).closest('li')!
    await user.click(within(row).getByRole('button', { name: 'Remove Dentist' }))
    await waitFor(() => expect(screen.queryByText('Dentist')).not.toBeInTheDocument())
    expect((await backend.data(me.id).load()).schedule.some((s) => s.title === 'Dentist')).toBe(false)
  })

  it('puts a delete icon on every entry of a day card', async () => {
    await setup()
    await screen.findByText('Dentist')
    const rows = screen.getAllByRole('listitem').filter((li) => / · (Appointment|Time block)/.test(li.textContent ?? ''))
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) expect(within(row).getByRole('button', { name: /^Remove / })).toBeInTheDocument()
  })
})

describe('what the schedule page lists', () => {
  it('lists nothing but the events the person scheduled: no tasks, done or due, and no reminders', async () => {
    const me = await setup()
    await screen.findByText('Dentist')
    const saved = await backend.data(me.id).load()
    // the demo account has tasks due today and a pending reminder, and none of them are on this page
    expect(saved.tasks.some((t) => t.due_at)).toBe(true)
    expect(saved.reminders.some((r) => r.status === 'pending')).toBe(true)
    expect(screen.queryByText(/Task due|Task done|Reminder/)).not.toBeInTheDocument()
    expect(screen.queryByText('Finish the pricing page copy')).not.toBeInTheDocument()
    expect(screen.queryByText('Send the invoice to Marlow Studio')).not.toBeInTheDocument()
    for (const row of screen.getAllByRole('listitem')) expect(row.textContent).toMatch(/ · (Appointment|Time block)/)
  })

  it('gives a day that only has a task or a reminder on it no card, and says nothing is scheduled', async () => {
    const user = userEvent.setup()
    await setup(async (data) => {
      const [list] = (await data.load()).lists
      await data.createTask({ list_id: list.id, text: 'Renew the licence', due_at: '2031-03-12T09:00:00.000Z' })
      await data.createReminder({ title: 'Call the bank', remind_at: '2031-03-12T10:00:00.000Z' })
    })
    await user.selectOptions(screen.getByLabelText('Year'), '2031')
    await user.selectOptions(screen.getByLabelText('Month'), '2') // March
    expect(await screen.findByText('Nothing scheduled in March 2031.')).toBeInTheDocument()
    expect(screen.queryByText('Renew the licence')).not.toBeInTheDocument()
    expect(screen.queryByText('Call the bank')).not.toBeInTheDocument()
    expect(screen.queryAllByRole('region')).toHaveLength(0)
  })
})

describe('the month on the schedule page', () => {
  const now = new Date()

  it('has no arrows: the month and the year are chosen from the two lists, and it opens on this month', async () => {
    await setup()
    expect(screen.queryByRole('button', { name: /Previous|Next/ })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Month')).toHaveValue(String(monthOf(now)))
    expect(screen.getByLabelText('Year')).toHaveValue(String(yearOf(now)))
    expect(await screen.findByText('Dentist')).toBeInTheDocument()
  })

  it('shows what is on in the month that is chosen, whichever day it falls on, and says so when there is nothing', async () => {
    const user = userEvent.setup()
    await setup((data) => data.createScheduleItem({ title: 'Wedding in Lagos', kind: 'appointment', starts_at: '2031-03-28T15:00:00.000Z', ends_at: '2031-03-28T18:00:00.000Z', venue: 'Eko Hotel', source: 'user' }))
    expect(screen.queryByText('Wedding in Lagos')).not.toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Year'), '2031')
    await waitFor(() => expect(screen.queryByText('Dentist')).not.toBeInTheDocument())
    expect(screen.getByText(`Nothing scheduled in ${monthName(monthOf(now))} 2031.`)).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Month'), '2') // March
    expect(await screen.findByText('Wedding in Lagos')).toBeInTheDocument()
    expect(screen.getByText('Eko Hotel')).toBeInTheDocument() // the venue is on the entry
    expect(screen.queryByText(/^Nothing scheduled/)).not.toBeInTheDocument()
  })

  it('shows every day of the month, not one week of it', async () => {
    const day = (n: number) => new Date(Date.UTC(yearOf(now), monthOf(now), n, 12)).toISOString()
    await setup(async (data) => {
      await data.createScheduleItem({ title: 'First of the month', kind: 'block', starts_at: day(2), ends_at: day(2).replace('T12', 'T13'), source: 'user' })
      await data.createScheduleItem({ title: 'Near the end', kind: 'block', starts_at: day(27), ends_at: day(27).replace('T12', 'T13'), source: 'user' })
    })
    expect(await screen.findByText('First of the month')).toBeInTheDocument()
    expect(screen.getByText('Near the end')).toBeInTheDocument()
  })
})

describe('opening an event', () => {
  it('opens its details when it is clicked: the title, the kind, the times and the venue', async () => {
    const user = userEvent.setup()
    await setup()
    await user.click(within((await screen.findByText('Dentist')).closest('li')!).getByRole('button', { name: /^Dentist/ }))
    const dialog = screen.getByRole('dialog', { name: 'Event details' })
    expect(within(dialog).getByLabelText('Title')).toHaveValue('Dentist')
    expect(within(dialog).getByLabelText('Type')).toHaveValue('appointment')
    expect((within(dialog).getByLabelText('Starts') as HTMLInputElement).value).toMatch(/T13:00$/)
    expect((within(dialog).getByLabelText('Ends') as HTMLInputElement).value).toMatch(/T14:00$/)
    expect(within(dialog).getByLabelText('Venue')).toHaveValue('')
  })

  it('saves a new time and a venue, shows them on the entry, and keeps them', async () => {
    const user = userEvent.setup()
    const me = await setup()
    await user.click(within((await screen.findByText('Dentist')).closest('li')!).getByRole('button', { name: /^Dentist/ }))
    const dialog = screen.getByRole('dialog', { name: 'Event details' })
    const starts = within(dialog).getByLabelText('Starts') as HTMLInputElement
    fireEvent.change(starts, { target: { value: starts.value.slice(0, 11) + '15:30' } })
    expect((within(dialog).getByLabelText('Ends') as HTMLInputElement).value).toMatch(/T16:30$/) // the end moves along when it would fall before the start
    await user.type(within(dialog).getByLabelText('Venue'), 'Smile Clinic, Ikeja')
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Event details' })).not.toBeInTheDocument())

    const row = screen.getByText('Dentist').closest('li')!
    expect(row).toHaveTextContent(/(15:30|3:30\s*PM).(16:30|4:30\s*PM) · Appointment/)
    expect(row).toHaveTextContent('Smile Clinic, Ikeja')
    const saved = (await backend.data(me.id).load()).schedule.find((s) => s.title === 'Dentist')!
    expect(saved.venue).toBe('Smile Clinic, Ikeja')
    expect(new Date(saved.starts_at).getTime()).toBe(new Date(saved.ends_at).getTime() - 3_600_000)

    // and the venue can be taken away again
    await user.click(within(row).getByRole('button', { name: /^Dentist/ }))
    await user.clear(screen.getByLabelText('Venue'))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(screen.getByText('Dentist').closest('li')).not.toHaveTextContent('Smile Clinic'))
    expect((await backend.data(me.id).load()).schedule.find((s) => s.title === 'Dentist')!.venue).toBeNull()
  })

  it('does not save an end that is before the start, or an empty title, and changes nothing when Cancel is pressed', async () => {
    const user = userEvent.setup()
    const me = await setup()
    await user.click(within((await screen.findByText('Dentist')).closest('li')!).getByRole('button', { name: /^Dentist/ }))
    const dialog = screen.getByRole('dialog', { name: 'Event details' })
    const ends = within(dialog).getByLabelText('Ends') as HTMLInputElement
    fireEvent.change(ends, { target: { value: ends.value.slice(0, 11) + '09:00' } })
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    expect(within(dialog).getByText('The end time must be after the start')).toBeInTheDocument()
    await user.clear(within(dialog).getByLabelText('Title'))
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    expect(within(dialog).getByText('Enter a title')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog', { name: 'Event details' })).not.toBeInTheDocument()
    const s = (await backend.data(me.id).load()).schedule.find((x) => x.title === 'Dentist')!
    expect(s.venue ?? null).toBeNull()
    expect(new Date(s.ends_at).getTime() - new Date(s.starts_at).getTime()).toBe(3_600_000)
  })

  it('deletes the event from its details', async () => {
    const user = userEvent.setup()
    const me = await setup()
    await user.click(within((await screen.findByText('Dentist')).closest('li')!).getByRole('button', { name: /^Dentist/ }))
    await user.click(within(screen.getByRole('dialog', { name: 'Event details' })).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByText('Dentist')).not.toBeInTheDocument())
    expect((await backend.data(me.id).load()).schedule.some((s) => s.title === 'Dentist')).toBe(false)
  })

  it('has a venue box when an event is added, and it is saved with the event', async () => {
    const user = userEvent.setup()
    const me = await setup()
    await user.click(screen.getByRole('button', { name: 'Add event' }))
    const dialog = screen.getByRole('dialog', { name: 'Add event' })
    await user.type(within(dialog).getByLabelText('Title'), 'Team lunch')
    await user.type(within(dialog).getByLabelText('Venue'), 'The Palms, Lekki')
    await user.click(within(dialog).getByRole('button', { name: 'Add event' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add event' })).not.toBeInTheDocument())
    expect((await backend.data(me.id).load()).schedule.find((s) => s.title === 'Team lunch')!.venue).toBe('The Palms, Lekki')
    expect(screen.getByText('Team lunch').closest('li')).toHaveTextContent('The Palms, Lekki')
  })
})
