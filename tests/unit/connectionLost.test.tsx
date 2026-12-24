import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConnectionLost } from '../../src/components/ui/ConnectionLost'
import { LoadingOverlay } from '../../src/components/ui/DotLoader'
import { LOST_AFTER_MS, networkLost, watchNetwork } from '../../src/lib/connection'

const net = vi.hoisted(() => ({ up: false }))
vi.mock('../../src/lib/offline', () => ({
  networkReachable: vi.fn(async () => net.up),
  untilNetwork: vi.fn(() => new Promise<void>(() => {})), // the page itself is asked by the button here
}))

const reload = vi.fn()
let stop = () => {}

/** The app's own root, with something in it to reach for, and the 404 page's. */
function show() {
  render(<><div id="root"><button type="button">Add task</button></div><ConnectionLost /></>)
}
const seven = () => act(async () => { await vi.advanceTimersByTimeAsync(LOST_AFTER_MS + 50) })

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  net.up = false
  reload.mockClear()
  sessionStorage.clear()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})
afterEach(() => {
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
  act(() => { stop() })
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('the 404 page with no network', () => {
  it('is not there while the network is, or while the loading screen is counting its seven seconds', async () => {
    show()
    expect(screen.queryByRole('img', { name: '404' })).not.toBeInTheDocument()
    act(() => { stop = watchNetwork(true, { reload }) })
    expect(screen.queryByRole('img', { name: '404' })).not.toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(LOST_AFTER_MS - 100) })
    expect(screen.queryByRole('img', { name: '404' })).not.toBeInTheDocument()
  })

  it('comes up after the seven seconds: the 404 picture, "Page not found" for a screen reader, what is wrong said aloud, and one button', async () => {
    show()
    act(() => { stop = watchNetwork(true, { reload }) })
    await seven()
    expect(screen.getByRole('img', { name: '404' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/connection is too weak/i)
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Try again']) // the app's own button is hidden from assistive technology behind it
    expect(screen.getByRole('main').className).toMatch(/\bfixed\b.*\binset-0\b/) // the whole screen
  })

  it('keeps the page underneath out of reach of the keyboard and screen readers while it is up, and gives it back when it goes', async () => {
    show()
    const app = document.getElementById('root')!
    act(() => { stop = watchNetwork(false, { reload }) })
    expect(app).not.toHaveAttribute('inert')
    act(() => { networkLost() }) // connected, but the network does not work
    await seven()
    expect(app).toHaveAttribute('inert')
    expect(app).toHaveAttribute('aria-hidden', 'true')
    act(() => { stop() })
    expect(screen.queryByRole('img', { name: '404' })).not.toBeInTheDocument()
    expect(app).not.toHaveAttribute('inert')
    expect(app).not.toHaveAttribute('aria-hidden')
  })

  it('has one button, which loads the page again when it is pressed, with the network still gone', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    show()
    act(() => { stop = watchNetwork(true, { reload }) })
    await seven()
    expect(net.up).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(reload).toHaveBeenCalledTimes(1)
  })
})

describe('the loading screen with no connection at all', () => {
  const disconnect = () => Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
  const screens = () => render(<><div id="root"><button type="button">Add task</button></div><LoadingOverlay /><ConnectionLost /></>)

  it('says "You\'re offline" under the loading picture, and never brings up the 404 page', async () => {
    disconnect()
    screens()
    act(() => { stop = watchNetwork(true, { reload }) })
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument() // the loading picture
    expect(screen.getByText("You're offline")).toBeInTheDocument()
    await seven()
    await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60 * 1000) })
    expect(screen.getByText("You're offline")).toBeInTheDocument()
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: '404' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  it('is under the picture, in the same centred column with it, so the two are centred on the screen together', () => {
    disconnect()
    screens()
    act(() => { stop = watchNetwork(true, { reload }) })
    const note = screen.getByText("You're offline")
    expect(note.className).not.toMatch(/\babsolute\b/) // in the flow, not hung from the picture
    const column = note.parentElement!
    expect(column.className).toMatch(/\bflex-col\b.*\bitems-center\b/) // the picture and the note, one over the other, each in the middle
    expect(column.firstElementChild).toHaveAttribute('aria-label', 'Loading')
    expect(column.parentElement!.className).toMatch(/\bplace-items-center\b/) // and the column in the middle of the screen
    expect(note.querySelector('svg')).not.toBeNull() // the cloud with a line through it
  })

  it('is not there for a network that is bad but connected: the picture alone, and then the 404 page', async () => {
    screens()
    act(() => { stop = watchNetwork(true, { reload }) }) // the browser says it is online, nothing answers
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    expect(screen.queryByText("You're offline")).not.toBeInTheDocument()
    await seven()
    expect(screen.getByRole('img', { name: '404' })).toBeInTheDocument()
    expect(screen.queryByText("You're offline")).not.toBeInTheDocument()
  })

  it('goes away when the device is connected again', async () => {
    disconnect()
    screens()
    act(() => { stop = watchNetwork(true, { reload }) })
    expect(screen.getByText("You're offline")).toBeInTheDocument()
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
    act(() => { window.dispatchEvent(new Event('online')) })
    expect(screen.queryByText("You're offline")).not.toBeInTheDocument() // it is a network to be tried now: the picture, counting seven seconds
  })
})
