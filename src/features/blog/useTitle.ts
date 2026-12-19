import { useEffect } from 'react'

/** The tab's title while a blog page is open: “Blog · Taskflo”, or the article's own. It goes back to “Taskflo” when the page closes. */
export function useTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} · Taskflo` : 'Taskflo'
    return () => { document.title = 'Taskflo' }
  }, [title])
}
