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
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
})
afterEach(async () => {
  stop()
  await pass(200)
  vi.useRealTimers()
})

describe('a page opened with no network', () => {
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
  it('does the same without being refreshed: the browser saying it is offline puts the loading screen up at once, and seven seconds later the 404 page', async () => {
    watch(false)
    expect(connectionPhase()).toBe('ok')
    expect(isLoading()).toBe(false)
    window.dispatchEvent(new Event('offline'))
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
    window.dispatchEvent(new Event('offline'))
    await pass(LOST_AFTER_MS + 50)
    expect(connectionPhase()).toBe('lost')
    await comesBack()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('notices a network that is not there even though the browser says it is online, by asking the site every fifteen seconds, and believes a "no" only after asking twice', async () => {
    watch(false)
    await pass(14999)
    expect(networkReachable).not.toHaveBeenCalled()
    await pass(1)
    expect(networkReachable).toHaveBeenCalledTimes(1)
    expect(connectionPhase()).toBe('ok') // one "no" is not believed yet
    await pass(2000)
    expect(networkReachable).toHaveBeenCalledTimes(2)
    expect(connectionPhase()).toBe('waiting')
    expect(isLoading()).toBe(true)
  })

  it('does nothing when the second question is answered yes (one slow answer is not a loss)', async () => {
    watch(false)
    const ask = vi.mocked(networkReachable)
    ask.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    await pass(15000 + 2000)
    expect(ask).toHaveBeenCalledTimes(2)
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
    window.dispatchEvent(new Event('offline'))
    await pass(4000)
    window.dispatchEvent(new Event('offline'))
    await pass(3000)
    expect(connectionPhase()).toBe('lost') // seven seconds from the first, not from the second
  })
})

describe('the button on the 404 page', () => {
  it('asks the network, and loads the page again if it is there', async () => {
    watch(true)
    await pass(LOST_AFTER_MS + 50)
    net.up = true
    expect(await tryAgain()).toBe(true)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('stays on the 404 page when the network is still not there', async () => {
    watch(true)
    await pass(LOST_AFTER_MS + 50)
    expect(await tryAgain()).toBe(false)
    expect(connectionPhase()).toBe('lost')
    expect(reload).not.toHaveBeenCalled()
  })

  it('does nothing when the 404 page is not up', async () => {
    watch(false)
    net.up = true
    expect(await tryAgain()).toBe(false)
    expect(networkReachable).not.toHaveBeenCalled()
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
