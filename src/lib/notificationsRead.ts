/**
 * Which notifications a person has read, kept in this browser for that person (a notification's key is stable: the same reminder, task or
 * event keeps its key, so it stays read; a task that goes from due soon to overdue is a new notification and is unread again).
 */
const keyFor = (userId: string) => `taskflo.notifications-read.${userId}`

export function loadRead(userId: string): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(keyFor(userId)) ?? '[]') as unknown
    return new Set(Array.isArray(raw) ? raw.filter((k): k is string => typeof k === 'string') : [])
  } catch {
    return new Set()
  }
}

/** Saves the read keys, keeping only those that are still notifications (or are being read now), so the list does not grow for ever. */
export function saveRead(userId: string, read: Set<string>, stillListed: Iterable<string>) {
  const listed = new Set(stillListed)
  const keep = [...read].filter((k) => listed.has(k))
  try { localStorage.setItem(keyFor(userId), JSON.stringify(keep)) } catch { /* storage full or blocked: it is read for now, not for next time */ }
}

export const readStorageKey = keyFor
