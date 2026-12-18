import { isValidZone } from './timezones'

/**
 * Preferences that follow the account. What is saved is always read back through `normalisePreferences`, so a missing or damaged
 * value means the default and never breaks a screen.
 */
export interface Preferences {
  /** No longer used: ORA makes a change as soon as it is asked, so nothing waits for approval and there is nothing to call out. Kept so what was saved earlier still reads. */
  oraNotify: boolean
  /** Whether a reminder that falls due is announced (by a notification on this device, or by email: each also needs its own switch). */
  reminderNotify: boolean
  /** Email a reminder when it falls due. Off until turned on, and only possible when the server can really send email. */
  emailNotify: boolean
  /** The time zone to show days and times in, by name ("Europe/London"). Empty means the device's own. */
  timeZone: string
}

export const DEFAULT_PREFERENCES: Preferences = { oraNotify: true, reminderNotify: true, emailNotify: false, timeZone: '' }

export function normalisePreferences(raw: unknown): Preferences {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const d = DEFAULT_PREFERENCES
  const flag = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback)
  return { oraNotify: flag(r.oraNotify, d.oraNotify), reminderNotify: flag(r.reminderNotify, d.reminderNotify), emailNotify: flag(r.emailNotify, d.emailNotify), timeZone: isValidZone(r.timeZone) ? r.timeZone : '' }
}
