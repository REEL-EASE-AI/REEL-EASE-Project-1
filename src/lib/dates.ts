import { deviceZone, isValidZone } from './timezones'

const DAY = 86_400_000

// ---------------------------------------------------------------------------------------------------------------------
// The time zone. Everything below reads and writes days and times in one zone: the one the person chose, or else the device's own.
// Set whenever their settings load or change (see DataProvider), so a change shows everywhere at once. A time is always the same
// instant; only the day it falls on, and the clock it is read on, depend on the zone.
// ---------------------------------------------------------------------------------------------------------------------

let chosen = ''
/** The zone to use, or an empty name (or one that is not a zone) for the device's own. */
export function setTimeZone(zone: unknown) { chosen = isValidZone(zone) ? zone : '' }
/** The zone in use now. */
export const activeZone = () => chosen || deviceZone()

const formatters = new Map<string, Intl.DateTimeFormat>()
function parts(zone: string): Intl.DateTimeFormat {
  let f = formatters.get(zone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    })
    formatters.set(zone, f)
  }
  return f
}
const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }

export interface Wall {
  year: number
  /** 0 to 11, as in a JavaScript date. */
  month: number
  day: number
  hour: number
  minute: number
  second: number
  /** 0 is Sunday. */
  weekday: number
}

/** What the clock and the calendar say at this moment, in the zone in use. */
export function wallOf(d: Date): Wall {
  const p: Record<string, string> = {}
  for (const x of parts(activeZone()).formatToParts(d)) p[x.type] = x.value
  return { year: +p.year!, month: +p.month! - 1, day: +p.day!, hour: +p.hour! % 24, minute: +p.minute!, second: +p.second!, weekday: WEEKDAYS[p.weekday!] ?? 0 }
}

const asIfUtc = (w: Wall) => Date.UTC(w.year, w.month, w.day, w.hour, w.minute, w.second)

/**
 * The moment at which the clock in the zone in use reads this. A day that is too big or too small carries over (day 32 of January is
 * the first of February). A time that the clocks skip over (or repeat) lands on one side of the change, within the hour.
 */
export function atWall(year: number, month: number, day: number, hour = 0, minute = 0, second = 0): Date {
  const guess = Date.UTC(year, month, day, hour, minute, second)
  const offsetAt = (ms: number) => asIfUtc(wallOf(new Date(ms))) - Math.floor(ms / 1000) * 1000
  let t = guess - offsetAt(guess)
  const again = offsetAt(t)
  if (again !== offsetAt(guess)) t = guess - again
  return new Date(t)
}

export const hourOf = (d: Date) => wallOf(d).hour
export const monthOf = (d: Date) => wallOf(d).month
export const yearOf = (d: Date) => wallOf(d).year
export const dayOfMonth = (d: Date) => wallOf(d).day

/** Dates and times as words, in the zone in use. */
export const dateText = (d: Date, options: Intl.DateTimeFormatOptions) => d.toLocaleDateString([], { ...options, timeZone: activeZone() })
export const monthName = (month: number) => new Date(Date.UTC(2000, month, 15)).toLocaleDateString([], { month: 'long', timeZone: 'UTC' })

/** The first moment of a day, in the zone in use. */
export function startOfDay(d: Date): Date {
  const w = wallOf(d)
  return atWall(w.year, w.month, w.day)
}

/** The same time of day, some days on. A day with a change of clocks does not move the time. */
export function addDays(d: Date, n: number): Date {
  const w = wallOf(d)
  return new Date(atWall(w.year, w.month, w.day + n, w.hour, w.minute, w.second).getTime() + (((d.getTime() % 1000) + 1000) % 1000))
}

/** Monday, the first day of the week. */
export function startOfWeek(d: Date): Date {
  const x = startOfDay(d)
  return addDays(x, -((wallOf(x).weekday + 6) % 7))
}

export function sameDay(a: Date, b: Date): boolean {
  const x = wallOf(a)
  const y = wallOf(b)
  return x.year === y.year && x.month === y.month && x.day === y.day
}

/** This day at a time of day, in the zone in use. */
export function atTime(d: Date, hour: number, minute = 0): Date {
  const w = wallOf(d)
  return atWall(w.year, w.month, w.day, hour, minute)
}

/** The start of the next hour from now. */
export function nextFullHour(now = new Date()): Date {
  const w = wallOf(now)
  return atWall(w.year, w.month, w.day, w.hour + 1)
}

export function isOverdue(due: string | null, now = new Date()): boolean {
  return !!due && new Date(due).getTime() < now.getTime()
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: activeZone() })
}

export function formatDay(iso: string | Date, now = new Date()): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  const diff = Math.round((startOfDay(d).getTime() - startOfDay(now).getTime()) / DAY)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff === -1) return 'Yesterday'
  return dateText(d, { weekday: 'short', month: 'short', day: 'numeric' })
}

export function formatDue(iso: string, now = new Date()): string {
  const d = new Date(iso)
  return hasTimeOfDay(iso) ? `${formatDay(d, now)}, ${formatTime(iso)}` : formatDay(d, now)
}

export function longDate(d: Date): string {
  return dateText(d, { weekday: 'long', month: 'long', day: 'numeric' })
}

const two = (n: number) => String(n).padStart(2, '0')

/** Value for <input type="datetime-local">, as the clock in the zone in use reads. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return ''
  const w = wallOf(new Date(iso))
  return `${w.year}-${two(w.month + 1)}-${two(w.day)}T${two(w.hour)}:${two(w.minute)}`
}

/** What a datetime-local input holds, back to a moment: the clock in the zone in use read that. */
export function fromLocalInput(value: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value)
  if (!m) return null
  const d = atWall(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

export function greeting(now = new Date()): string {
  const h = hourOf(now)
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}

/** 14/12/2026, the same in every locale. */
export function formatDMY(iso: string | Date): string {
  const w = wallOf(typeof iso === 'string' ? new Date(iso) : iso)
  return `${two(w.day)}/${two(w.month + 1)}/${w.year}`
}

/** True when the due time carries a real time of day (not just a date). */
export function hasTimeOfDay(iso: string): boolean {
  const w = wallOf(new Date(iso))
  return w.hour !== 0 || w.minute !== 0
}

/** How late something is: 5m Late, 3hr Late, 2D Late, 1M Late (months). Empty if it is not late. */
export function lateLabel(dueIso: string, nowMs = Date.now()): string {
  const diff = nowMs - new Date(dueIso).getTime()
  if (diff <= 0) return ''
  const minutes = Math.max(1, Math.floor(diff / 60_000))
  if (minutes < 60) return `${minutes}m Late`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}hr Late`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days}D Late`
  return `${Math.floor(days / 30)}M Late`
}
