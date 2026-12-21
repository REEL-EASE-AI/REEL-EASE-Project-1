import { afterEach, describe, expect, it, vi } from 'vitest'
import { networkReachable, openedOffline, untilNetwork } from '../../src/lib/offline'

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
