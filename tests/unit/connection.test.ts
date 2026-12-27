import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LOST_AFTER_MS, connectionPhase, networkLost, tryAgain, watchNetwork } from '../../src/lib/connection'
import { isLoading, loadingAtOnce } from '../../src/lib/loading'
import { networkReachable } from '../../src/lib/offline'

// The network is whatever a test says it is: `net.up`, and the waiting for it to come back is settled by hand.
const net = vi.hoisted(() => ({ up: false, waiters: [] as Array<() => void> }))
vi.mock('../../src/lib/offline', () => ({
  networkReachable: vi.fn(async () => net.up),
  untilNetwork: vi.fn(() => new Promise<void>((resolve) => { net.waiters.push(resolve) })),
}))
const comesBack = async () => { net.up = true; net.waiters.splice(0).forEach((w) => w()); await vi.advanceTimersByTimeAsync(0) }
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)

// What the browser says: with Wi-Fi off, a cable out or aeroplane mode, `navigator.onLine` is false (a bad network still says true).
const disconnect = (is: boolean) => Object.defineProperty(navigator, 'onLine', { value: !is, configurable: true })

let stop = () => {}
const reload = vi.fn()
const watch = (openedOffline: boolean) => { stop = watchNetwork(openedOffline, { reload }) }

beforeEach(() => {
  vi.useFakeTimers()
  net.up = false
  net.waiters.length = 0
  reload.mockClear()
  vi.mocked(networkReachable).mockClear()
  sessionStorage.clear()
  disconnect(false)
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
})
afterEach(async () => {
  stop()
  await pass(200)
  vi.useRealTimers()
})

describe('a page opened with a network that is not working (the device says it is connected)', () => {
  it('puts the loading screen up at once, keeps it for seven seconds, and then shows the 404 page in its place', async () => {
    watch(true)
    expect(connectionPhase()).toBe('waiting')
    expect(isLoading()).toBe(true)
    expect(loadingAtOnce()).toBe(true)
    expect(LOST_AFTER_MS).toBe(7000)
    await pass(6999)
    expect(connectionPhase()).toBe('waiting')
    expect(isLoading()).toBe(true)
    await pass(1)
    expect(connectionPhase()).toBe('lost')
    await pass(200)
    expect(isLoading()).toBe(false) // the loading screen lifts, and the 404 page is what is on the screen
  })

  it('loads the page again when the network is back before the seven seconds are up, and never shows the 404 page', async () => {
    watch(true)
    await pass(3000)
    await comesBack()
    expect(reload).toHaveBeenCalledTimes(1)
    await pass(10000)
    expect(connectionPhase()).not.toBe('lost')
  })

  it('loads the page again when the network is back after the 404 page has come up', async () => {
    watch(true)
    await pass(LOST_AFTER_MS + 50)
    expect(connectionPhase()).toBe('lost')
    await pass(60000) // and it can wait as long as it takes
    expect(reload).not.toHaveBeenCalled()
    await comesBack()
    expect(reload).toHaveBeenCalledTimes(1)
  })
})

describe('a page that is open when the network goes', () => {
  it('does the same without being refreshed when the network is told to be bad: the loading screen at once, and seven seconds later the 404 page', async () => {
    watch(false)
    expect(connectionPhase()).toBe('ok')
    expect(isLoading()).toBe(false)
    networkLost()
    expect(connectionPhase()).toBe('waiting')
    expect(isLoading()).toBe(true)
    expect(loadingAtOnce()).toBe(true)
    await pass(LOST_AFTER_MS)
    expect(connectionPhase()).toBe('lost')
  })

  it('just lifts the loading screen, with no reload, when the network is back inside the seven seconds', async () => {
    watch(false)
    window.dispatchEvent(new Event('offline'))
    await pass(3000)
    await comesBack()
    await pass(200)
    expect(connectionPhase()).toBe('ok')
    expect(isLoading()).toBe(false)
    expect(reload).not.toHaveBeenCalled()
    await pass(20000)
    expect(connectionPhase()).toBe('ok') // and the seven seconds were cancelled
  })

  it('loads the page again when the network is back after the 404 page came up', async () => {
    watch(false)
    networkLost()
    await pass(LOST_AFTER_MS + 50)
    expect(connectionPhase()).toBe('lost')
    await comesBack()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('notices a network that is not there even though the browser says it is online, by asking the site every fifteen seconds, and believes a "no" only after asking three times', async () => {
    watch(false)
    await pass(14999)
    expect(networkReachable).not.toHaveBeenCalled()
    await pass(1)
    expect(networkReachable).toHaveBeenCalledTimes(1)
    expect(connectionPhase()).toBe('ok') // one "no" is not believed yet
    await pass(2000)
    expect(networkReachable).toHaveBeenCalledTimes(2)
    expect(connectionPhase()).toBe('ok') // nor two
    await pass(2000)
    expect(networkReachable).toHaveBeenCalledTimes(3)
    expect(connectionPhase()).toBe('waiting')
    expect(isLoading()).toBe(true)
    await pass(LOST_AFTER_MS)
    expect(connectionPhase()).toBe('lost') // a network that does not work is the 404 page
  })

  it('does nothing when the second or the third question is answered yes (a slow answer or two is not a loss)', async () => {
    watch(false)
    const ask = vi.mocked(networkReachable)
    ask.mockResolvedValueOnce(false).mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    await pass(15000 + 2000 + 2000)
    expect(ask).toHaveBeenCalledTimes(3)
    expect(connectionPhase()).toBe('ok')
    expect(isLoading()).toBe(false)
  })

  it('does not ask while the page is out of sight', async () => {
    watch(false)
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    await pass(60000)
    expect(networkReachable).not.toHaveBeenCalled()
  })

  it('does not start the count twice for a loss that is told twice', async () => {
    watch(false)
    networkLost()
    await pass(4000)
    networkLost()
    await pass(3000)
    expect(connectionPhase()).toBe('lost') // seven seconds from the first, not from the second
  })
})

describe('a device that is disconnected (Wi-Fi off, cable out, aeroplane mode)', () => {
  it('opened that way: the loading screen at once, saying offline, and it stays: no 404 page however long it takes', async () => {
    disconnect(true)
    watch(true)
    expect(connectionPhase()).toBe('offline')
    expect(isLoading()).toBe(true)
    expect(loadingAtOnce()).toBe(true)
    await pass(LOST_AFTER_MS + 50)
    expect(connectionPhase()).toBe('offline')
    await pass(10 * 60 * 1000)
    expect(connectionPhase()).toBe('offline')
    expect(isLoading()).toBe(true)
    expect(reload).not.toHaveBeenCalled()
  })

  it('opened that way, loads the page again when it is connected again and the network works', async () => {
    disconnect(true)
    watch(true)
    await pass(30000)
    disconnect(false)
    await comesBack()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('goes offline, not to the 404 page, when the browser says so while the page is open', async () => {
    watch(false)
    disconnect(true)
    window.dispatchEvent(new Event('offline'))
    expect(connectionPhase()).toBe('offline')
    expect(isLoading()).toBe(true)
    expect(loadingAtOnce()).toBe(true)
    await pass(LOST_AFTER_MS + 50)
    expect(connectionPhase()).toBe('offline')
    expect(isLoading()).toBe(true)
  })

  it('lifts the loading screen with no reload when it is connected again inside the seven seconds', async () => {
    watch(false)
    disconnect(true)
    window.dispatchEvent(new Event('offline'))
    await pass(3000)
    disconnect(false)
    await comesBack()
    await pass(200)
    expect(connectionPhase()).toBe('ok')
    expect(isLoading()).toBe(false)
    expect(reload).not.toHaveBeenCalled()
  })

  it('loads the page again when it is connected again after more than seven seconds, so the page is whole', async () => {
    watch(false)
    disconnect(true)
    window.dispatchEvent(new Event('offline'))
    await pass(LOST_AFTER_MS + 50)
    expect(connectionPhase()).toBe('offline')
    disconnect(false)
    await comesBack()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('takes a network that was not working, and is now disconnected, off the clock: it is offline, not a bad network', async () => {
    watch(false)
    networkLost() // connected, but not working: counting
    await pass(3000)
    expect(connectionPhase()).toBe('waiting')
    disconnect(true)
    window.dispatchEvent(new Event('offline'))
    expect(connectionPhase()).toBe('offline')
    await pass(60000)
    expect(connectionPhase()).toBe('offline')
  })

  it('takes the 404 page away when the device is then disconnected: it is the loading screen, saying offline, again', async () => {
    watch(false)
    networkLost()
    await pass(LOST_AFTER_MS + 50)
    expect(connectionPhase()).toBe('lost')
    await pass(200)
    expect(isLoading()).toBe(false)
    disconnect(true)
    window.dispatchEvent(new Event('offline'))
    expect(connectionPhase()).toBe('offline')
    expect(isLoading()).toBe(true)
    disconnect(false)
    await comesBack()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('is a bad network when it is connected again but nothing answers: seven seconds, then the 404 page', async () => {
    disconnect(true)
    watch(true)
    await pass(20000)
    expect(connectionPhase()).toBe('offline')
    disconnect(false)
    window.dispatchEvent(new Event('online'))
    expect(connectionPhase()).toBe('waiting')
    expect(isLoading()).toBe(true)
    await pass(LOST_AFTER_MS - 1)
    expect(connectionPhase()).toBe('waiting')
    await pass(1)
    expect(connectionPhase()).toBe('lost')
  })
})

describe('the button on the 404 page', () => {
  it('loads the page again at once, whether or not the network is back', async () => {
    watch(true)
    await pass(LOST_AFTER_MS + 50)
    expect(connectionPhase()).toBe('lost')
    expect(net.up).toBe(false)
    tryAgain()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('loads the page again even when it was loaded again for the network a moment ago (the person asked)', async () => {
    watch(true)
    await pass(LOST_AFTER_MS + 50)
    sessionStorage.setItem('taskflo.reloaded-for-network', String(Date.now() - 1000))
    tryAgain()
    expect(reload).toHaveBeenCalledTimes(1)
  })
})

describe('a network that comes and goes', () => {
  it('does not load the page again twice within ten seconds, so it cannot go round in a loop; it just shows the page', async () => {
    watch(true)
    sessionStorage.setItem('taskflo.reloaded-for-network', String(Date.now() - 2000)) // it was loaded again for this two seconds ago
    await pass(LOST_AFTER_MS + 50)
    await comesBack()
    expect(reload).not.toHaveBeenCalled()
    expect(connectionPhase()).toBe('ok')
  })

  it('stops watching, and puts everything back, when asked to', async () => {
    watch(true)
    await pass(1000)
    stop()
    await pass(200)
    expect(connectionPhase()).toBe('ok')
    expect(isLoading()).toBe(false)
    window.dispatchEvent(new Event('offline'))
    expect(connectionPhase()).toBe('ok')
  })

  it('can be told by hand, too', async () => {
    watch(false)
    networkLost()
    expect(connectionPhase()).toBe('waiting')
  })
})
