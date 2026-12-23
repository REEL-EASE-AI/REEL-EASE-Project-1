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

/** The same new message, as Gmail's own compose window (it opens in the browser, so it needs no mail app on the computer). */
export const gmailCompose = (to: string, subject = 'Taskflo support'): string =>
  `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(subject)}`

/** A phone or a tablet: nothing there can hover. */
const onTouchScreen = (): boolean => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(hover: none)').matches

/**
 * What a link that writes to the team needs, to spread onto an <a>: where it goes and how it opens.
 * On a computer, a mailto: link does nothing when no mail app has been set up, so it opens Gmail's compose window in a new tab instead, to the support address.
 * On a phone or a tablet, it is the mailto: link, which opens the device's own mail app.
 */
export function supportLink(to: string, subject = 'Taskflo support'): { href: string; target?: '_blank'; rel?: string } {
  return onTouchScreen() ? { href: supportMailto(to, subject) } : { href: gmailCompose(to, subject), target: '_blank', rel: 'noopener noreferrer' }
}
