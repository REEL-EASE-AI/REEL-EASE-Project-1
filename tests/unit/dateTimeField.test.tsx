import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DateTimeField } from '../../src/components/ui/DateTimeField'
import { Dialog } from '../../src/components/ui/Dialog'
import { setTimeZone } from '../../src/lib/dates'
import { setDateTime } from './dateTimeHelpers'

/**
 * Choosing a date and a time looks the same on every device: day chips for the month, an hour wheel and a minute wheel, and one Set button. It
 * takes and gives the same text the browser's own box did ("2027-03-01T09:30", or "" for none).
 */

let latest = 'unset'
function Harness({ initial = '', clearable = false, inDialog = false, onClose = () => {} }: { initial?: string; clearable?: boolean; inDialog?: boolean; onClose?: () => void }) {
  const [value, setValue] = useState(initial)
  const field = <DateTimeField label="Reminder" value={value} clearable={clearable} onChange={(v) => { latest = v; setValue(v) }} />
  return inDialog ? <Dialog title="Edit" onClose={onClose}>{field}</Dialog> : field
}
const trigger = () => screen.getByLabelText('Reminder')
const picker = () => screen.getByRole('dialog', { name: 'Reminder' })
const option = (list: string, name: string) => within(within(picker()).getByRole('listbox', { name: list })).getByRole('option', { name })

beforeEach(() => { setTimeZone('UTC'); latest = 'unset' })
afterEach(() => { cleanup(); setTimeZone(''); vi.useRealTimers() })

describe('the date and time box', () => {
  it('shows what is set as a day and a 24-hour time, or "Not set"', () => {
    render(<Harness initial="2027-03-01T09:30" />)
    expect(trigger()).toHaveTextContent(/Mon.*Mar.*09:30$/)
    cleanup()
    render(<Harness />)
    expect(trigger()).toHaveTextContent('Not set')
    expect(trigger().tagName).toBe('BUTTON') // not the browser's own date box
    expect(document.querySelector('input[type="datetime-local"]')).toBeNull()
  })

  it('opens a card with the month, a chip for each day (the chosen one outlined), the two wheels and Set', async () => {
    const user = userEvent.setup()
    render(<Harness initial="2027-03-01T09:30" />)
    await user.click(trigger())
    const p = picker()
    expect(within(p).getByRole('heading', { name: 'Reminder' })).toBeInTheDocument()
    expect(within(p).getByText(/March 2027/)).toBeInTheDocument()
    const days = within(within(p).getByRole('radiogroup', { name: 'Day' })).getAllByRole('radio')
    expect(days).toHaveLength(31)
    expect(days[0]).toHaveAttribute('data-date', '2027-03-01')
    expect(days[0]).toHaveTextContent('Mon1')
    expect(days.filter((d) => d.getAttribute('aria-checked') === 'true')).toEqual([days[0]])
    expect(days[0]).toHaveClass('border-accent')
    expect(days[1]).not.toHaveClass('border-accent')
    expect(option('Hour', '09')).toHaveAttribute('aria-selected', 'true')
    expect(option('Minute', '30')).toHaveAttribute('aria-selected', 'true')
    expect(within(within(p).getByRole('listbox', { name: 'Hour' })).getAllByRole('option')).toHaveLength(25) // 00 to 24
    expect(within(p).getByRole('button', { name: 'Set' })).toBeInTheDocument()
  })

  it('gives the day, hour and minute picked when Set is pressed, and shows them in the box', async () => {
    const user = userEvent.setup()
    render(<Harness initial="2027-03-01T09:30" />)
    await user.click(trigger())
    await user.click(within(picker()).getByRole('radio', { name: /^Thu 4 March 2027/ }))
    await user.click(option('Hour', '17'))
    await user.click(option('Minute', '45'))
    expect(latest).toBe('unset') // nothing is given back until Set
    await user.click(within(picker()).getByRole('button', { name: 'Set' }))
    expect(latest).toBe('2027-03-04T17:45')
    expect(screen.queryByRole('dialog', { name: 'Reminder' })).not.toBeInTheDocument()
    expect(trigger()).toHaveTextContent(/Thu.*Mar.*17:45$/)
    expect(trigger()).toHaveFocus()
  })

  it('changes nothing when it is closed with the X', async () => {
    const user = userEvent.setup()
    render(<Harness initial="2027-03-01T09:30" />)
    await user.click(trigger())
    await user.click(option('Hour', '20'))
    await user.click(within(picker()).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog', { name: 'Reminder' })).not.toBeInTheDocument()
    expect(latest).toBe('unset')
    expect(trigger()).toHaveTextContent(/09:30$/)
  })

  it('goes to another month with the arrows, and reaches any day', async () => {
    const user = userEvent.setup()
    render(<Harness initial="2027-12-31T23:55" />)
    await user.click(trigger())
    await user.click(within(picker()).getByRole('button', { name: 'Next month' }))
    expect(within(picker()).getByText(/January 2028/)).toBeInTheDocument()
    expect(within(within(picker()).getByRole('radiogroup', { name: 'Day' })).getAllByRole('radio')).toHaveLength(31)
    expect(within(picker()).queryByRole('radio', { checked: true })).not.toBeInTheDocument() // the chosen day is in December
    await user.click(within(picker()).getByRole('button', { name: 'Previous month' }))
    expect(within(picker()).getByRole('radio', { checked: true })).toHaveAttribute('data-date', '2027-12-31')
    cleanup()
    render(<Harness initial="2028-02-10T08:00" />)
    await user.click(trigger())
    expect(within(within(picker()).getByRole('radiogroup', { name: 'Day' })).getAllByRole('radio')).toHaveLength(29) // 2028 is a leap year
  })

  it('keeps a minute that is not on a five, so opening it and pressing Set changes nothing', async () => {
    const user = userEvent.setup()
    render(<Harness initial="2027-03-01T14:07" />)
    await user.click(trigger())
    expect(option('Minute', '07')).toHaveAttribute('aria-selected', 'true')
    const minutes = within(within(picker()).getByRole('listbox', { name: 'Minute' })).getAllByRole('option').map((o) => o.textContent)
    expect(minutes).toEqual(['00', '05', '07', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'])
    await user.click(within(picker()).getByRole('button', { name: 'Set' }))
    expect(latest).toBe('2027-03-01T14:07')
  })

  it('starts at the next full hour today when nothing is set', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-05-10T10:20:00Z'))
    render(<Harness />)
    fireEvent.click(trigger())
    expect(within(picker()).getByRole('radio', { checked: true })).toHaveAttribute('data-date', '2027-05-10')
    expect(option('Hour', '11')).toHaveAttribute('aria-selected', 'true')
    expect(option('Minute', '00')).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(within(picker()).getByRole('button', { name: 'Set' }))
    expect(latest).toBe('2027-05-10T11:00')
  })

  it('has Clear only for a box that may be empty and has a time, and empties it', async () => {
    const user = userEvent.setup()
    render(<Harness initial="2027-03-01T09:30" />)
    await user.click(trigger())
    expect(within(picker()).queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument() // not optional
    cleanup()
    render(<Harness clearable />)
    await user.click(trigger())
    expect(within(picker()).queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument() // nothing to clear
    cleanup()
    render(<Harness initial="2027-03-01T09:30" clearable />)
    await user.click(trigger())
    await user.click(within(picker()).getByRole('button', { name: 'Clear' }))
    expect(latest).toBe('')
    expect(trigger()).toHaveTextContent('Not set')
  })

  it('turns a wheel with the arrow keys, Home and End, and by typing digits', async () => {
    const user = userEvent.setup()
    render(<Harness initial="2027-03-01T09:30" />)
    await user.click(trigger())
    const hours = within(picker()).getByRole('listbox', { name: 'Hour' })
    hours.focus()
    await user.keyboard('{ArrowDown}{ArrowDown}')
    expect(option('Hour', '11')).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{ArrowUp}')
    expect(option('Hour', '10')).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{End}')
    expect(option('Hour', '24')).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{ArrowDown}') // stops at the end
    expect(option('Hour', '24')).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{ArrowUp}')
    expect(option('Hour', '23')).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{Home}')
    expect(option('Hour', '00')).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('18')
    expect(option('Hour', '18')).toHaveAttribute('aria-selected', 'true')
    await user.click(within(picker()).getByRole('button', { name: 'Set' }))
    expect(latest).toBe('2027-03-01T18:30')
  })

  it('has 24 at the end of the hour wheel: the end of the chosen day, given back as 00:00 of the next day, with only 00 for the minutes', async () => {
    const user = userEvent.setup()
    render(<Harness initial="2027-03-31T09:30" />)
    await user.click(trigger())
    const hours = within(within(picker()).getByRole('listbox', { name: 'Hour' })).getAllByRole('option').map((o) => o.textContent)
    expect(hours.slice(-3)).toEqual(['22', '23', '24'])
    await user.click(option('Hour', '24'))
    expect(option('Hour', '24')).toHaveAttribute('aria-selected', 'true')
    expect(within(within(picker()).getByRole('listbox', { name: 'Minute' })).getAllByRole('option').map((o) => o.textContent)).toEqual(['00'])
    await user.click(within(picker()).getByRole('button', { name: 'Set' }))
    expect(latest).toBe('2027-04-01T00:00') // the 31st of March ends where the 1st of April begins
    expect(trigger()).toHaveTextContent(/Thu.*Apr.*00:00$/)
  })

  it('keeps the minute chosen before 24 for when the hour goes back, and typing 24 reaches it', async () => {
    const user = userEvent.setup()
    render(<Harness initial="2027-03-01T09:30" />)
    await user.click(trigger())
    await user.click(option('Hour', '24'))
    await user.click(option('Hour', '23'))
    expect(option('Minute', '30')).toHaveAttribute('aria-selected', 'true')
    await user.click(within(picker()).getByRole('button', { name: 'Set' }))
    expect(latest).toBe('2027-03-01T23:30')
    await user.click(trigger())
    within(picker()).getByRole('listbox', { name: 'Hour' }).focus()
    await user.keyboard('24')
    expect(option('Hour', '24')).toHaveAttribute('aria-selected', 'true')
    await user.click(within(picker()).getByRole('button', { name: 'Set' }))
    expect(latest).toBe('2027-03-02T00:00')
  })

  it('moves the chosen day with the arrow keys, into the next month at the end of this one', async () => {
    const user = userEvent.setup()
    render(<Harness initial="2027-03-31T09:30" />)
    await user.click(trigger())
    within(picker()).getByRole('radio', { checked: true }).focus()
    await user.keyboard('{ArrowRight}')
    expect(within(picker()).getByText(/April 2027/)).toBeInTheDocument()
    expect(within(picker()).getByRole('radio', { checked: true })).toHaveAttribute('data-date', '2027-04-01')
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(within(picker()).getByRole('radio', { checked: true })).toHaveAttribute('data-date', '2027-03-30')
  })

  it('on Escape closes only the picker, not the dialog it was opened from', async () => {
    const user = userEvent.setup()
    const close = vi.fn()
    render(<Harness initial="2027-03-01T09:30" inDialog onClose={close} />)
    await user.click(trigger())
    expect(screen.getByRole('dialog', { name: 'Reminder' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Reminder' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Edit' })).toBeInTheDocument()
    expect(close).not.toHaveBeenCalled()
    await user.keyboard('{Escape}') // now the dialog itself
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('is set to any day in the past or future by the test helper, as a person would', async () => {
    const user = userEvent.setup()
    render(<Harness initial="2027-03-01T09:30" clearable />)
    await setDateTime(user, trigger(), '2020-01-01T06:05')
    expect(latest).toBe('2020-01-01T06:05')
    await setDateTime(user, trigger(), '')
    expect(latest).toBe('')
  })
})
