import { afterEach, describe, expect, it, vi } from 'vitest'
import { COUNTRIES, COUNTRIES_BY_NAME, composePhone, countryByIso, defaultCountry, formatPhone, samePhone, splitPhone } from '../../src/lib/phone'

const NG = countryByIso('NG')!
const GB = countryByIso('GB')!
const US = countryByIso('US')!

describe('the country list', () => {
  it('has a unique code for each country, only digits for the dialling code, and a menu in name order', () => {
    expect(new Set(COUNTRIES.map((c) => c.iso)).size).toBe(COUNTRIES.length)
    for (const c of COUNTRIES) expect(c.dial).toMatch(/^[1-9]\d{0,3}$/)
    expect(COUNTRIES_BY_NAME).toHaveLength(COUNTRIES.length)
    expect(COUNTRIES_BY_NAME.map((c) => c.name)).toEqual([...COUNTRIES_BY_NAME.map((c) => c.name)].sort((a, b) => a.localeCompare(b)))
  })
  it('finds a country by its code', () => {
    expect(countryByIso('NG')).toMatchObject({ name: 'Nigeria', dial: '234' })
    expect(countryByIso('ZZ')).toBeUndefined()
  })
})

describe('defaultCountry', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('is the country of the browser language, and the United States where there is none', () => {
    vi.stubGlobal('navigator', { language: 'en-GB' })
    expect(defaultCountry().iso).toBe('GB')
    vi.stubGlobal('navigator', { language: 'fr-CA' })
    expect(defaultCountry().iso).toBe('CA')
    vi.stubGlobal('navigator', { language: 'en' })
    expect(defaultCountry().iso).toBe('US')
    vi.stubGlobal('navigator', { language: 'en-ZZ' })
    expect(defaultCountry().iso).toBe('US')
  })
})

describe('composePhone', () => {
  it('joins the country code and the number as "+" and digits only', () => {
    expect(composePhone(NG, '8132452315')).toEqual({ ok: true, value: '+2348132452315' })
    expect(composePhone(GB, '7700 900-123')).toEqual({ ok: true, value: '+447700900123' })
    expect(composePhone(US, '(415) 555.0132')).toEqual({ ok: true, value: '+14155550132' })
  })
  it('drops the one 0 that starts a number dialled inside its own country', () => {
    expect(composePhone(NG, '0813 245 2315')).toEqual({ ok: true, value: '+2348132452315' })
    expect(composePhone(GB, '07700 900123')).toEqual({ ok: true, value: '+447700900123' })
    expect(composePhone(NG, '00813 245 2315')).toEqual({ ok: true, value: '+23408132452315' }) // only the first 0 goes
  })
  it('means "none" when empty', () => {
    expect(composePhone(NG, '')).toEqual({ ok: true, value: '' })
    expect(composePhone(NG, '   ')).toEqual({ ok: true, value: '' })
  })
  it('refuses letters and other signs, and says to use the list for the code', () => {
    expect(composePhone(NG, 'call me')).toMatchObject({ ok: false, error: 'Use only digits, spaces and - ( ) .' })
    expect(composePhone(NG, '813x2452315')).toMatchObject({ ok: false })
    expect(composePhone(NG, '+234 813 245 2315')).toMatchObject({ ok: false, error: 'Choose the country code from the list and type the rest of the number' })
  })
  it('wants 7 to 15 digits in all, counting the country code', () => {
    expect(composePhone(NG, '123')).toMatchObject({ ok: false, error: 'A phone number has 7 to 15 digits with its country code' })
    expect(composePhone(US, '234567')).toMatchObject({ ok: true }) // 1 + 6 = 7
    expect(composePhone(US, '23456')).toMatchObject({ ok: false })
    expect(composePhone(US, '2'.repeat(14))).toMatchObject({ ok: true }) // 1 + 14 = 15
    expect(composePhone(US, '2'.repeat(15))).toMatchObject({ ok: false })
  })
})

describe('splitPhone and formatPhone', () => {
  it('reads a saved number as its country and the rest', () => {
    expect(splitPhone('+2348132452315')).toEqual({ country: NG, national: '8132452315' })
    expect(splitPhone('+44 7700 900123')).toEqual({ country: GB, national: '7700900123' })
    expect(splitPhone('+14155550132').country).toEqual(US) // a code shared by two countries reads as the first listed
  })
  it('gives a number with no "+", or with a code that is not listed, back whole with no country', () => {
    expect(splitPhone('08132452315')).toEqual({ country: null, national: '08132452315' })
    expect(splitPhone('+999 123 4567')).toEqual({ country: null, national: '+999 123 4567' })
    expect(splitPhone('')).toEqual({ country: null, national: '' })
  })
  it('shows a number with its country code in front, and an old one as it was written', () => {
    expect(formatPhone('+2348132452315')).toBe('+234 8132452315')
    expect(formatPhone('08132452315')).toBe('08132452315')
  })
})

describe('samePhone', () => {
  it('is the same number whatever the spaces and signs', () => {
    expect(samePhone('+2348132452315', '+234 813 245 2315')).toBe(true)
    expect(samePhone('+2348132452315', '+2348132452316')).toBe(false)
    expect(samePhone(null, '')).toBe(true)
    expect(samePhone(undefined, null)).toBe(true)
    expect(samePhone(null, '+2348132452315')).toBe(false)
  })
})
