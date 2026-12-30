import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { HowItWorks } from '../../src/features/landing/HowItWorks'

/** Asks for less motion (or not) the way a device does. */
function reducedMotion(on: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true, writable: true,
    value: (query: string) => ({ matches: on && query.includes('reduce'), media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false }),
  })
}

const region = () => within(screen.getByRole('region', { name: 'How it works' }))
const picture = () => document.querySelector('[role="tabpanel"] [aria-hidden="true"].select-none') as HTMLElement
const target = (name: string) => picture().querySelector(`[data-t="${name}"]`) as HTMLElement | null
const show = () => render(<MemoryRouter><HowItWorks /></MemoryRouter>)

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  delete (window as { matchMedia?: unknown }).matchMedia
})

describe('How it works', () => {
  it('has a tab for each place in the app, named as the app names them, and the first is picked', () => {
    show()
    expect(region().getAllByRole('tab').map((t) => t.textContent)).toEqual(['My Tasks', 'My Schedule', 'Taskflo AI (ORA)', 'Productivity'])
    expect(region().getByRole('tab', { selected: true })).toHaveTextContent('My Tasks')
    expect(region().getByRole('heading', { level: 2 })).toHaveTextContent('One dashboard for the day lists, schedule and AI')
  })

  it('changes the picture, and the sentence for screen readers, with the tab, by mouse and by arrow keys', async () => {
    const user = userEvent.setup()
    show()
    const panel = () => region().getByRole('tabpanel')
    expect(panel()).toHaveTextContent('My Tasks: pick a list, press the plus, fill in the task and press Add task')
    await user.click(region().getByRole('tab', { name: 'Taskflo AI (ORA)' }))
    expect(panel()).toHaveTextContent('Say undo within 30 seconds and it puts everything back')
    expect(screen.getByText('Ready when you are')).toBeInTheDocument() // the assistant's own empty chat
    await user.keyboard('{ArrowRight}')
    expect(region().getByRole('tab', { selected: true })).toHaveTextContent('Productivity')
    expect(panel()).toHaveTextContent('last week, two weeks or month')
    expect(region().getByRole('tab', { selected: true })).toHaveFocus()
    await user.keyboard('{Home}')
    expect(region().getByRole('tab', { selected: true })).toHaveTextContent('My Tasks')
    await user.keyboard('{ArrowLeft}') // wraps round
    expect(region().getByRole('tab', { selected: true })).toHaveTextContent('Productivity')
    expect(region().getAllByRole('tab').filter((t) => t.tabIndex === 0)).toHaveLength(1) // one stop in the tab order
  })

  it('is a picture of the app and not the app: hidden from screen readers, with nothing in it to click or type in', async () => {
    const user = userEvent.setup()
    show()
    for (const name of ['My Tasks', 'My Schedule', 'Taskflo AI (ORA)', 'Productivity']) {
      await user.click(region().getByRole('tab', { name }))
      const pic = picture()
      expect(pic, name).not.toBeNull()
      expect(pic.querySelectorAll('button, a, input, select, textarea, [tabindex]')).toHaveLength(0)
      expect(within(region().getByRole('tabpanel')).queryAllByRole('button')).toHaveLength(0)
      expect(pic.className).toContain('pointer-events-none')
    }
  })
})

describe('the pictures are the app as it is now', () => {
  it('My Tasks: the box for a new list, the lists with their counts, the plus, and a table of task, list and due', () => {
    reducedMotion(false)
    show()
    const pic = within(picture())
    expect(pic.getByText('My Tasks', { selector: 'h3' })).toBeInTheDocument()
    expect(pic.queryByText(/unfinished/)).not.toBeInTheDocument() // no line under the title, as in the app
    expect(pic.getByText('Add a list')).toBeInTheDocument() // the box at the top makes a list, as in the app
    expect(pic.queryByText('Add a task')).not.toBeInTheDocument() // it is not a box for tasks
    expect(pic.getByText('All lists').parentElement).toHaveTextContent('All lists6')
    expect(pic.getByText('Website launch', { selector: 'span:not([data-t])' }).parentElement).toHaveTextContent('Website launch3')
    expect(target('pill-home')).toHaveTextContent('Home and errands3')
    expect(target('plus')).not.toBeNull() // on a desktop the choices are icons in the row, not three dots
    expect(target('dots')).toBeNull()
    expect(['Task', 'List', 'Due'].map((h) => pic.getByText(h))).toHaveLength(3)
    expect(pic.getByText('15hr Late')).toHaveClass('text-danger', { exact: false } as never) // how late, not a date
    expect(pic.getByText('Today, 14:30')).toBeInTheDocument() // a reminder, under the due date
    expect(pic.getByText('Buy a birthday card')).toHaveClass('line-through')
    expect(pic.getByText('Feedback')).toBeInTheDocument() // the app's own top bar
    expect(pic.getByText('Search...')).toBeInTheDocument()
  })

  it('My Schedule: only what was scheduled, in days with a light blue heading, under a month and a year', async () => {
    reducedMotion(false)
    const user = userEvent.setup()
    show()
    await user.click(region().getByRole('tab', { name: 'My Schedule' }))
    const pic = within(picture())
    expect(pic.getByText('Add event')).toBeInTheDocument()
    expect(pic.getByText('December')).toBeInTheDocument()
    expect(pic.getByText('2026')).toBeInTheDocument()
    expect(pic.getByText('Thursday').parentElement).toHaveClass('bg-[#d6e4ff]') // today's heading is a little stronger
    expect(pic.getByText('24 Dec · today')).toBeInTheDocument()
    expect(pic.getByText('Friday').parentElement).toHaveClass('bg-[#eaf1ff]')
    expect(pic.getByText('13:00–14:00 · Appointment')).toBeInTheDocument()
    expect(pic.getByText('14:00–14:30 · Appointment')).toBeInTheDocument()
    expect(pic.queryByText(/Task due|Reminder/)).not.toBeInTheDocument() // tasks and reminders are not on the schedule
  })

  it('the assistant: the dashboard behind its chat, with the lists, the calendar with no title over it, and the day panel', async () => {
    reducedMotion(false)
    const user = userEvent.setup()
    show()
    await user.click(region().getByRole('tab', { name: 'Taskflo AI (ORA)' }))
    const pic = within(picture())
    expect(pic.getByText('Lists', { selector: 'h3' })).toBeInTheDocument()
    expect(pic.getAllByText('Website launch').length).toBeGreaterThan(0) // a card for each list
    expect(pic.getAllByText('3 Activities')).toHaveLength(2)
    expect(pic.queryByText('Calendar')).not.toBeInTheDocument()
    expect(pic.getAllByText('Add event')).toHaveLength(1) // at the right of the calendar's controls
    expect(pic.getByText('Your Tasks')).toBeInTheDocument()
    expect(pic.getByText('Overdue · Yesterday, 17:00')).toBeInTheDocument()
    expect(pic.getByText('Ready when you are')).toBeInTheDocument() // the chat is open, floating over the page
    expect(pic.getAllByText('Dentist')).toHaveLength(1)
  })

  it('Productivity: the chart is three lines under a title, with a switch of 1W, 2W and 1M and a key to the lines', async () => {
    reducedMotion(false)
    const user = userEvent.setup()
    show()
    await user.click(region().getByRole('tab', { name: 'Productivity' }))
    const pic = within(picture())
    expect(pic.getByText('Task in the last')).toBeInTheDocument()
    expect(['1W', '2W', '1M'].map((p) => pic.getByText(p))).toHaveLength(3)
    expect(pic.getByText('2W')).toHaveClass('bg-card') // the picture shows fourteen days
    expect(pic.queryByText('6M')).not.toBeInTheDocument()
    expect(pic.getByText('Added')).toBeInTheDocument() // the key: purple, blue and red
    expect(pic.getByText('Deleted')).toBeInTheDocument()
    expect(pic.getAllByText('Completed')).toHaveLength(2) // the number above and the key
    expect(picture().querySelectorAll('svg[viewBox="0 0 100 100"]')).toHaveLength(1) // one plot, three lines
    expect([...picture().querySelectorAll('svg path')].map((p) => (p as SVGElement).style.stroke).filter(Boolean)).toEqual(['#b14bf4', 'rgb(var(--accent))', '#e5484d'])
    expect(picture().querySelectorAll('li[class*="aspect-square"]')).toHaveLength(0) // no squares
    expect(picture().querySelectorAll('li[data-t]')).toHaveLength(14) // a point for each day
    expect(picture().querySelectorAll('span[style*="linear-gradient"]')).toHaveLength(0) // no bars
  })
})

describe('the phone’s picture', () => {
  it('has the small header and the tab bar of glass along the bottom, and the assistant button above it', async () => {
    reducedMotion(false)
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(500)
    show()
    const pic = within(picture())
    for (const name of ['Home', 'Tasks', 'Schedule', 'Progress']) expect(pic.queryByText(name)).not.toBeInTheDocument() // icons only, as on the phone itself
    const bar = picture().querySelector('.glass.grid-cols-4') as HTMLElement
    expect(bar).not.toBeNull()
    expect(bar.closest('.glass')).not.toBeNull()
    const thumbs = bar.querySelectorAll('[data-tab-thumb]')
    expect(thumbs).toHaveLength(1) // one round container for the whole bar, behind the page that is open
    expect(thumbs[0]).toHaveAttribute('data-tab-thumb', '1')
    expect(thumbs[0]).toHaveClass('rounded-full', 'bg-[rgb(var(--accent)/0.1)]', 'dark:bg-[rgb(255_255_255/0.1)]')
    const places = [...bar.children].filter((c) => !c.hasAttribute('data-tab-thumb')) as HTMLElement[]
    expect(places).toHaveLength(4)
    expect(places.every((p) => p.querySelector('svg') && !p.textContent)).toBe(true)
    expect(places[1]).toHaveClass('text-accent') // the page that is open
    expect(places[2]).toHaveClass('text-ink2')
    expect(pic.queryByText('Feedback')).not.toBeInTheDocument() // the desktop bar is not on a phone
    expect(target('dots')).not.toBeNull() // the list's choices are behind the three dots
    expect(target('plus')).toBeNull()
  })

  it('opens the dots, and the plus in them, before the task is typed', async () => {
    reducedMotion(false)
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(500)
    vi.useFakeTimers()
    show()
    const run = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
    expect(target('menu-plus')).toBeNull()
    await run(3_300) // the list is picked and the dots pressed
    expect(target('menu-plus')).not.toBeNull()
    expect(screen.queryByText('New task')).not.toBeInTheDocument()
    await run(1_300) // the plus is pressed: the card opens and the menu closes
    expect(target('menu-plus')).toBeNull()
    expect(screen.getByText('New task')).toBeInTheDocument()
  })
})

describe('the pictures, for someone who asked for less motion', () => {
  it('show how each scene ends, and do not move', async () => {
    reducedMotion(true)
    const user = userEvent.setup()
    show()
    expect(screen.getByText('Buy milk')).toBeInTheDocument()
    expect(screen.getByText('Visit the bank')).toHaveClass('line-through') // the list is open, one added, one ticked off
    expect(picture().querySelector('.demo-pulse')).toBeNull()

    await user.click(region().getByRole('tab', { name: 'My Schedule' }))
    expect(screen.getByText('Lunch with Sandra')).toBeInTheDocument()
    expect(screen.getByText('12:30–13:30 · Appointment')).toBeInTheDocument()

    await user.click(region().getByRole('tab', { name: 'Taskflo AI (ORA)' }))
    expect(screen.getByText('Add a plan to your schedule')).toBeInTheDocument()
    expect(screen.getByText('Done')).toBeInTheDocument()
    expect(within(picture()).getAllByText('Finish the pricing page copy').length).toBeGreaterThan(1) // in the chat and as a bar on the calendar
    expect(screen.queryByText('Say undo within 30 seconds to take it back.')).not.toBeInTheDocument() // the demo shows what it really says, and it does not say that

    await user.click(region().getByRole('tab', { name: 'Productivity' }))
    expect(screen.getByText('40%')).toBeInTheDocument()
    expect(screen.getByText('of 10 tasks')).toBeInTheDocument()
  })
})

describe('the pictures, playing', () => {
  const run = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

  it('My Tasks: picks the list, presses the plus, types the task in the card, adds it, and ticks one off, step by step', async () => {
    reducedMotion(false)
    vi.useFakeTimers()
    show()
    expect(screen.getByText('All lists').parentElement).toHaveTextContent('All lists6')
    expect(screen.queryByText('Buy milk')).not.toBeInTheDocument()
    expect(screen.queryByText('New task')).not.toBeInTheDocument()

    await run(1_800) // the pointer has gone to the list and pressed it
    expect(target('pill-home')).toHaveTextContent('Home and errands3')
    expect(screen.queryByText('Call Sandra about Friday dinner')).toBeInTheDocument()
    expect(screen.queryByText('Send the invoice to Marlow Studio')).not.toBeInTheDocument() // only that list's tasks
    await run(1_500) // and the plus is pressed
    expect(screen.getByText('New task')).toBeInTheDocument()
    expect(within(picture()).getByText('Add task')).toBeInTheDocument()
    expect(within(picture()).getAllByText('Not set')).toHaveLength(2) // Due and Remind me
    expect(target('nt-text')!.textContent).toBe('')

    await run(1_600) // the pointer is in the box, and starts to type
    expect(target('nt-text')!.textContent).toMatch(/^Buy/)
    expect(target('nt-text')!.textContent).not.toBe('Buy milk') // not all of it yet
    await run(400)
    expect(target('nt-text')!.textContent).toBe('Buy milk') // all of it, in the card and not yet in the list
    expect(screen.getAllByText('Buy milk')).toHaveLength(1)
    await run(1_400) // Add task is pressed
    expect(screen.queryByText('New task')).not.toBeInTheDocument()
    expect(target('pill-home')).toHaveTextContent('Home and errands4')
    expect(screen.getByText('Buy milk')).toBeInTheDocument()
    await run(2_300) // and Visit the bank is ticked off
    expect(target('pill-home')).toHaveTextContent('Home and errands3')
    expect(screen.getByText('Visit the bank')).toHaveClass('line-through')
  })

  it('starts over when it has finished, and again from the start when another tab is picked', async () => {
    reducedMotion(false)
    vi.useFakeTimers()
    show()
    await run(11_000) // the whole scene and the pause after it
    await run(1_000)
    expect(screen.getByText('All lists').parentElement).toHaveTextContent('All lists6')
    expect(screen.queryByText('Buy milk')).not.toBeInTheDocument() // back at the start

    const pick = region().getByRole('tab', { name: 'Taskflo AI (ORA)' })
    await act(async () => { pick.click() })
    expect(screen.getByText('Ready when you are')).toBeInTheDocument()
    await run(12_000)
    expect(screen.getByText('Add a plan to your schedule')).toBeInTheDocument() // asked, and made
  })

  it('the assistant: the plan appears as green bars on Thursday, the dentist moves down to make room, and undo takes them away', async () => {
    reducedMotion(false)
    vi.useFakeTimers()
    show()
    await act(async () => { region().getByRole('tab', { name: 'Taskflo AI (ORA)' }).click() })
    const bars = () => [...picture().querySelectorAll<HTMLElement>('div.absolute.rounded-control')].map((b) => b.textContent)
    expect(bars().filter((t) => t?.startsWith('Dentist'))).toHaveLength(1)
    expect(bars().filter((t) => t?.startsWith('Finish the pricing'))).toHaveLength(0)
    await run(6_200) // asked, and made
    expect(bars().filter((t) => t?.startsWith('Finish the pricing'))).toHaveLength(1)
    expect(bars().filter((t) => t?.startsWith('Send the invoice'))).toHaveLength(1)
    const plan = [...picture().querySelectorAll<HTMLElement>('div.absolute.rounded-control')].find((b) => b.textContent?.startsWith('Finish the pricing'))!
    expect(plan.style.background).toMatch(/#2fbf71|rgb\(47, 191, 113\)/) // a time block is green, an appointment purple
    await run(6_500) // "undo" typed and sent
    expect(screen.getByText('Ok, I’ve undone that. Anything else?')).toBeInTheDocument()
    expect(bars().filter((t) => t?.startsWith('Finish the pricing'))).toHaveLength(0)
    expect(bars().filter((t) => t?.startsWith('Dentist'))).toHaveLength(1)
  })

  it('Productivity: the numbers count up, the lines come in, and the pointer shows two days', async () => {
    reducedMotion(false)
    vi.useFakeTimers()
    show()
    await act(async () => { region().getByRole('tab', { name: 'Productivity' }).click() })
    const tip = () => picture().querySelector('.bg-raised.opacity-100')
    expect(screen.getByText('0%')).toBeInTheDocument()
    expect(tip()).toBeNull()
    await run(2_000)
    expect(screen.getByText('40%')).toBeInTheDocument()
    await run(2_800) // the chart came in, its three lines came out one after the other (2.25 s, so the whole is under four seconds), and then the pointer is on Tuesday
    expect(tip()).toHaveTextContent('Tuesday')
    expect(tip()).toHaveTextContent('22')
    expect(tip()!.closest('li')!.getAttribute('aria-label')).toMatch(/^Tuesday.*: \d+ added, 4 completed, \d+ deleted$/)
    await run(2_800) // and then Wednesday
    expect(tip()).toHaveTextContent('Wednesday')
    expect(tip()!.closest('li')!.getAttribute('aria-label')).toMatch(/^Wednesday.*: \d+ added, 3 completed, \d+ deleted$/)
  })

  it('stops for good, with no timer left running, when it goes off the page', async () => {
    reducedMotion(false)
    vi.useFakeTimers()
    show()
    await run(2_000)
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    cleanup()
    expect(vi.getTimerCount()).toBe(0)
  })
})
