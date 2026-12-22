import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConnectionLost } from '../../src/components/ui/ConnectionLost'
import { LOST_AFTER_MS, watchNetwork } from '../../src/lib/connection'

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
    expect(screen.getByRole('status')).toHaveTextContent(/no internet connection/i)
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Try again']) // the app's own button is hidden from assistive technology behind it
    expect(screen.getByRole('main').className).toMatch(/\bfixed\b.*\binset-0\b/) // the whole screen
  })

  it('keeps the page underneath out of reach of the keyboard and screen readers while it is up, and gives it back when it goes', async () => {
    show()
    const app = document.getElementById('root')!
    act(() => { stop = watchNetwork(false, { reload }) })
    expect(app).not.toHaveAttribute('inert')
    act(() => { window.dispatchEvent(new Event('offline')) })
    await seven()
    expect(app).toHaveAttribute('inert')
    expect(app).toHaveAttribute('aria-hidden', 'true')
    act(() => { stop() })
    expect(screen.queryByRole('img', { name: '404' })).not.toBeInTheDocument()
    expect(app).not.toHaveAttribute('inert')
    expect(app).not.toHaveAttribute('aria-hidden')
  })

  it('has a button that asks the network and stays put while it is still not there', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    show()
    act(() => { stop = watchNetwork(true, { reload }) })
    await seven()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled())
    expect(screen.getByRole('img', { name: '404' })).toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
  })

  it('has a button that loads the page again when the network is there', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    show()
    act(() => { stop = watchNetwork(true, { reload }) })
    await seven()
    net.up = true
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
  })
})
