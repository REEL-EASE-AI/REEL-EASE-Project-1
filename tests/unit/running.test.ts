import { isRunning } from '../../src/lib/running'

const at = (h: number, m = 0) => new Date(2026, 11, 26, h, m, 0, 0)
const item = (start: Date, end: Date | null) => ({ starts_at: start.toISOString(), ends_at: end ? end.toISOString() : null })

describe('whether an event is on now (and so can be ended)', () => {
  it('is on from its start until its end, and not before or after', () => {
    const e = item(at(13), at(14))
    expect(isRunning(e, at(12, 59).getTime())).toBe(false) // not started
    expect(isRunning(e, at(13).getTime())).toBe(false) // the very minute it starts it is not yet running
    expect(isRunning(e, at(13, 1).getTime())).toBe(true)
    expect(isRunning(e, at(13, 59).getTime())).toBe(true)
    expect(isRunning(e, at(14).getTime())).toBe(false) // over
    expect(isRunning(e, at(15).getTime())).toBe(false)
  })

  it('takes an event with no end time to last an hour', () => {
    const e = item(at(13), null)
    expect(isRunning(e, at(13, 30).getTime())).toBe(true)
    expect(isRunning(e, at(14, 30).getTime())).toBe(false)
  })

  it('is not on for a time that cannot be read', () => {
    expect(isRunning({ starts_at: 'soon', ends_at: null }, Date.now())).toBe(false)
  })
})
