import { afterEach, describe, expect, it } from 'vitest'
import {
  activeZone, addDays, atTime, atWall, formatDay, formatTime, fromLocalInput, greeting, hasTimeOfDay, nextFullHour, sameDay, setTimeZone, startOfDay, startOfWeek,
  toLocalInput, wallOf,
} from '../../src/lib/dates'
import { DEFAULT_PREFERENCES, normalisePreferences } from '../../src/lib/preferences'
import { deviceZone, isValidZone, offsetLabel, offsetMinutes, zoneOptions } from '../../src/lib/timezones'

afterEach(() => setTimeZone(''))
const at = (iso: string) => new Date(iso)

describe('time zones', () => {
  it('knows the device\'s zone, and which names are real zones', () => {
    expect(isValidZone(deviceZone())).toBe(true)
    for (const ok of ['UTC', 'Europe/London', 'America/Los_Angeles', 'Asia/Kolkata', 'Pacific/Kiritimati']) expect(isValidZone(ok)).toBe(true)
    for (const bad of ['', 'Mars/Olympus_Mons', 'london', 5, null, undefined, {}, 'x'.repeat(80)]) expect(isValidZone(bad)).toBe(false)
  })

  it('says how far a zone is from UTC, including zones that are not whole hours', () => {
    const winter = at('2026-12-18T12:00:00Z')
    expect(offsetMinutes('UTC', winter)).toBe(0)
    expect(offsetMinutes('Europe/London', winter)).toBe(0)
    expect(offsetMinutes('Africa/Lagos', winter)).toBe(60)
    expect(offsetMinutes('Asia/Kolkata', winter)).toBe(330)
    expect(offsetMinutes('America/Los_Angeles', winter)).toBe(-480)
    expect(offsetMinutes('Pacific/Kiritimati', winter)).toBe(840)
    expect(offsetMinutes('America/Los_Angeles', at('2026-07-01T12:00:00Z'))).toBe(-420) // summer time
    expect(offsetLabel(0)).toBe('UTC+00:00')
    expect(offsetLabel(330)).toBe('UTC+05:30')
    expect(offsetLabel(-480)).toBe('UTC-08:00')
  })

  it('lists the zones from west to east, each named with its offset, with UTC among them', () => {
    const list = zoneOptions(at('2026-12-18T12:00:00Z'))
    expect(list.length).toBeGreaterThan(100)
    expect(list.find((z) => z.id === 'UTC')!.label).toBe('(UTC+00:00) Coordinated Universal Time')
    expect(list.find((z) => z.id === 'America/Los_Angeles')!.label).toBe('(UTC-08:00) Los Angeles')
    const nested = list.find((z) => z.id.split('/').length === 3)! // a zone named by region and place, such as America/Indiana/Indianapolis
    expect(nested.label).toBe(`(${offsetLabel(nested.minutes)}) ${nested.id.split('/').slice(1).join(' / ').replace(/_/g, ' ')}`)
    expect(list.map((z) => z.minutes)).toEqual([...list.map((z) => z.minutes)].sort((a, b) => a - b))
    expect(list.find((z) => z.id === 'Africa/Lagos')!.search).toContain('utc+01:00')
    expect(new Set(list.map((z) => z.id)).size).toBe(list.length)
  })

  it('ignores a zone that is not one, and falls back to the device\'s', () => {
    setTimeZone('Mars/Olympus_Mons')
    expect(activeZone()).toBe(deviceZone())
    setTimeZone('Asia/Tokyo')
    expect(activeZone()).toBe('Asia/Tokyo')
    setTimeZone('')
    expect(activeZone()).toBe(deviceZone())
  })
})

describe('days and times follow the zone that was chosen', () => {
  const instant = at('2026-12-18T23:30:00Z')

  it('reads the clock and the calendar in that zone', () => {
    setTimeZone('UTC')
    expect(wallOf(instant)).toMatchObject({ year: 2026, month: 11, day: 18, hour: 23, minute: 30, weekday: 5 })
    setTimeZone('Pacific/Kiritimati') // 14 hours ahead: already the next day
    expect(wallOf(instant)).toMatchObject({ year: 2026, month: 11, day: 19, hour: 13, minute: 30, weekday: 6 })
    setTimeZone('America/Los_Angeles')
    expect(wallOf(instant)).toMatchObject({ day: 18, hour: 15, minute: 30 })
  })

  it('has the same moment fall on different days, and the day start at different moments', () => {
    const late = at('2026-12-18T23:30:00Z')
    const early = at('2026-12-19T00:30:00Z')
    setTimeZone('UTC')
    expect(sameDay(late, early)).toBe(false)
    setTimeZone('America/Los_Angeles') // 15:30 and 16:30 on the 18th
    expect(sameDay(late, early)).toBe(true)
    expect(startOfDay(late).toISOString()).toBe('2026-12-18T08:00:00.000Z')
    setTimeZone('Asia/Tokyo')
    expect(startOfDay(late).toISOString()).toBe('2026-12-18T15:00:00.000Z') // 00:00 on the 19th in Tokyo
  })

  it('writes a time on the clock of that zone', () => {
    const noonUtc = at('2026-12-18T12:00:00Z')
    setTimeZone('Asia/Tokyo')
    expect(formatTime(noonUtc.toISOString())).toMatch(/9:00\s?PM|21:00/i)
    setTimeZone('America/Los_Angeles')
    expect(formatTime(noonUtc.toISOString())).toMatch(/^0?4:00/)
  })

  it('calls a day Today, Tomorrow or Yesterday by the calendar of that zone', () => {
    const now = at('2026-12-18T23:30:00Z')
    const nextMorningUtc = at('2026-12-19T08:00:00Z')
    setTimeZone('UTC')
    expect(formatDay(nextMorningUtc, now)).toBe('Tomorrow')
    setTimeZone('Pacific/Kiritimati') // it is already the 19th there, so the 19th is today
    expect(formatDay(nextMorningUtc, now)).toBe('Today')
  })

  it('greets by the hour in that zone', () => {
    const instant1 = at('2026-12-18T01:00:00Z')
    setTimeZone('Asia/Tokyo')
    expect(greeting(instant1)).toBe('Good morning') // 10:00
    setTimeZone('America/Los_Angeles')
    expect(greeting(instant1)).toBe('Good afternoon') // 17:00
  })

  it('starts the week on Monday, in that zone', () => {
    const sundayLateUtc = at('2026-12-20T23:00:00Z') // Sunday in London, but already Monday in Tokyo
    setTimeZone('Europe/London')
    expect(startOfWeek(sundayLateUtc).toISOString()).toBe('2026-12-14T00:00:00.000Z')
    setTimeZone('Asia/Tokyo')
    expect(startOfWeek(sundayLateUtc).toISOString()).toBe('2026-12-20T15:00:00.000Z') // Monday 21 December, 00:00 in Tokyo
  })

  it('reads and writes a date-time field on the clock of that zone, and back again', () => {
    setTimeZone('Asia/Tokyo')
    expect(fromLocalInput('2026-12-18T09:30')).toBe('2026-12-18T00:30:00.000Z')
    expect(toLocalInput('2026-12-18T00:30:00.000Z')).toBe('2026-12-18T09:30')
    setTimeZone('America/Los_Angeles')
    expect(fromLocalInput('2026-12-18T09:30')).toBe('2026-12-18T17:30:00.000Z')
    expect(fromLocalInput('')).toBeNull()
    expect(fromLocalInput('not a date')).toBeNull()
  })

  it('tells a time of day from a plain date, in that zone', () => {
    setTimeZone('Asia/Tokyo')
    expect(hasTimeOfDay('2026-12-17T15:00:00.000Z')).toBe(false) // midnight in Tokyo: a date with no time
    setTimeZone('UTC')
    expect(hasTimeOfDay('2026-12-17T15:00:00.000Z')).toBe(true)
  })

  it('builds days and times on the clock of that zone', () => {
    setTimeZone('Asia/Tokyo')
    expect(atWall(2026, 11, 18, 9, 30).toISOString()).toBe('2026-12-18T00:30:00.000Z')
    expect(atWall(2026, 0, 32).toISOString()).toBe(atWall(2026, 1, 1).toISOString()) // a day too big carries over
    expect(atTime(at('2026-12-18T20:00:00Z'), 9).toISOString()).toBe('2026-12-19T00:00:00.000Z') // the 19th in Tokyo, at 9
    const next = nextFullHour(at('2026-12-18T00:20:00Z')) // 09:20 in Tokyo
    expect(next.toISOString()).toBe('2026-12-18T01:00:00.000Z')
  })
})

describe('clocks that change', () => {
  it('keeps the time of day when a day is added across the start of summer time, so the day is 23 hours long', () => {
    setTimeZone('America/New_York')
    const noonBefore = atWall(2026, 2, 7, 12) // Saturday 7 March, 12:00, before the clocks go forward
    const noonAfter = addDays(noonBefore, 1)
    expect(wallOf(noonAfter)).toMatchObject({ month: 2, day: 8, hour: 12, minute: 0 })
    expect((noonAfter.getTime() - noonBefore.getTime()) / 3_600_000).toBe(23)
  })

  it('keeps the time of day across the end of summer time, so the day is 25 hours long', () => {
    setTimeZone('Europe/London')
    const noonBefore = atWall(2026, 9, 24, 12) // 24 October; the clocks go back on the 25th
    const noonAfter = addDays(noonBefore, 1)
    expect(wallOf(noonAfter)).toMatchObject({ day: 25, hour: 12 })
    expect((noonAfter.getTime() - noonBefore.getTime()) / 3_600_000).toBe(25)
  })

  it('starts the day at midnight even on the day the clocks change', () => {
    setTimeZone('America/New_York')
    const start = startOfDay(atWall(2026, 2, 8, 15))
    expect(wallOf(start)).toMatchObject({ day: 8, hour: 0, minute: 0 })
  })

  it('finds a moment for a time the clocks skip, within the hour of what was asked', () => {
    setTimeZone('America/New_York')
    const skipped = atWall(2026, 2, 8, 2, 30) // 02:30 does not exist on 8 March
    expect(Number.isNaN(skipped.getTime())).toBe(false)
    expect(Math.abs(skipped.getTime() - at('2026-03-08T07:30:00Z').getTime())).toBeLessThanOrEqual(3_600_000)
  })
})

describe('the preference', () => {
  it('keeps a real zone, and turns anything else into "the device\'s own"', () => {
    expect(normalisePreferences({ timeZone: 'Africa/Lagos' }).timeZone).toBe('Africa/Lagos')
    for (const bad of [undefined, null, 5, '', 'Mars/Olympus_Mons', {}]) expect(normalisePreferences({ timeZone: bad }).timeZone).toBe('')
    expect(DEFAULT_PREFERENCES.timeZone).toBe('')
  })
})
