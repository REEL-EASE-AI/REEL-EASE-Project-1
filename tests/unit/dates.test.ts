import { formatDMY, lateLabel } from '../../src/lib/dates'

describe('due date display', () => {
  it('formats dates as DD/MM/YYYY', () => {
    expect(formatDMY(new Date(2026, 11, 14, 18, 0))).toBe('14/12/2026')
    expect(formatDMY(new Date(2026, 0, 5))).toBe('05/01/2026')
  })

  const now = new Date(2026, 11, 14, 12, 0).getTime()
  const ago = (ms: number) => new Date(now - ms).toISOString()
  const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR

  it('says how late something is', () => {
    expect(lateLabel(ago(30_000), now)).toBe('1m Late')
    expect(lateLabel(ago(45 * MIN), now)).toBe('45m Late')
    expect(lateLabel(ago(3 * HOUR + 10 * MIN), now)).toBe('3hr Late')
    expect(lateLabel(ago(2 * DAY + 5 * HOUR), now)).toBe('2D Late')
    expect(lateLabel(ago(65 * DAY), now)).toBe('2M Late')
  })

  it('is empty when not late', () => {
    expect(lateLabel(new Date(now + HOUR).toISOString(), now)).toBe('')
  })
})
