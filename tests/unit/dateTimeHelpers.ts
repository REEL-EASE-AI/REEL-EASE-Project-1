import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'

const two = (n: number) => String(n).padStart(2, '0')
/** The picker that is open now: the one drawn last, over any dialog it was opened from. */
const sheet = () => screen.getAllByRole('dialog').at(-1)!

async function pickClock(user: UserEvent, h: number, min: number) {
  const s = sheet()
  await user.click(within(within(s).getByRole('listbox', { name: 'Hour' })).getByRole('option', { name: two(h) }))
  await user.click(within(within(s).getByRole('listbox', { name: 'Minute' })).getByRole('option', { name: two(min) }))
}

/**
 * Sets a date-and-time box the way a person does: opens its picker, goes to the month, picks the day, the hour and the minute, and presses Set.
 * An empty value presses Clear instead. `value` reads like the browser's own box did: "2027-03-01T09:30".
 */
export async function setDateTime(user: UserEvent, control: HTMLElement, value: string) {
  await user.click(control)
  const s = sheet()
  if (value === '') {
    await user.click(within(s).getByRole('button', { name: 'Clear' }))
    return
  }
  const [, y, m, d, h, min] = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)!.map((x) => +x) as [number, number, number, number, number, number]
  const month = () => { const first = s.querySelector('[data-date]')!.getAttribute('data-date')!; return +first.slice(0, 4) * 12 + +first.slice(5, 7) - 1 }
  const target = y * 12 + (m - 1)
  for (let at = month(); at !== target; at = month()) fireEvent.click(within(s).getByRole('button', { name: at < target ? 'Next month' : 'Previous month' }))
  await user.click(s.querySelector(`[data-date="${String(y).padStart(4, '0')}-${two(m)}-${two(d)}"]`)!)
  await pickClock(user, h, min)
  await user.click(within(s).getByRole('button', { name: 'Set' }))
  await waitFor(() => expect(screen.queryByRole('radiogroup', { name: 'Day' })).not.toBeInTheDocument())
}

/** Changes only the time of day in a box, leaving its day as it is. */
export async function setClock(user: UserEvent, control: HTMLElement, clock: string) {
  await user.click(control)
  const [h, min] = clock.split(':').map((x) => +x) as [number, number]
  await pickClock(user, h, min)
  await user.click(within(sheet()).getByRole('button', { name: 'Set' }))
  await waitFor(() => expect(screen.queryByRole('radiogroup', { name: 'Day' })).not.toBeInTheDocument())
}
