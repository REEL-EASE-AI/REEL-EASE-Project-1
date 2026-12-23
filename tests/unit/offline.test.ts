import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildOf, hasNewerVersion, networkReachable, openedOffline, untilNetwork } from '../../src/lib/offline'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  delete (window as unknown as { __taskfloOffline?: boolean }).__taskfloOffline
})

describe('opened with no network', () => {
  it('is no for an ordinary load', () => {
    expect(openedOffline()).toBe(false)
  })
  it('is yes when the browser says it is offline', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    expect(openedOffline()).toBe(true)
  })
  it('is yes when the offline worker served its copy of the page, which it marks (a phone on a network with no data still says it is online)', () => {
    ;(window as unknown as { __taskfloOffline?: boolean }).__taskfloOffline = true
    expect(openedOffline()).toBe(true)
  })
})

describe('finding out whether the network is there', () => {
  it('asks the site for its own small picture, past every cache, marked so the worker lets it through', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchMock)
    expect(await networkReachable()).toBe(true)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toMatch(/^\/favicon-32\.png\?taskflo-probe=\d+$/)
    expect(init.cache).toBe('no-store')
  })
  it('is no, without asking, when the browser says it has no connection, even though the site would answer (it can answer from the same computer)', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    expect(await networkReachable()).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('is no when the request fails, or the site answers with an error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    expect(await networkReachable()).toBe(false)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
    expect(await networkReachable()).toBe(false)
  })
  it('gives up on a request that never answers', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn((_u: string, init: RequestInit) => new Promise((_res, rej) => init.signal!.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))))))
    const answer = networkReachable()
    await vi.advanceTimersByTimeAsync(4100)
    expect(await answer).toBe(false)
  })
})

describe('waiting for the network', () => {
  it('asks again every few seconds, and is done at the first yes', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('x')).mockRejectedValueOnce(new TypeError('x')).mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchMock)
    let done = false
    void untilNetwork().then(() => { done = true })
    await vi.advanceTimersByTimeAsync(10)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(2500)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(2500)
    expect(done).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(10000) // and it stops asking
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
  it('is not done while the browser says it has no connection, even though the site answers, and is done once it says it is back', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchMock)
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    let done = false
    void untilNetwork().then(() => { done = true })
    await vi.advanceTimersByTimeAsync(30000)
    expect(done).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
    onLine.mockReturnValue(true)
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(10)
    expect(done).toBe(true)
  })
  it('asks at once when the browser says it is back online', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('x')).mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchMock)
    let done = false
    void untilNetwork().then(() => { done = true })
    await vi.advanceTimersByTimeAsync(10)
    expect(done).toBe(false)
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(10)
    expect(done).toBe(true)
  })
})

describe('finding out that the site has a newer version', () => {
  const page = (build: string) => `<!doctype html><html><head><script type="module" crossorigin src="/assets/${build}.js"></script></head><body></body></html>`
  const runWith = (build: string) => {
    document.head.querySelectorAll('script[data-test-build]').forEach((s) => s.remove())
    const s = document.createElement('script')
    s.setAttribute('data-test-build', '1')
    s.src = `/assets/${build}.js`
    document.head.appendChild(s)
  }
  afterEach(() => { document.head.querySelectorAll('script[data-test-build]').forEach((s) => s.remove()); sessionStorage.clear() })

  it('reads the build from the main script of a page', () => {
    expect(buildOf(page('index-CtMmP_ky'))).toBe('/assets/index-CtMmP_ky.js')
    expect(buildOf('<html>no script</html>')).toBeNull()
    expect(buildOf('<script src="/assets/App-vCC05V2Z.js"></script>')).toBeNull() // only the main script says which version it is
  })

  it('says yes when the network has a page with another main script, asking past every cache with the mark the worker lets through', async () => {
    runWith('index-OLD1')
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => page('index-NEW2') })
    vi.stubGlobal('fetch', fetchMock)
    expect(await hasNewerVersion()).toBe(true)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toMatch(/^\/\?taskflo-probe=\d+$/)
    expect(init.cache).toBe('no-store')
  })

  it('says no when it is the same version, when the answer is not a page, and when there is no network', async () => {
    runWith('index-SAME')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, text: async () => page('index-SAME') }))
    expect(await hasNewerVersion()).toBe(false)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, text: async () => page('index-NEW') }))
    expect(await hasNewerVersion()).toBe(false)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, text: async () => '<html>an error page</html>' }))
    expect(await hasNewerVersion()).toBe(false)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    expect(await hasNewerVersion()).toBe(false)
  })

  it('says yes only once for each new version, so a page that comes back old does not reload for ever', async () => {
    runWith('index-OLD1')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, text: async () => page('index-NEW2') }))
    expect(await hasNewerVersion()).toBe(true)
    expect(await hasNewerVersion()).toBe(false) // the reload brought the old page back (a slow network): leave it
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, text: async () => page('index-NEW3') }))
    expect(await hasNewerVersion()).toBe(true) // a still newer one is worth another try
  })

  it('does not look when the page was opened with no network', async () => {
    runWith('index-OLD1')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    ;(window as unknown as { __taskfloOffline?: boolean }).__taskfloOffline = true
    expect(await hasNewerVersion()).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
