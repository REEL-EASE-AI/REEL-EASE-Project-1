/**
 * When Google or Discord sends the person back without signing them in, Supabase says why in the address, in the query or in the part
 * after the #: `error` (what kind), `error_code` and `error_description` (the words). This turns that into one plain sentence, or null
 * when the address carries no error.
 */
export function providerErrorFrom(search: string, hash: string): string | null {
  const q = new URLSearchParams(search)
  const h = new URLSearchParams(hash.replace(/^#/, ''))
  const get = (key: string) => q.get(key) ?? h.get(key) ?? ''
  const kind = get('error')
  const code = get('error_code')
  const words = get('error_description')
  if (!kind && !code && !words) return null
  const all = `${kind} ${code} ${words}`

  if (/denied|cancel/i.test(all)) return 'The sign-in was cancelled, so you are not signed in'
  // The provider did not give a verified email, or Supabase would not trust the one it gave.
  if (/needs_verification|unverified/i.test(all)) return 'Verify the email on that account with the provider, then try again'
  if (/getting user email|no email|email.*(missing|not provided)/i.test(all)) return 'That account has no email to sign up with. Add and verify one with the provider, then try again'
  if (/signup_disabled|signups? (not allowed|disabled)/i.test(all)) return 'New accounts cannot be made right now'
  if (/bad_oauth_state|flow.?state|\bstate\b/i.test(all)) return 'That sign-in ran out of time or was opened twice. Try again'
  if (/over_request_rate_limit|rate limit|too many/i.test(all)) return 'Too many tries. Wait a minute and try again'
  return 'The sign-in did not work. Try again, or use your email and password'
}
