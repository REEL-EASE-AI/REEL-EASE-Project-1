/** How long an event with no end time is taken to last: the hour the event dialog offers when an end is not chosen. */
const DEFAULT_MS = 3_600_000

/**
 * Whether an event is on now: it has started and has not ended. Only such an event can be ended early (one that is still ahead is dropped by
 * deleting it, and one that is over is over). An event with no end time counts as lasting an hour.
 */
export function isRunning(item: { starts_at: string; ends_at?: string | null }, now: number): boolean {
  const start = Date.parse(item.starts_at)
  if (!Number.isFinite(start) || start >= now) return false
  const end = item.ends_at ? Date.parse(item.ends_at) : start + DEFAULT_MS
  return Number.isFinite(end) && end > now
}
