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
const show = () => render(<MemoryRouter><HowItWorks /></MemoryRouter>)

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  delete (window as { matchMedia?: unknown }).matchMedia
})

describe('How it works', () => {
  it('has a tab for each place in the app, named as the app names them, and the first is picked', () => {
    show()
    expect(region().getAllByRole('tab').map((t) => t.textContent)).toEqual(['My Tasks', 'My Schedule', 'Taskflo AI (ORA)', 'Productivity'])
    expect(region().getByRole('tab', { selected: true })).toHaveTextContent('My Tasks')
    expect(region().getByRole('heading', { level: 2 })).toHaveTextContent('One dashboard for the day lists, schedule and Taskflo AI (ORA)')
  })

  it('changes the picture, and the sentence for screen readers, with the tab, by mouse and by arrow keys', async () => {
    const user = userEvent.setup()
    show()
    const panel = () => region().getByRole('tabpanel')
    expect(panel()).toHaveTextContent('My Tasks: pick a list, type a task and press Add')
    await user.click(region().getByRole('tab', { name: 'Taskflo AI (ORA)' }))
    expect(panel()).toHaveTextContent('Say undo within 30 seconds and it puts everything back')
    expect(screen.getByText('Ready when you are')).toBeInTheDocument() // the assistant's own empty chat
    await user.keyboard('{ArrowRight}')
    expect(region().getByRole('tab', { selected: true })).toHaveTextContent('Productivity')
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

describe('the pictures, for someone who asked for less motion', () => {
  it('show how each scene ends, and do not move', async () => {
    reducedMotion(true)
    const user = userEvent.setup()
    show()
    expect(screen.getByText('Buy milk')).toBeInTheDocument()
    expect(screen.getByText('6 unfinished across 2 lists')).toBeInTheDocument() // one added, one ticked off
    expect(picture().querySelector('.demo-pulse')).toBeNull()

    await user.click(region().getByRole('tab', { name: 'My Schedule' }))
    expect(screen.getByText('Lunch with Sandra')).toBeInTheDocument()
    expect(screen.getByText('12:30–13:30 · Appointment')).toBeInTheDocument()

    await user.click(region().getByRole('tab', { name: 'Taskflo AI (ORA)' }))
    expect(screen.getByText('Add a plan to your schedule')).toBeInTheDocument()
    expect(screen.getByText('Done')).toBeInTheDocument()
    expect(screen.queryByText('Say undo within 30 seconds to take it back.')).not.toBeInTheDocument() // the demo shows what it really says, and it does not say that

    await user.click(region().getByRole('tab', { name: 'Productivity' }))
    expect(screen.getByText('40%')).toBeInTheDocument()
    expect(screen.getByText('of 10 tasks')).toBeInTheDocument()
  })
})

describe('the pictures, playing', () => {
  const run = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

  it('My Tasks: picks the list, types a task, adds it, and ticks one off, step by step', async () => {
    reducedMotion(false)
    vi.useFakeTimers()
    show()
    expect(screen.getByText('6 unfinished across 2 lists')).toBeInTheDocument()
    expect(screen.queryByText('Buy milk')).not.toBeInTheDocument()

    const typed = () => picture().querySelector('[data-t="input"]')!.textContent
    expect(typed()).toBe('Add a task')
    await run(3_300) // the pointer has gone to the list and the box, and starts to type
    expect(typed()).toMatch(/^Buy/)
    expect(typed()).not.toBe('Buy milk') // not all of it yet
    await run(900)
    expect(typed()).toBe('Buy milk') // all of it, in the box and not yet in the list
    expect(screen.getAllByText('Buy milk')).toHaveLength(1)
    await run(1_300) // Add is pressed
    expect(screen.getByText('7 unfinished across 2 lists')).toBeInTheDocument()
    await run(2_500) // and Visit the bank is ticked off
    expect(screen.getByText('6 unfinished across 2 lists')).toBeInTheDocument()
    expect(picture().querySelector('.line-through')).not.toBeNull()
  })

  it('starts over when it has finished, and again from the start when another tab is picked', async () => {
    reducedMotion(false)
    vi.useFakeTimers()
    show()
    await run(11_000) // the whole scene and the pause after it
    await run(1_000)
    expect(screen.getByText('6 unfinished across 2 lists')).toBeInTheDocument()
    expect(screen.queryByText('7 unfinished across 2 lists')).not.toBeInTheDocument() // back at the start

    const pick = region().getByRole('tab', { name: 'Taskflo AI (ORA)' })
    await act(async () => { pick.click() })
    expect(screen.getByText('Ready when you are')).toBeInTheDocument()
    await run(12_000)
    expect(screen.getByText('Add a plan to your schedule')).toBeInTheDocument() // asked, and made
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
