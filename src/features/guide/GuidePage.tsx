import { DocumentPage } from '../legal/DocumentPage'
import { GUIDE } from './guideContent'

/** The User guide, public, so it can be read before an account exists. */
export const GuidePage = () => <DocumentPage id="guide" doc={GUIDE} />
