import { describe, expect, it } from 'vitest'
import { providerErrorFrom } from '../../src/lib/providerError'

const GENERIC = 'The sign-in did not work. Try again, or use your email and password'

describe('why a sign-in with Google or Discord came back without signing the person in', () => {
  it('says nothing when the address carries no error', () => {
    expect(providerErrorFrom('', '')).toBeNull()
    expect(providerErrorFrom('?foo=bar', '#access_token=abc')).toBeNull()
  })

  it('reads the error from the query, or from the part after the #', () => {
    const q = '?error=access_denied&error_code=access_denied&error_description=The+resource+owner+denied+the+request'
    expect(providerErrorFrom(q, '')).toBe('The sign-in was cancelled, so you are not signed in')
    expect(providerErrorFrom('', q.replace('?', '#'))).toBe('The sign-in was cancelled, so you are not signed in')
  })

  it('tells someone whose provider email is not verified, or missing, what to fix there', () => {
    expect(providerErrorFrom('', '#error=server_error&error_code=provider_email_needs_verification&error_description=Unverified+email+with+discord')).toBe('Verify the email on that account with the provider, then try again')
    expect(providerErrorFrom('?error=server_error&error_code=unexpected_failure&error_description=Error+getting+user+email+from+external+provider', '')).toBe('That account has no email to sign up with. Add and verify one with the provider, then try again')
  })

  it('names an expired sign-in, a closed sign-up and a rate limit, each in plain words', () => {
    expect(providerErrorFrom('?error=invalid_request&error_code=bad_oauth_state&error_description=OAuth+state+is+invalid', '')).toBe('That sign-in ran out of time or was opened twice. Try again')
    expect(providerErrorFrom('?error=access_error&error_code=signup_disabled&error_description=Signups+not+allowed', '')).toBe('New accounts cannot be made right now')
    expect(providerErrorFrom('?error=server_error&error_code=over_request_rate_limit&error_description=Too+many+requests', '')).toBe('Too many tries. Wait a minute and try again')
  })

  it('falls back to one honest line for anything else, such as a code the provider would not swap', () => {
    expect(providerErrorFrom('?error=server_error&error_code=unexpected_failure&error_description=Unable+to+exchange+external+code', '')).toBe(GENERIC)
    expect(providerErrorFrom('?error=server_error', '')).toBe(GENERIC)
  })

  it('does not take words that only contain "rate" or "state" for those errors', () => {
    expect(providerErrorFrom('?error=server_error&error_description=Unable+to+generate+a+statement', '')).toBe(GENERIC)
  })
})
