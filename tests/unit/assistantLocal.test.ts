import { parseDay, parseTime } from '../../src/services/assistantLocal'

describe('basic helper date parsing', () => {
  const now = new Date(2026, 11, 14, 10, 0) // a Monday
  it('finds explicit days and never guesses', () => {
    expect(parseDay('call Sandra on Friday', now)?.getDay()).toBe(5)
    expect(parseDay('visit the bank tomorrow', now)?.getDate()).toBe(15)
    expect(parseDay('finish the website', now)).toBeNull()
  })
  it('reads explicit times only', () => {
    expect(parseTime('at 3pm')).toEqual({ h: 15, m: 0 })
    expect(parseTime('at 09:30')).toEqual({ h: 9, m: 30 })
    expect(parseTime('sometime')).toBeNull()
  })
})
