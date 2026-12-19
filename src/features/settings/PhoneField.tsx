import { useId } from 'react'
import { COUNTRIES_BY_NAME, countryByIso, splitPhone, type Country } from '../../lib/phone'
import { cn } from '../../lib/cn'

/**
 * The phone number as two parts: the country code, picked from a list, and the number. A number typed or pasted with a "+" and a
 * code from the list picks that country by itself, so "+234 813 245 2315" fills in both.
 */
export function PhoneField({ country, number, error, onChange }: {
  country: Country
  number: string
  error?: string
  onChange: (country: Country, number: string) => void
}) {
  const id = useId()
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="label block">Phone number</label>
      <div className="flex gap-2">
        <select aria-label="Country code" value={country.iso} onChange={(e) => onChange(countryByIso(e.target.value) ?? country, number)}
          className="h-10 w-44 shrink-0 rounded-control border border-line bg-card px-2.5 text-[14px] text-ink transition-colors duration-150 ease-calm hover:border-ink/25">
          {COUNTRIES_BY_NAME.map((c) => <option key={c.iso} value={c.iso}>{c.name} +{c.dial}</option>)}
        </select>
        <input id={id} type="tel" inputMode="tel" autoComplete="tel-national" maxLength={30} value={number} placeholder="Add a number"
          aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined}
          onChange={(e) => {
            const typed = e.target.value
            const whole = typed.trim().startsWith('+') ? splitPhone(typed) : null
            if (whole?.country) onChange(whole.country, whole.national)
            else onChange(country, typed.replace(/^\s+/, '')) // the space typed after a code that has just picked its country is not part of the number
          }}
          className={cn('h-10 min-w-0 flex-1 rounded-control border bg-card px-3 text-[14px] text-ink placeholder:text-ink3 transition-colors duration-150 ease-calm hover:border-ink/25', error ? 'border-danger' : 'border-line')} />
      </div>
      {error && <p id={`${id}-err`} role="alert" className="text-[13px] text-danger">{error}</p>}
    </div>
  )
}
