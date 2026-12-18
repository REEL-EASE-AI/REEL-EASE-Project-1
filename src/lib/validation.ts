export const LIST_NAME_MAX = 80
export const TASK_TEXT_MAX = 500

export interface Checked {
  ok: boolean
  value: string
  error?: string
}

export function checkListName(raw: string): Checked {
  const value = raw.trim()
  if (!value) return { ok: false, value, error: 'Enter a list name' }
  if (value.length > LIST_NAME_MAX) return { ok: false, value, error: `List names can be up to ${LIST_NAME_MAX} characters` }
  return { ok: true, value }
}

export function checkTaskText(raw: string): Checked {
  const value = raw.trim()
  if (!value) return { ok: false, value, error: 'Enter what needs doing' }
  if (value.length > TASK_TEXT_MAX) return { ok: false, value, error: `Tasks can be up to ${TASK_TEXT_MAX} characters` }
  return { ok: true, value }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function checkEmail(raw: string): Checked {
  const value = raw.trim()
  if (!value) return { ok: false, value, error: 'Enter your email' }
  if (!EMAIL.test(value)) return { ok: false, value, error: 'Enter a valid email address' }
  return { ok: true, value }
}

export const USERNAME_MIN = 3
export const USERNAME_MAX = 20

/** A username: lowercase letters, digits and underscores. Typing capitals is allowed and they are lowered. Empty means "none". */
export function checkUsername(raw: string): Checked {
  const value = raw.trim().toLowerCase()
  if (!value) return { ok: true, value }
  if (value.length < USERNAME_MIN || value.length > USERNAME_MAX) return { ok: false, value, error: `Use ${USERNAME_MIN} to ${USERNAME_MAX} characters` }
  if (!/^[a-z0-9_]+$/.test(value)) return { ok: false, value, error: 'Use only letters, numbers and underscores' }
  return { ok: true, value }
}

/** A phone number as the person writes it: digits, spaces and + ( ) - . only. It is kept as written and not verified. Empty means "none". */
export function checkPhone(raw: string): Checked {
  const value = raw.trim()
  if (!value) return { ok: true, value }
  if (!/^[0-9+()\-. ]+$/.test(value)) return { ok: false, value, error: 'Use only digits, spaces and + ( ) - .' }
  const digits = value.replace(/\D/g, '').length
  if (digits < 5 || digits > 15) return { ok: false, value, error: 'A phone number has 5 to 15 digits' }
  return { ok: true, value }
}

export function checkPassword(raw: string, forRegistration: boolean): Checked {
  if (!raw) return { ok: false, value: raw, error: 'Enter your password' }
  if (forRegistration && raw.length < 8) return { ok: false, value: raw, error: 'Use at least 8 characters' }
  return { ok: true, value: raw }
}
