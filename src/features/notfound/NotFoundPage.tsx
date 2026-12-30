import { Link } from 'react-router-dom'
import { DotWave } from '../../components/ui/DotWave'
import { Button } from '../../components/ui/Button'
import { NotFoundArt } from '../../components/ui/NotFoundArt'
import { MAIN } from '../landing/styles'
import { SiteHeader } from '../landing/SiteChrome'

/** An address that is not a page of Taskflo: the whole page, under the same header as the public pages. */
export function NotFoundPage() {
  return (
    <div className="isolate min-h-app bg-page text-ink">
      <DotWave />
      <SiteHeader />
      <main className="mx-auto grid min-h-[calc(100dvh-49px)] max-w-[1200px] content-center justify-items-center gap-10 px-5 py-10 text-center">
        <h1 className="sr-only">Page not found</h1>
        <NotFoundArt />
        <Link to="/" className={`${MAIN} h-10 px-4 text-[14px]`}>Back to home</Link>
      </main>
    </div>
  )
}

/** Over the whole screen, the top bar and the sidebar (or the tab bar) included, and under only the assistant's button: there is nothing in the menus to go to from here. */
const COVER = 'fixed inset-0 z-[35] grid content-center justify-items-center gap-10 overflow-y-auto bg-page px-5 text-center'

/** An address under /app that is not a page of the app: the picture covers the app, bars and all, with one way back. */
export function NotFoundInApp() {
  return (
    <div className={COVER}>
      <h1 className="sr-only">Page not found</h1>
      <NotFoundArt />
      <Link to="/app" className={`${MAIN} h-10 px-4 text-[14px]`}>Back to dashboard</Link>
    </div>
  )
}

/**
 * Where the page's data could not be loaded (the connection is down): the same picture over the whole app, with one button to try again.
 * What went wrong is read out to a screen reader, and is not drawn.
 */
export function PageUnavailable({ reason, onRetry }: { reason: string; onRetry: () => void }) {
  return (
    <div className={COVER}>
      <p role="alert" className="sr-only">{reason}</p>
      <NotFoundArt />
      <Button variant="secondary" onClick={onRetry}>Try again</Button>
    </div>
  )
}
