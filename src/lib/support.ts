/**
 * The address "Email support" in the Help panel writes to. It is set with `VITE_SUPPORT_EMAIL` (an address anyone may see, not a
 * secret). When it is not set, or is not a plain address, there is no such button and the panel says what is true instead.
 */
export function supportEmail(): string {
  const v = String(import.meta.env.VITE_SUPPORT_EMAIL ?? '').trim()
  return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(v) ? v : ''
}

/** A new message to that address with a subject, and nothing about the person or their account: they write what they want to say. */
export const supportMailto = (to: string, subject = 'Taskflo support'): string => `mailto:${to}?subject=${encodeURIComponent(subject)}`
