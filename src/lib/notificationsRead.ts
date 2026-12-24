/**
 * Which notifications a person has read, and when, kept in this browser for that person. A notification's key is stable: the same reminder, task
 * or event keeps its key, so it stays read; a task that goes from due soon to overdue is a new notification and is unread again.
 * A read notification stays in the bell's card for a day after it was read (READ_LISTED_MS), then it is left out of the card.
 */
const keyFor = (userId: string) => `taskflo.notifications-read.${userId}`

/** How long a notification that has been read stays in the card. */
export const READ_LISTED_MS = 86_400_000

/** key -> the time it was read, in ms. */
export type ReadMap = Map<string, number>

export function loadRead(userId: string): ReadMap {
  const out: ReadMap = new Map()
  try {
    const raw = JSON.parse(localStorage.getItem(keyFor(userId)) ?? '{}') as unknown
    if (Array.isArray(raw)) {
      // The first version kept only the keys (no time): they count as read from now.
      for (const k of raw) if (typeof k === 'string') out.set(k, Date.now())
    } else if (raw && typeof raw === 'object') {
      for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (typeof v === 'number' && Number.isFinite(v)) out.set(k, v)
    }
  } catch { /* nothing readable: nothing is read */ }
  return out
}

/**
 * Saves what has been read, keeping only what is still a notification (so the saved list does not grow for ever). A read one that has left the
 * card after its day is kept while it is still a notification: forgetting it would make it unread again.
 */
export function saveRead(userId: string, read: ReadMap, stillListed: Iterable<string>) {
  const listed = new Set(stillListed)
  const keep: Record<string, number> = {}
  for (const [k, t] of read) if (listed.has(k)) keep[k] = t
  try { localStorage.setItem(keyFor(userId), JSON.stringify(keep)) } catch { /* storage full or blocked: it is read for now, not for next time */ }
}

/** Whether a read notification is still shown in the card: for a day after it was read. */
export const stillShown = (readAt: number, now: number) => now - readAt < READ_LISTED_MS

export const readStorageKey = keyFor
