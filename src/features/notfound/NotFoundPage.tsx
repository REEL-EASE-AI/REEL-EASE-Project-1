import { Link } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { NotFoundArt } from '../../components/ui/NotFoundArt'
import { MAIN } from '../landing/styles'
import { SiteHeader } from '../landing/SiteChrome'

/** An address that is not a page of Taskflo: the whole page, under the same header as the public pages. */
export function NotFoundPage() {
  return (
    <div className="min-h-app bg-page text-ink">
      <SiteHeader />
      <main className="mx-auto grid min-h-[calc(100dvh-49px)] max-w-[1200px] content-center justify-items-center gap-10 px-5 py-10 text-center">
        <h1 className="sr-only">Page not found</h1>
        <NotFoundArt />
        <Link to="/" className={`${MAIN} h-10 px-4 text-[14px]`}>Back to home</Link>
      </main>
    </div>
  )
}

/** An address under /app that is not a page of the app: shown inside the app, so the menus stay where they are, with the picture in the middle of what is left. */
export function NotFoundInApp() {
  return (
    <div className="grid min-h-[calc(100dvh-17.5rem)] short:min-h-0 content-center justify-items-center gap-10 text-center lg:min-h-full">
      <h1 className="sr-only">Page not found</h1>
      <NotFoundArt />
      <Link to="/app" className={`${MAIN} h-10 px-4 text-[14px]`}>Back to dashboard</Link>
    </div>
  )
}

/**
 * Where the page's data could not be loaded (the connection is down): the same picture in place of the page, with one button to try again.
 * What went wrong is read out to a screen reader, and is not drawn.
 */
export function PageUnavailable({ reason, onRetry }: { reason: string; onRetry: () => void }) {
  return (
    <div className="grid min-h-[calc(100dvh-17.5rem)] short:min-h-0 content-center justify-items-center gap-10 text-center lg:min-h-full">
      <p role="alert" className="sr-only">{reason}</p>
      <NotFoundArt />
      <Button variant="secondary" onClick={onRetry}>Try again</Button>
    </div>
  )
}
