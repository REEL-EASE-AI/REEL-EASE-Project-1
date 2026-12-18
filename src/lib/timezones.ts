/**
 * Time zones: which one this device is in, whether a name is a real one, and the list to choose from. The choice itself is kept
 * with the account (see preferences.ts) and applied by lib/dates.ts.
 */

/** The zone this device is set to, such as "Europe/London". */
export function deviceZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch { return 'UTC' }
}

/** Whether the browser knows this zone. Anything else, including an empty name, is not one. */
export function isValidZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || !zone || zone.length > 64) return false
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return true } catch { return false }
}

/** The minutes a zone is ahead of UTC at a moment (60 for UTC+01:00). */
export function offsetMinutes(zone: string, at = new Date()): number {
  const p: Record<string, string> = {}
  for (const x of new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(at)) p[x.type] = x.value
  const asIfUtc = Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour! % 24, +p.minute!, +p.second!)
  return Math.round((asIfUtc - Math.floor(at.getTime() / 1000) * 1000) / 60_000)
}

/** "UTC+01:00", "UTC-08:00", "UTC+00:00". */
export function offsetLabel(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+'
  const m = Math.abs(minutes)
  return `UTC${sign}${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export interface ZoneOption {
  /** The name the browser and the database know it by: "America/Los_Angeles". */
  id: string
  /** "(UTC-08:00) Los Angeles" */
  label: string
  /** What the search looks in: the name, the city, the offset. Lowercase. */
  search: string
  minutes: number
}

const city = (id: string) => (id.split('/').slice(1).join(' / ') || id).replace(/_/g, ' ')

/** Every zone the browser knows, from the west to the east, each named with how far it is from UTC right now. */
export function zoneOptions(at = new Date()): ZoneOption[] {
  let ids: string[] = []
  try { ids = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? [] } catch { ids = [] }
  if (!ids.includes('UTC')) ids = ['UTC', ...ids] // some browsers leave it out of the list
  return ids.map((id) => {
    const minutes = offsetMinutes(id, at)
    const label = id === 'UTC' ? `(${offsetLabel(0)}) Coordinated Universal Time` : `(${offsetLabel(minutes)}) ${city(id)}`
    return { id, label, minutes, search: `${id} ${city(id)} ${offsetLabel(minutes)} ${label}`.toLowerCase() }
  }).sort((a, b) => a.minutes - b.minutes || a.label.localeCompare(b.label))
}
