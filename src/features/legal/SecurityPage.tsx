import { DocumentPage } from './DocumentPage'
import { SECURITY } from './securityContent'

/** The Security Policy, public, so it can be read before an account exists. */
export const SecurityPage = () => <DocumentPage id="security" doc={SECURITY} />
