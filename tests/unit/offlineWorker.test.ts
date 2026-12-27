// @vitest-environment node
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// Node's own modules, loaded the way the other tests load them (the project's type setup is the browser's).
let workerSource = ''
let runInNewContext: (code: string, sandbox: object) => unknown
beforeAll(async () => {
  const fs = await import(/* @vite-ignore */ 'node:' + 'fs')
  const vm = await import(/* @vite-ignore */ 'node:' + 'vm')
  const here = (import.meta as unknown as { dirname: string }).dirname
  workerSource = fs.readFileSync(`${here}/../../public/sw.js`, 'utf8') as string
  runInNewContext = vm.runInNewContext
})

const ORIGIN = 'https://taskflo.test'
const SHELL_HTML = '<!doctype html><html><head><title>Taskflo</title></head><body><div id="root"></div></body></html>'

/** A cache that lives in a Map, keyed by address, like the browser's. */
function fakeCaches() {
  const stores = new Map<string, Map<string, Response>>()
  /** How each copy was asked for when it was kept: without an origin (a plain address) or with one (a script or style tag marked crossorigin). */
  const how = new Map<string, string>()
  const keyOf = (k: string | { url: string }) => (typeof k === 'string' ? k : k.url)
  const modeOf = (k: string | { url: string; mode?: string }) => (typeof k === 'string' ? 'no-cors' : k.mode ?? 'no-cors')
  return {
    stores,
    api: {
      open: async (name: string) => {
        if (!stores.has(name)) stores.set(name, new Map())
        const m = stores.get(name)!
        return {
          put: async (k: string | { url: string }, v: Response) => { m.set(keyOf(k), v); how.set(`${name}|${keyOf(k)}`, modeOf(k)) },
          // Like the browser's: a copy whose answer says "Vary: Origin" is found only by a request asked the same way, unless told to ignore that.
          match: async (k: string | { url: string; mode?: string }, options?: { ignoreVary?: boolean }) => {
            const hit = m.get(keyOf(k))
            if (!hit) return undefined
            const varies = (hit.headers.get('vary') ?? '').toLowerCase().includes('origin')
            if (varies && !options?.ignoreVary && how.get(`${name}|${keyOf(k)}`) !== modeOf(k)) return undefined
            return hit.clone()
          },
          keys: async () => [...m.keys()].map((url) => ({ url })),
          delete: async (k: string | { url: string }) => m.delete(keyOf(k)),
        }
      },
      keys: async () => [...stores.keys()],
      delete: async (n: string) => stores.delete(n),
    },
  }
}

/** A response that says it came from this site, as the browser's do (a made one says "default"). */
function reply(body: string, type = 'text/html', status = 200, vary = false) {
  const res = new Response(body, { status, headers: vary ? { 'content-type': type, vary: 'Origin' } : { 'content-type': type } })
  Object.defineProperty(res, 'type', { value: 'basic' })
  return res
}

type Listener = (e: any) => void
function loadWorker(fetchImpl: (url: string, init?: unknown) => Promise<Response>) {
  const listeners: Record<string, Listener> = {}
  const caches = fakeCaches()
  const calls: string[] = []
  const shown: Array<{ title: string; options: Record<string, any> }> = []
  const windows: Array<{ url: string; focus: ReturnType<typeof vi.fn>; navigate?: ReturnType<typeof vi.fn> }> = []
  const opened: string[] = []
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, fn: Listener) => { listeners[type] = fn },
    skipWaiting: vi.fn(),
    registration: { showNotification: vi.fn(async (title: string, options: Record<string, any>) => { shown.push({ title, options }) }) },
    clients: {
      claim: vi.fn(async () => {}),
      matchAll: vi.fn(async () => windows),
      openWindow: vi.fn(async (url: string) => { opened.push(url) }),
    },
  }
  const fetchSpy = (input: string | { url: string }) => { const url = typeof input === 'string' ? input : input.url; calls.push(url); return fetchImpl(url) }
  runInNewContext(workerSource, {
    self, caches: caches.api, fetch: fetchSpy, Response, URL, Promise, Array, Error,
    setTimeout: (...a: Parameters<typeof setTimeout>) => globalThis.setTimeout(...a),
  })
  /** Sends the worker a request, and gives back what it answered with, or null when it left the request alone. */
  async function request(url: string, init: { method?: string; mode?: string } = {}) {
    const out: { answer: Promise<Response> | null } = { answer: null }
    const waits: Array<Promise<unknown>> = []
    listeners.fetch!({ request: { url, method: init.method ?? 'GET', mode: init.mode ?? 'no-cors' }, respondWith: (p: Promise<Response>) => { out.answer = p }, waitUntil: (p: Promise<unknown>) => waits.push(p) })
    const res = out.answer ? await out.answer : null
    await Promise.all(waits)
    return res
  }
  async function tell(message: unknown) {
    const waits: Array<Promise<unknown>> = []
    listeners.message!({ data: message, waitUntil: (p: Promise<unknown>) => waits.push(p) })
    await Promise.all(waits)
  }
  /** A message arrives from the server (web push); `data` is what it carried, as text, or nothing. */
  async function pushed(data?: string) {
    const waits: Array<Promise<unknown>> = []
    listeners.push!({ data: data === undefined ? null : { json: () => JSON.parse(data), text: () => data }, waitUntil: (p: Promise<unknown>) => waits.push(p) })
    await Promise.all(waits)
  }
  /** Somebody presses a notification that carried `data`. */
  async function clicked(data: unknown) {
    const waits: Array<Promise<unknown>> = []
    const notification = { close: vi.fn(), data }
    listeners.notificationclick!({ notification, waitUntil: (p: Promise<unknown>) => waits.push(p) })
    await Promise.all(waits)
    return notification
  }
  return { listeners, caches, calls, self, request, tell, pushed, clicked, shown, windows, opened }
}

describe('the offline worker', () => {
  beforeEach(() => { vi.useRealTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('keeps the page when it installs, takes over at once, and clears out copies from older versions when it starts', async () => {
    const w = loadWorker(async () => reply(SHELL_HTML))
    const waits: Array<Promise<unknown>> = []
    w.listeners.install!({ waitUntil: (p: Promise<unknown>) => waits.push(p) })
    await Promise.all(waits)
    expect(w.self.skipWaiting).toHaveBeenCalled()
    expect(await (await w.caches.api.open('taskflo-shell-3')).match('/__taskflo-shell')).toBeDefined()
    await w.caches.api.open('taskflo-old-0')
    const more: Array<Promise<unknown>> = []
    w.listeners.activate!({ waitUntil: (p: Promise<unknown>) => more.push(p) })
    await Promise.all(more)
    expect([...w.caches.stores.keys()].sort()).toEqual(['taskflo-shell-3'])
    expect(w.self.clients.claim).toHaveBeenCalled()
  })

  it('loads the open pages again, once, when it replaces an older version that kept its own copies', async () => {
    const w = loadWorker(async () => reply(SHELL_HTML))
    const open = { url: `${ORIGIN}/app/schedule`, focus: vi.fn(), navigate: vi.fn(async () => {}) }
    w.windows.push(open)
    await w.caches.api.open('taskflo-shell-1') // what the version before this one left behind
    await w.caches.api.open('taskflo-files-1')
    const waits: Array<Promise<unknown>> = []
    w.listeners.activate!({ waitUntil: (p: Promise<unknown>) => waits.push(p) })
    await Promise.all(waits)
    expect([...w.caches.stores.keys()]).toEqual([]) // the old copies are gone
    expect(w.self.clients.claim).toHaveBeenCalled()
    expect(open.navigate).toHaveBeenCalledTimes(1)
    expect(open.navigate).toHaveBeenCalledWith(`${ORIGIN}/app/schedule`)
  })

  it('does not load a page again when there was nothing old to clear (the first time it is ever installed, or a start that follows one)', async () => {
    const w = loadWorker(async () => reply(SHELL_HTML))
    const open = { url: `${ORIGIN}/`, focus: vi.fn(), navigate: vi.fn(async () => {}) }
    w.windows.push(open)
    await w.caches.api.open('taskflo-shell-3')
    const waits: Array<Promise<unknown>> = []
    w.listeners.activate!({ waitUntil: (p: Promise<unknown>) => waits.push(p) })
    await Promise.all(waits)
    expect(open.navigate).not.toHaveBeenCalled()
  })

  it('keeps the current page when a slow network answers late, so the next time it opens is the current one', async () => {
    let answer: (r: Response) => void = () => {}
    const w = loadWorker(() => new Promise<Response>((resolve) => { answer = resolve }))
    const cache = await w.caches.api.open('taskflo-shell-3')
    await cache.put('/__taskflo-shell', reply('<html><head></head><body>the old copy</body></html>'))
    vi.useFakeTimers()
    const waits: Array<Promise<unknown>> = []
    const out: { answer: Promise<Response> | null } = { answer: null }
    w.listeners.fetch!({ request: { url: `${ORIGIN}/app`, method: 'GET', mode: 'navigate' }, respondWith: (p: Promise<Response>) => { out.answer = p }, waitUntil: (p: Promise<unknown>) => waits.push(p) })
    await vi.advanceTimersByTimeAsync(4100)
    const served = await out.answer!
    expect(await served.text()).toContain('the old copy') // not waiting any longer: the kept copy is what opens
    answer(reply('<html><head></head><body>the current page</body></html>')) // the network answers at last
    await Promise.all(waits)
    vi.useRealTimers()
    expect(await (await cache.match('/__taskflo-shell'))!.text()).toContain('the current page')
  })

  it('leaves alone anything that is not a GET for this site, the worker itself, and the request that asks whether the network is there', async () => {
    const w = loadWorker(async () => reply('x'))
    expect(await w.request(`${ORIGIN}/api/thing`, { method: 'POST' })).toBeNull()
    expect(await w.request('https://voupibwspblyadoklvav.supabase.co/rest/v1/tasks')).toBeNull()
    expect(await w.request('https://fonts.example.com/f.woff2')).toBeNull()
    expect(await w.request(`${ORIGIN}/sw.js`)).toBeNull()
    expect(await w.request(`${ORIGIN}/favicon-32.png?taskflo-probe=123`)).toBeNull()
    expect(w.calls).toEqual([])
  })

  describe('opening a page', () => {
    it('gives what the network gives, and keeps a copy of it', async () => {
      const w = loadWorker(async () => reply(SHELL_HTML))
      const res = await w.request(`${ORIGIN}/`, { mode: 'navigate' })
      expect(await res!.text()).toBe(SHELL_HTML)
      expect(await (await w.caches.api.open('taskflo-shell-3')).match('/__taskflo-shell')).toBeDefined()
    })

    it('with no network, gives the kept copy with a flag put into it, for every address, so the page knows it is waiting for the network', async () => {
      let up = true
      const w = loadWorker(async () => { if (!up) throw new TypeError('Failed to fetch'); return reply(SHELL_HTML) })
      await w.request(`${ORIGIN}/`, { mode: 'navigate' })
      up = false
      for (const path of ['/', '/app/tasks', '/blog']) {
        const res = await w.request(`${ORIGIN}${path}`, { mode: 'navigate' })
        expect(res!.status).toBe(200)
        const html = await res!.text()
        expect(html).toContain('<head><script>window.__taskfloOffline=true</script><title>')
        expect(html).toContain('<div id="root"></div>')
      }
    })

    it('does not flag a page that came from the network', async () => {
      const w = loadWorker(async () => reply(SHELL_HTML))
      expect(await (await w.request(`${ORIGIN}/`, { mode: 'navigate' }))!.text()).not.toContain('__taskfloOffline')
    })

    it('with no network and no copy (never opened before), leaves the browser to show its own page', async () => {
      const w = loadWorker(async () => { throw new TypeError('Failed to fetch') })
      const res = await w.request(`${ORIGIN}/`, { mode: 'navigate' })
      expect(res!.type).toBe('error')
    })

    it('treats a network that does not answer for a few seconds as no network', async () => {
      vi.useFakeTimers()
      let up = true
      const w = loadWorker(() => (up ? Promise.resolve(reply(SHELL_HTML)) : new Promise<Response>(() => {})))
      await w.request(`${ORIGIN}/`, { mode: 'navigate' })
      up = false
      const pending = w.request(`${ORIGIN}/`, { mode: 'navigate' })
      await vi.advanceTimersByTimeAsync(4100)
      await vi.advanceTimersByTimeAsync(30_000) // the worker stops waiting for the late answer, which never came
      expect(await (await pending)!.text()).toContain('__taskfloOffline')
    })

    it('does not keep an error page as the copy', async () => {
      const w = loadWorker(async () => reply('Not found', 'text/html', 404))
      await w.request(`${ORIGIN}/`, { mode: 'navigate' })
      expect(await (await w.caches.api.open('taskflo-shell-3')).match('/__taskflo-shell')).toBeUndefined()
    })
  })

  describe('the files a page loads', () => {
    it('serves a file of /assets/ from its copy without asking the network, as its name changes with what is in it', async () => {
      const w = loadWorker(async () => reply('console.log(1)', 'text/javascript'))
      await w.request(`${ORIGIN}/assets/app-abc123.js`)
      await w.request(`${ORIGIN}/assets/app-abc123.js`)
      expect(w.calls).toEqual([`${ORIGIN}/assets/app-abc123.js`])
    })

    it('asks the network first for any other file, and uses its copy only when there is no network', async () => {
      let up = true
      const w = loadWorker(async () => { if (!up) throw new TypeError('x'); return reply('icon', 'image/png') })
      await w.request(`${ORIGIN}/icon-192.png`)
      await w.request(`${ORIGIN}/icon-192.png`)
      expect(w.calls).toHaveLength(2)
      up = false
      expect(await (await w.request(`${ORIGIN}/icon-192.png`))!.text()).toBe('icon')
      await expect(w.request(`${ORIGIN}/never-loaded.png`)).rejects.toThrow()
    })

    it('finds its copy for the page’s own scripts and styles (asked with an origin) even where the server says its answers "Vary: Origin", so the page opens with no network', async () => {
      let up = true
      const w = loadWorker(async () => { if (!up) throw new TypeError('x'); return reply('console.log(1)', 'text/javascript', 200, true) })
      await w.tell({ type: 'keep', urls: [`${ORIGIN}/assets/index-aaa.js`] }) // kept from the page's list, asked without an origin
      up = false
      const res = await w.request(`${ORIGIN}/assets/index-aaa.js`, { mode: 'cors' }) // and the script tag asks with one
      expect(await res!.text()).toBe('console.log(1)')
      expect(w.calls).toEqual([`${ORIGIN}/assets/index-aaa.js`]) // the network was asked once, to keep it, and not again
    })

    it('finds its copy of a file that is not in /assets/ the same way, when the network is gone', async () => {
      let up = true
      const w = loadWorker(async () => { if (!up) throw new TypeError('x'); return reply('icon', 'image/png', 200, true) })
      await w.request(`${ORIGIN}/icon-192.png`) // kept as it was loaded: asked without an origin
      up = false
      expect(await (await w.request(`${ORIGIN}/icon-192.png`, { mode: 'cors' }))!.text()).toBe('icon')
    })

    it('keeps only whole, successful answers', async () => {
      const w = loadWorker(async () => reply('nope', 'text/plain', 404))
      await w.request(`${ORIGIN}/assets/missing.js`)
      expect(await (await w.caches.api.open('taskflo-files-3')).keys()).toEqual([])
    })

    it('never keeps the page in place of a script: a host that answers a file of an old version with the page (200, text/html) would break the app for good', async () => {
      const w = loadWorker(async () => reply('<!doctype html><html></html>', 'text/html'))
      await w.request(`${ORIGIN}/assets/App-old.js`)
      await w.tell({ type: 'keep', urls: [`${ORIGIN}/assets/index-old.js`] })
      const keys = (await (await w.caches.api.open('taskflo-files-3')).keys()).map((k) => k.url).filter((u) => u.startsWith('http'))
      expect(keys).toEqual([])
      const again = await w.request(`${ORIGIN}/assets/App-old.js`)
      expect(w.calls.filter((u) => u.endsWith('App-old.js'))).toHaveLength(2) // asked of the network each time, not answered from a copy
      expect(again).toBeDefined()
    })
  })

  describe('a reminder sent by the server', () => {
    const worker = () => loadWorker(async () => reply('x'))

    it('is shown at once as a notification from Taskflo, with the reminder as its text, its id as its tag, and the app as where it leads', async () => {
      const w = worker()
      await w.pushed(JSON.stringify({ title: 'Taskflo', body: 'Call Sandra', tag: 'r-1', url: '/app' }))
      expect(w.shown).toEqual([{ title: 'Taskflo', options: { body: 'Call Sandra', icon: '/icon-192.png', data: { url: '/app' }, tag: 'r-1' } }])
    })

    it('is always shown, even when it carried nothing readable: a browser that is sent something and shows nothing may stop allowing it', async () => {
      for (const data of [undefined, 'not json at all', '{}', '[]', 'null']) {
        const w = worker()
        await w.pushed(data)
        expect(w.shown).toHaveLength(1)
        expect(w.shown[0]!.title).toBe('Taskflo')
        expect(w.shown[0]!.options.data).toEqual({ url: '/app' })
        expect(w.shown[0]!.options.body).toBe('')
        expect('tag' in w.shown[0]!.options).toBe(false)
      }
    })

    it('keeps it to a line and a reasonable length, and never trusts the address it leads to: only a place on this site', async () => {
      const w = worker()
      await w.pushed(JSON.stringify({ title: 'T'.repeat(500), body: 'a\n\n   b ' + 'x'.repeat(900), tag: 't'.repeat(500), url: 'https://evil.example/steal' }))
      const { title, options } = w.shown[0]!
      expect(title.length).toBe(80)
      expect(options.body.startsWith('a b x')).toBe(true)
      expect(options.body.length).toBe(300)
      expect(options.tag.length).toBe(100)
      expect(options.data.url).toBe('/app')
      for (const url of ['//evil.example', 'javascript:alert(1)', 42, null, '']) {
        const v = worker()
        await v.pushed(JSON.stringify({ body: 'x', url }))
        expect(v.shown[0]!.options.data.url).toBe('/app')
      }
      const ok = worker()
      await ok.pushed(JSON.stringify({ body: 'x', url: '/app/settings' }))
      expect(ok.shown[0]!.options.data.url).toBe('/app/settings')
    })

    it('opens Taskflo when pressed: the window that is already open if there is one, a new one if not, and closes the notification either way', async () => {
      const none = worker()
      const n1 = await none.clicked({ url: '/app' })
      expect(n1.close).toHaveBeenCalled()
      expect(none.opened).toEqual([`${ORIGIN}/app`])
      const open = worker()
      open.windows.push({ url: 'https://elsewhere.example/', focus: vi.fn() }, { url: `${ORIGIN}/app/schedule`, focus: vi.fn(async () => {}) })
      await open.clicked({ url: '/app' })
      expect(open.windows[0]!.focus).not.toHaveBeenCalled() // another site's window is not ours to bring forward
      expect(open.windows[1]!.focus).toHaveBeenCalled()
      expect(open.opened).toEqual([])
    })

    it('opens the app even when the notification carries no address, and keeps to this site when it does', async () => {
      const w = worker()
      await w.clicked(undefined)
      expect(w.opened).toEqual([`${ORIGIN}/app`])
      const v = worker()
      await v.clicked({ url: 'https://evil.example/x' })
      expect(v.opened).toEqual([`${ORIGIN}/app`]) // an address on another site is not taken at its word...
    })
  })

  describe('the files the page says it used', () => {
    it('keeps them for a refresh with no network, and not what is on another address', async () => {
      const w = loadWorker(async (url) => reply(`body of ${url}`, 'text/plain'))
      await w.tell({ type: 'keep', urls: [`${ORIGIN}/assets/index-aaa.js`, `${ORIGIN}/assets/logo-1.png`, 'https://other.example/x.js', `${ORIGIN}/sw.js`, `${ORIGIN}/favicon-32.png?taskflo-probe=1`, 'not a url'] })
      const keys = (await (await w.caches.api.open('taskflo-files-3')).keys()).map((k) => k.url).filter((u) => u.startsWith('http'))
      expect(keys.sort()).toEqual([`${ORIGIN}/assets/index-aaa.js`, `${ORIGIN}/assets/logo-1.png`])
    })

    it('does not fetch again what it has', async () => {
      const w = loadWorker(async () => reply('x', 'text/plain'))
      const urls = [`${ORIGIN}/assets/index-aaa.js`, `${ORIGIN}/assets/logo-1.png`]
      await w.tell({ type: 'keep', urls })
      await w.tell({ type: 'keep', urls })
      expect(w.calls).toHaveLength(2)
    })

    it('drops the files of the old version of the app when a new one (a new main script) is opened, so they do not pile up', async () => {
      const w = loadWorker(async () => reply('x', 'text/plain'))
      await w.tell({ type: 'keep', urls: [`${ORIGIN}/assets/index-aaa.js`, `${ORIGIN}/assets/old-picture.png`] })
      await w.tell({ type: 'keep', urls: [`${ORIGIN}/assets/index-bbb.js`, `${ORIGIN}/assets/new-picture.png`] })
      const keys = (await (await w.caches.api.open('taskflo-files-3')).keys()).map((k) => k.url).filter((u) => u.startsWith('http'))
      expect(keys.sort()).toEqual([`${ORIGIN}/assets/index-bbb.js`, `${ORIGIN}/assets/new-picture.png`])
    })

    it('ignores any other message', async () => {
      const w = loadWorker(async () => reply('x'))
      await w.tell({ type: 'something else', urls: [`${ORIGIN}/assets/index-aaa.js`] })
      await w.tell(undefined)
      expect(w.calls).toEqual([])
    })
  })
})
