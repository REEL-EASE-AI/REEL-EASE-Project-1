/**
 * The day to show on the dashboard calendar the next time it opens: the day of the event the person has just added or moved on My Schedule.
 * The calendar shows a week, so without this an event on a day outside that week would be on My Schedule and nowhere on the dashboard until
 * the calendar was moved to it by hand. It is kept in memory only: after a reload the calendar opens on the usual week again.
 */
let wanted: Date | null = null

export function showOnCalendar(startsAt: string) {
  const d = new Date(startsAt)
  if (!Number.isNaN(d.getTime())) wanted = d
}

/** The day waiting to be shown, if any (it stays until the calendar has opened on it). */
export const calendarFocus = (): Date | null => wanted

export const clearCalendarFocus = () => { wanted = null }
