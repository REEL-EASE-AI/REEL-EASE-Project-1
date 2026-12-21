/** A refresh keeps the loading screen up at least this long, so that a fast one is still seen. */
export const MIN_RELOAD_MS = 900

/** Whether this page load is the person refreshing the page (and not opening a link or typing an address). */
export function openedByRefresh(): boolean {
  try {
    const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    return entry?.type === 'reload'
  } catch {
    return false
  }
}

export interface BootSteps<App> {
  /** The page was refreshed. */
  refreshed: boolean
  /** The page was opened with no network and must wait for one before it shows. */
  waitForNetwork: boolean
  /** Puts the loading screen up (the one loading screen of the app: see lib/loading.ts). */
  showLoader(atOnce: boolean): void
  loadApp(): Promise<App>
  /** Puts the app on the page, under the loading screen, and says when it is there and has taken the loading screen's holds of its own. */
  showApp(app: App): Promise<void>
  hideLoader(): void
  sleep(ms: number): Promise<void>
  untilNetwork(): Promise<void>
  reload(): void
}

/**
 * Starting the page: the loading screen comes up first, from the small part of the app that draws it, while the rest of the app is fetched
 * behind it. The app then goes on the page underneath, and the loading screen is lifted when nothing is holding it any more: the app's own
 * holds (the account, the data) have taken over from this one before it lets go, so it is one loading screen from start to end. A refresh
 * shows it at once and keeps it for at least MIN_RELOAD_MS; with no network it stays until the network is back (and if the rest of the app
 * could not be fetched, until it is back, and then the page is loaded again). Any other fast load shows nothing extra.
 */
export async function boot<App>(s: BootSteps<App>): Promise<void> {
  s.showLoader(s.refreshed || s.waitForNetwork)
  const holds: Array<Promise<unknown>> = []
  if (s.refreshed) holds.push(s.sleep(MIN_RELOAD_MS))
  if (s.waitForNetwork) holds.push(s.untilNetwork())
  let app: App
  try {
    app = await s.loadApp()
  } catch {
    await s.untilNetwork()
    s.reload()
    return
  }
  await s.showApp(app)
  await Promise.all(holds)
  s.hideLoader()
}
