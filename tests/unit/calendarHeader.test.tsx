import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { CalendarTimeline } from '../../src/features/dashboard/CalendarTimeline'
import { clearCalendarFocus } from '../../src/features/dashboard/calendarFocus'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'

afterEach(() => { cleanup(); clearCalendarFocus() })

describe('the dashboard calendar header', () => {
  it('has no "Calendar" title above its controls, and the controls start at the left', async () => {
    localStorage.clear()
    clearCalendarFocus()
    await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    render(<MemoryRouter><AuthProvider><DataProvider><CalendarTimeline /></DataProvider></AuthProvider></MemoryRouter>)
    const previous = await screen.findByRole('button', { name: 'Previous week' }, { timeout: 4000 })
    const calendar = within(screen.getByRole('region', { name: 'Calendar' }))
    expect(calendar.queryByRole('heading')).not.toBeInTheDocument() // no title, on a phone or a desktop
    expect(calendar.queryByText('Calendar')).not.toBeInTheDocument()
    // the controls are all still there: the week arrows, the month, the year and Add event
    expect(calendar.getByRole('combobox', { name: 'Month' })).toBeInTheDocument()
    expect(calendar.getByRole('combobox', { name: 'Year' })).toBeInTheDocument()
    expect(calendar.getByRole('button', { name: 'Next week' })).toBeInTheDocument()
    expect(calendar.getByRole('button', { name: 'Add event' })).toBeInTheDocument()
    // and they are one group at the start of their row, not pushed to the right by a title's other half
    const group = previous.parentElement as HTMLElement
    expect(group.parentElement?.className).not.toMatch(/justify-between/)
    expect(group.parentElement).toHaveClass('flex')
    expect(calendar.getByRole('button', { name: 'Add event' })).toHaveClass('ml-auto') // only Add event is pushed to the right edge
    const add = calendar.getByRole('button', { name: 'Add event' })
    expect(add).toHaveClass('text-accent') // blue words, with no box round them
    expect(add.className).not.toMatch(/\bbg-/)
  })
})
