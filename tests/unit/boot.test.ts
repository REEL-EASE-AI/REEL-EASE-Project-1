import { describe, expect, it, vi } from 'vitest'
import { MIN_RELOAD_MS, boot, openedByRefresh, type BootSteps } from '../../src/lib/boot'

/** A promise that is settled by hand, so a test can say when each thing the start-up waits for is done. */
function gate<T = void>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}
const flush = () => new Promise((r) => setTimeout(r, 0))

function steps(over: Partial<BootSteps<string>> = {}) {
  const log: string[] = []
  const app = gate<string>()
  const s: BootSteps<string> = {
    refreshed: false,
    waitForNetwork: false,
    showLoader: (atOnce) => log.push(`loader${atOnce ? ' at once' : ''}`),
    loadApp: () => app.promise,
    showApp: async (a) => { log.push(`app ${a}`) },
    hideLoader: () => log.push('loader lifted'),
    sleep: (ms) => { log.push(`sleep ${ms}`); return Promise.resolve() },
    untilNetwork: () => { log.push('wait for network'); return Promise.resolve() },
    reload: () => log.push('reload'),
    ...over,
  }
  return { s, log, app }
}

describe('starting the page', () => {
  it('puts the loading screen up first, then the app under it, and lifts the loading screen last', async () => {
    const { s, log, app } = steps()
    const done = boot(s)
    await flush()
    expect(log).toEqual(['loader'])
    app.resolve('App')
    await done
    expect(log).toEqual(['loader', 'app App', 'loader lifted'])
  })

  it('on an ordinary fast load shows it after the usual short wait (so nothing flashes), and holds nothing back', async () => {
    const { s, log, app } = steps()
    app.resolve('App')
    await boot(s)
    expect(log).not.toContain('loader at once')
    expect(log.some((l) => l.startsWith('sleep'))).toBe(false)
  })

  it('does not lift the loading screen until the app has been put on the page and has taken its own holds of it, so it is one loading screen and not two', async () => {
    const mounted = gate()
    const { s, log, app } = steps({ showApp: (a) => { log.push(`app ${a}`); return mounted.promise } })
    const done = boot(s)
    app.resolve('App')
    await flush()
    expect(log).toEqual(['loader', 'app App']) // the app is there, and has not yet said it holds the screen
    mounted.resolve()
    await done
    expect(log).toEqual(['loader', 'app App', 'loader lifted'])
  })

  it('on a refresh shows it at once and keeps it up for at least a moment, even when the app is ready sooner', async () => {
    const wait = gate()
    const { s, log, app } = steps({ refreshed: true, sleep: (ms) => { log.push(`sleep ${ms}`); return wait.promise } })
    const done = boot(s)
    app.resolve('App')
    await flush()
    expect(log).toEqual(['loader at once', 'sleep 900', 'app App']) // the app is put on the page already, under the loading screen, which is not lifted yet
    expect(MIN_RELOAD_MS).toBe(900)
    wait.resolve()
    await done
    expect(log).toEqual(['loader at once', 'sleep 900', 'app App', 'loader lifted'])
  })

  it('does not stretch a slow refresh: the moment is already over when the app arrives, so the screen lifts as soon as it can', async () => {
    const { s, log, app } = steps({ refreshed: true })
    const done = boot(s)
    await flush()
    app.resolve('App')
    await done
    expect(log).toEqual(['loader at once', 'sleep 900', 'app App', 'loader lifted'])
  })

  it('opened with no network, keeps the loading screen up with the app under it until the network is back', async () => {
    const net = gate()
    const { s, log, app } = steps({ waitForNetwork: true, untilNetwork: () => { log.push('wait for network'); return net.promise } })
    const done = boot(s)
    app.resolve('App')
    await flush()
    expect(log).toEqual(['loader at once', 'wait for network', 'app App'])
    net.resolve()
    await done
    expect(log).toEqual(['loader at once', 'wait for network', 'app App', 'loader lifted'])
  })

  it('when the rest of the app cannot be fetched, waits for the network and loads the page again, and shows no app', async () => {
    const { s, log, app } = steps()
    const done = boot(s)
    app.reject(new Error('Failed to fetch dynamically imported module'))
    await done
    expect(log).toEqual(['loader', 'wait for network', 'reload'])
  })
})

describe('whether the page was refreshed', () => {
  it('is yes only for a navigation of the type "reload"', () => {
    const type = (t: string | null) => vi.spyOn(performance, 'getEntriesByType').mockReturnValue(t ? ([{ type: t }] as unknown as PerformanceEntryList) : [])
    type('reload'); expect(openedByRefresh()).toBe(true)
    type('navigate'); expect(openedByRefresh()).toBe(false)
    type('back_forward'); expect(openedByRefresh()).toBe(false)
    type(null); expect(openedByRefresh()).toBe(false)
    vi.restoreAllMocks()
  })
})
