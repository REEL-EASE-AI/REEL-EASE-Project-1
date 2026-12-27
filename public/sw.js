/*
 * Taskflo's offline shell. After a first visit, a refresh with no network still opens the app (and says so to the page, which keeps the loading
 * screen up for seven seconds and then shows its 404 page: see src/lib/connection.ts) instead of the browser's own "no internet" page.
 *
 * It only ever touches this site's own files: the pages, and what they load. Nothing from another address (the account service, the model) and
 * nothing but GET is kept or answered, so no one's data is stored here.
 */
// The numbers go up when a new worker has to throw away what an older one kept (a copy of the app that is too old to be the right one): the
// first time the new worker starts it clears the caches of the old name, and reloads the pages it has taken over, once, to get the current app.
const SHELL = 'taskflo-shell-3' // the page every address opens: one copy, replaced each time the network gives a newer one
const FILES = 'taskflo-files-3' // the scripts, styles, fonts and pictures that page loads
const SHELL_KEY = '/__taskflo-shell'
const BUILD_KEY = '/__taskflo-build'
const WAIT_MS = 4000 // a network that has not answered in this long is treated as no network, for opening a page
const LATE_MS = 30000 // and one that answers after that, but within this long, still has its page kept for next time
// Put into the copy of the page when it is served without the network, so the page knows it is waiting for one.
const FLAG = '<script>window.__taskfloOffline=true</script>'

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(fetch('/', { cache: 'reload' }).then((res) => keepShell(res)).catch(() => {}))
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter((n) => n !== SHELL && n !== FILES)
    await Promise.all(old.map((n) => caches.delete(n)))
    await self.clients.claim()
    // Copies from an older version were just thrown away. A page that is open was loaded from one of them, so it is loaded again, once.
    if (old.length > 0) {
      for (const w of await self.clients.matchAll({ type: 'window' })) {
        try { await w.navigate(w.url) } catch { /* it stays as it is, and the next visit is the current one */ }
      }
    }
  })())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname === '/sw.js') return
  // A request that carries this goes straight to the network: it is how the page finds out whether the network is there.
  if (url.searchParams.has('taskflo-probe')) return
  if (request.mode === 'navigate') {
    event.respondWith(openPage(event, request))
    return
  }
  event.respondWith(loadFile(request))
})

// A reminder arrives from the server (web push), whether or not Taskflo is open. It is always shown: a browser that is sent something and shows
// nothing may stop allowing it. The reminder's id is the tag, so the one the open page shows for the same reminder is the same notification.
self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = {} }
  if (!data || typeof data !== 'object' || Array.isArray(data)) data = {}
  const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
  const options = {
    body: text(data.body, 300),
    icon: '/icon-192.png',
    data: { url: typeof data.url === 'string' && data.url.startsWith('/') && !data.url.startsWith('//') ? data.url : '/app' },
  }
  if (text(data.tag, 100)) options.tag = text(data.tag, 100)
  event.waitUntil(self.registration.showNotification(text(data.title, 80) || 'Taskflo', options))
})

// Pressing the notification opens Taskflo: the window that is already open, or a new one.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  // Only ever somewhere on this site.
  let target = new URL('/app', self.location.origin)
  try {
    const wanted = new URL((event.notification.data && event.notification.data.url) || '/app', self.location.origin)
    if (wanted.origin === self.location.origin) target = wanted
  } catch { /* the default */ }
  target = target.href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const mine = windows.find((w) => new URL(w.url).origin === self.location.origin)
      if (mine) return mine.focus()
      return self.clients.openWindow(target)
    }),
  )
})

// The page says which files it has loaded, so they are here the next time there is no network, even those it loaded before this worker took over.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'keep' && Array.isArray(event.data.urls)) event.waitUntil(keepFiles(event.data.urls))
})

async function keepShell(res) {
  if (!res || res.status !== 200 || !(res.headers.get('content-type') || '').includes('text/html')) return
  const cache = await caches.open(SHELL)
  await cache.put(SHELL_KEY, res.clone())
}

async function openPage(event, request) {
  const network = fetch(request)
  network.catch(() => {}) // if it fails after the wait is over, that is not an error of its own
  try {
    const res = await Promise.race([
      network,
      new Promise((_, no) => setTimeout(() => no(new Error('slow')), WAIT_MS)),
    ])
    event.waitUntil(keepShell(res.clone()).catch(() => {}))
    return res
  } catch {
    // The network may only be slow: when its answer does come it is kept, so the next time the page opens it is the current one, not this copy.
    const late = Promise.race([network, new Promise((_, no) => setTimeout(() => no(new Error('gave up')), LATE_MS))])
    event.waitUntil(late.then((res) => keepShell(res)).catch(() => {}))
    const cache = await caches.open(SHELL)
    const copy = await cache.match(SHELL_KEY)
    if (!copy) return Response.error() // never opened with a network: the browser's own page, as before
    const html = (await copy.text()).replace('<head>', `<head>${FLAG}`)
    return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } })
  }
}

// A copy is found by its address alone. Servers (Vite's among them) say their answers "Vary: Origin", and the page's own scripts and styles
// ask with an origin (they are crossorigin) while the copy was kept without one: matched strictly, the copy would not be found, and the page
// would stay blank with no network.
const ANY = { ignoreVary: true }

// A file of the app is never a page. When an old script is asked for after a new version went up, the host may answer with the page instead (200, text/html):
// kept, that answer would stand in for the script from then on and the app would never start again.
function keepable(url, res) {
  if (res.status !== 200 || res.type !== 'basic') return false
  return !(new URL(url).pathname.startsWith('/assets/') && (res.headers.get('content-type') || '').includes('text/html'))
}

async function loadFile(request) {
  const cache = await caches.open(FILES)
  // Files in /assets/ have the hash of what is in them in their name, so a copy is always the right one.
  if (new URL(request.url).pathname.startsWith('/assets/')) {
    const hit = await cache.match(request, ANY)
    if (hit) return hit
  }
  try {
    const res = await fetch(request)
    if (keepable(request.url, res)) cache.put(request, res.clone()).catch(() => {})
    return res
  } catch (err) {
    const hit = await cache.match(request, ANY)
    if (hit) return hit
    throw err
  }
}

async function keepFiles(urls) {
  const mine = urls.filter((u) => {
    try {
      const url = new URL(u, self.location.origin)
      return url.origin === self.location.origin && url.pathname !== '/sw.js' && !url.searchParams.has('taskflo-probe')
    } catch {
      return false
    }
  })
  const cache = await caches.open(FILES)
  // A new version of the app has a new main script. Copies of the old version's files are dropped, so they do not pile up.
  const build = mine.find((u) => /\/assets\/index-[^/]+\.js$/.test(u))
  if (build) {
    const before = await cache.match(BUILD_KEY)
    if (!before || (await before.text()) !== build) {
      for (const key of await cache.keys()) await cache.delete(key)
      await cache.put(BUILD_KEY, new Response(build))
    }
  }
  await Promise.all(mine.map(async (u) => {
    try {
      if (await cache.match(u, ANY)) return
      const res = await fetch(u)
      if (keepable(u, res)) await cache.put(u, res)
    } catch { /* kept next time */ }
  }))
}
