import { DocumentPage } from './DocumentPage'
import { PRIVACY } from './privacyContent'

/** The Privacy Policy, public, so it can be read before an account exists. */
export const PrivacyPage = () => <DocumentPage id="privacy" doc={PRIVACY} />
