/**
 * Preferences that follow the account. For now there is one: whether ORA calls out when a change waits for approval. What is saved
 * is always read back through `normalisePreferences`, so a missing or damaged value means the default and never breaks a screen.
 */
export interface Preferences {
  /** A dot on ORA's button, and an entry in the bell, while a change waits for approval. */
  oraNotify: boolean
}

export const DEFAULT_PREFERENCES: Preferences = { oraNotify: true }

export function normalisePreferences(raw: unknown): Preferences {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return { oraNotify: typeof r.oraNotify === 'boolean' ? r.oraNotify : DEFAULT_PREFERENCES.oraNotify }
}
