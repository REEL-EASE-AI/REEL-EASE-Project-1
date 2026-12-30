import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { ConnectionLost } from './components/ui/ConnectionLost'
import { LoadingOverlay } from './components/ui/DotLoader'
import './styles/index.css'
import { applyTheme, readTheme } from './hooks/useTheme'
import { boot, openedByRefresh } from './lib/boot'
import { watchNetwork } from './lib/connection'
import { hold, release } from './lib/loading'
import { openedOffline, registerOfflineShell, untilNetwork } from './lib/offline'
import { installPullToRefresh } from './lib/pullToRefresh'
import { installThinScroll } from './lib/thinScroll'

try { applyTheme(readTheme()) } catch { /* ignore */ }

// The thin scroll bar, for every scrolling area and the page itself.
installThinScroll()

// Pulling the page down from the top, on a touch screen, stretches it like a rubber band and loads it again (see lib/pullToRefresh.ts).
installPullToRefresh()

// Keeps a copy of the app, so that a refresh with no network still opens it (built app only).
registerOfflineShell()

// The loading screen, and the 404 page that follows it when there is no network, have a root of their own, so nothing the app does can replace them or
// start them over (see lib/loading.ts and lib/connection.ts).
const cover = document.createElement('div')
document.body.appendChild(cover)
createRoot(cover).render(<><LoadingOverlay /><ConnectionLost /></>)

const root = createRoot(document.getElementById('root')!)

/** Says when the app has been put on the page and has taken its own holds of the loading screen (layout effects run before this one). */
function Mounted({ done }: { done: () => void }) {
  useEffect(() => { done() }, [done])
  return null
}

// With no network, at any address, the loading screen stays up for seven seconds and then the 404 page takes its place; it does the same if the
// network goes while the page is open. When the network is back the page is loaded again (see lib/connection.ts).
watchNetwork(openedOffline())

// The loading screen comes up first, from this small file, while the rest of the app is fetched behind it (see lib/boot.ts).
void boot({
  refreshed: openedByRefresh(),
  showLoader: (atOnce) => hold('boot', atOnce),
  loadApp: () => import('./app/App').then((m) => m.App),
  showApp: (App) => new Promise<void>((done) => root.render(<StrictMode><App /><Mounted done={done} /></StrictMode>)),
  hideLoader: () => release('boot'),
  sleep: (ms) => new Promise((done) => window.setTimeout(done, ms)),
  untilNetwork,
  reload: () => window.location.reload(),
})
