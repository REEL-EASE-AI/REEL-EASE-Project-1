import { DotWave } from '../../components/ui/DotWave'
import { supportEmail, supportLink } from '../../lib/support'
import { useTitle } from '../blog/useTitle'
import { SiteFooter, SiteHeader } from '../landing/SiteChrome'
import { DocumentBody } from './DocumentBody'
import type { Section } from './termsContent'

/** The words of one of the pages that explain Taskflo: a title, the day it was last changed, an introduction and its sections. */
export interface DocumentContent {
  title: string
  /** The day it was last changed, as people read it ("21 December 2026"). */
  updated: string
  intro: string
  sections: Section[]
  /** What the subject of a message to the team says when it is written from this page. */
  subject: string
}

/**
 * A public page for one such document, under the same top bar and footer as the home page, so it can be read without an account and
 * the footer leads to the others. The team's address closes the page when one is set; when none is, the page says nothing about it.
 */
export function DocumentPage({ id, doc }: { id: string; doc: DocumentContent }) {
  useTitle(doc.title)
  const to = supportEmail()
  return (
    <div className="isolate min-h-app bg-page text-ink">
      <DotWave />
      <SiteHeader />
      <main className="mx-auto w-full max-w-[720px] px-5 pb-24 pt-10 sm:px-8 sm:pt-14">
        <h1 className="text-[34px] font-semibold leading-[1.15]">{doc.title}</h1>
        <p className="mt-3 text-[14px] text-ink3">Last updated {doc.updated}</p>
        <div className="mt-8"><DocumentBody intro={doc.intro} sections={doc.sections} idPrefix={id} /></div>
        {to && (
          <p className="mt-12 border-t border-line pt-6 text-[15px] leading-7 text-ink2">
            Questions about this page? Write to <a {...supportLink(to, doc.subject)} className="font-medium text-accent hover:underline">{to}</a>.
          </p>
        )}
      </main>
      <SiteFooter />
    </div>
  )
}
