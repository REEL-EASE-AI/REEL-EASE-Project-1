import { DocumentBody } from './DocumentBody'
import { TERMS_INTRO, TERMS_SECTIONS } from './termsContent'

/** The full Terms of Service. Used on the public Terms page. */
export function TermsDocument() {
  return <DocumentBody intro={TERMS_INTRO} sections={TERMS_SECTIONS} idPrefix="terms" />
}
