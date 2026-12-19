// Phone numbers with their country code. A number is kept as "+" and digits only ("+2348132452315"), after the code emailed to the
// account's own address has confirmed it. A number saved before that existed is kept as the person wrote it.

export interface Country { iso: string; name: string; dial: string }

/** [ISO code, name, dialling code]. Where several countries share a code, the one listed first is the one a saved number is read as. */
const RAW: Array<[string, string, string]> = [
  ['US', 'United States', '1'], ['CA', 'Canada', '1'], ['GB', 'United Kingdom', '44'], ['NG', 'Nigeria', '234'], ['GH', 'Ghana', '233'],
  ['KE', 'Kenya', '254'], ['ZA', 'South Africa', '27'], ['EG', 'Egypt', '20'], ['MA', 'Morocco', '212'], ['DZ', 'Algeria', '213'],
  ['TN', 'Tunisia', '216'], ['LY', 'Libya', '218'], ['SD', 'Sudan', '249'], ['ET', 'Ethiopia', '251'], ['TZ', 'Tanzania', '255'],
  ['UG', 'Uganda', '256'], ['RW', 'Rwanda', '250'], ['SO', 'Somalia', '252'], ['CM', 'Cameroon', '237'], ['CI', 'Côte d’Ivoire', '225'],
  ['SN', 'Senegal', '221'], ['ML', 'Mali', '223'], ['BF', 'Burkina Faso', '226'], ['NE', 'Niger', '227'], ['TG', 'Togo', '228'],
  ['BJ', 'Benin', '229'], ['MU', 'Mauritius', '230'], ['LR', 'Liberia', '231'], ['SL', 'Sierra Leone', '232'], ['GN', 'Guinea', '224'],
  ['GA', 'Gabon', '241'], ['CG', 'Congo', '242'], ['CD', 'DR Congo', '243'], ['AO', 'Angola', '244'], ['ZM', 'Zambia', '260'],
  ['ZW', 'Zimbabwe', '263'], ['MW', 'Malawi', '265'], ['MZ', 'Mozambique', '258'], ['MG', 'Madagascar', '261'], ['BW', 'Botswana', '267'],
  ['NA', 'Namibia', '264'], ['IN', 'India', '91'], ['PK', 'Pakistan', '92'], ['BD', 'Bangladesh', '880'], ['LK', 'Sri Lanka', '94'],
  ['NP', 'Nepal', '977'], ['AF', 'Afghanistan', '93'], ['CN', 'China', '86'], ['HK', 'Hong Kong', '852'], ['TW', 'Taiwan', '886'],
  ['JP', 'Japan', '81'], ['KR', 'South Korea', '82'], ['SG', 'Singapore', '65'], ['MY', 'Malaysia', '60'], ['ID', 'Indonesia', '62'],
  ['PH', 'Philippines', '63'], ['TH', 'Thailand', '66'], ['VN', 'Vietnam', '84'], ['AU', 'Australia', '61'], ['NZ', 'New Zealand', '64'],
  ['AE', 'United Arab Emirates', '971'], ['SA', 'Saudi Arabia', '966'], ['QA', 'Qatar', '974'], ['KW', 'Kuwait', '965'], ['BH', 'Bahrain', '973'],
  ['OM', 'Oman', '968'], ['IL', 'Israel', '972'], ['JO', 'Jordan', '962'], ['LB', 'Lebanon', '961'], ['IQ', 'Iraq', '964'],
  ['IR', 'Iran', '98'], ['TR', 'Türkiye', '90'], ['DE', 'Germany', '49'], ['FR', 'France', '33'], ['ES', 'Spain', '34'],
  ['IT', 'Italy', '39'], ['NL', 'Netherlands', '31'], ['BE', 'Belgium', '32'], ['CH', 'Switzerland', '41'], ['AT', 'Austria', '43'],
  ['SE', 'Sweden', '46'], ['NO', 'Norway', '47'], ['DK', 'Denmark', '45'], ['FI', 'Finland', '358'], ['IE', 'Ireland', '353'],
  ['PT', 'Portugal', '351'], ['PL', 'Poland', '48'], ['CZ', 'Czechia', '420'], ['GR', 'Greece', '30'], ['RO', 'Romania', '40'],
  ['HU', 'Hungary', '36'], ['UA', 'Ukraine', '380'], ['RU', 'Russia', '7'], ['BR', 'Brazil', '55'], ['MX', 'Mexico', '52'],
  ['AR', 'Argentina', '54'], ['CO', 'Colombia', '57'], ['CL', 'Chile', '56'], ['PE', 'Peru', '51'], ['VE', 'Venezuela', '58'],
]

export const COUNTRIES: Country[] = RAW.map(([iso, name, dial]) => ({ iso, name, dial }))

/** The same list by name, for the menu. */
export const COUNTRIES_BY_NAME: Country[] = [...COUNTRIES].sort((a, b) => a.name.localeCompare(b.name))

export const countryByIso = (iso: string): Country | undefined => COUNTRIES.find((c) => c.iso === iso)

/** The country the browser's language says (en-GB is the United Kingdom), or the United States where it does not say. */
export function defaultCountry(): Country {
  const region = (typeof navigator !== 'undefined' ? navigator.language : '').split('-')[1]?.toUpperCase()
  return COUNTRIES.find((c) => c.iso === region) ?? COUNTRIES[0]!
}

const LONGEST_FIRST = [...COUNTRIES].sort((a, b) => b.dial.length - a.dial.length)

/**
 * A saved number as a country and the rest of the number. One that does not start with "+" (written before country codes) or that
 * starts with a code not in the list comes back whole, with no country.
 */
export function splitPhone(stored: string): { country: Country | null; national: string } {
  const text = stored.trim()
  if (!text.startsWith('+')) return { country: null, national: text }
  const digits = text.replace(/\D/g, '')
  const country = LONGEST_FIRST.find((c) => digits.startsWith(c.dial))
  return country ? { country, national: digits.slice(country.dial.length) } : { country: null, national: text }
}

export type PhoneCheck = { ok: true; value: string } | { ok: false; value: string; error: string }

/**
 * The number typed in the box and the country picked from the list, as one number: "+" the code and the digits. The 0 that starts a
 * number dialled inside its own country (0813… in Nigeria) is left out, as it is not dialled from abroad. Empty means "none".
 */
export function composePhone(country: Country, typed: string): PhoneCheck {
  const text = typed.trim()
  if (!text) return { ok: true, value: '' }
  if (text.startsWith('+')) return { ok: false, value: text, error: 'Choose the country code from the list and type the rest of the number' }
  if (!/^[0-9()\-. ]+$/.test(text)) return { ok: false, value: text, error: 'Use only digits, spaces and - ( ) .' }
  const digits = text.replace(/\D/g, '').replace(/^0/, '')
  const total = country.dial.length + digits.length
  if (total < 7 || total > 15) return { ok: false, value: text, error: 'A phone number has 7 to 15 digits with its country code' }
  return { ok: true, value: `+${country.dial}${digits}` }
}

/** "+2348132452315" as "+234 8132452315". A number saved without a country code is shown as it was written. */
export function formatPhone(stored: string): string {
  const { country, national } = splitPhone(stored)
  return country ? `+${country.dial} ${national}` : stored
}

/** Whether two saved numbers are the same number, whatever spaces and punctuation they were written with. */
export const samePhone = (a: string | null | undefined, b: string | null | undefined) => (a ?? '').replace(/\D/g, '') === (b ?? '').replace(/\D/g, '')
