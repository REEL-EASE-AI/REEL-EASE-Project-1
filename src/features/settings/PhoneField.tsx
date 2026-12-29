import { Check } from '../../components/ui/PixelIcons'
import { ChevronDown } from '../../components/ui/DotArrows'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { COUNTRIES, splitPhone, type Country } from '../../lib/phone'
import { cn } from '../../lib/cn'

/**
 * Every dialling code once, from the lowest up. The list shows codes and no country names; the two countries that share +1 are one row, and the
 * number is kept as "+" and digits, so the code is all that is saved.
 */
const CODES = [...new Set(COUNTRIES.map((c) => c.dial))].sort((a, b) => Number(a) - Number(b))
const countryFor = (dial: string) => COUNTRIES.find((c) => c.dial === dial)!

const LIST_MAX = 232 // px: about seven rows, so the row that peeks out below says the list goes on
const EDGE = 8 // px kept clear at the edge of the screen

/**
 * The country code: a button showing the code now chosen, and a short list of codes under it, in the look of the other lists (a card on a
 * hairline, rows that shade on hover, a tick on the chosen one). It is drawn over the page, so the dialog's own scroll area does not clip it, and
 * it opens upwards when there is no room below. It is used with the arrow keys, and typing digits ("2", "3", "4") goes to the code that starts with them.
 */
function CodePicker({ country, onPick }: { country: Country; onPick: (country: Country) => void }) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [at, setAt] = useState<{ left: number; width: number; top?: number; bottom?: number; max: number }>({ left: 0, width: 0, max: LIST_MAX })
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const typed = useRef({ text: '', time: 0 })
  const base = useId()

  const close = (restoreFocus: boolean) => { setOpen(false); if (restoreFocus) button.current?.focus() }
  const show = () => {
    const r = button.current!.getBoundingClientRect()
    // What can be seen: the on-screen keyboard on a phone covers part of the page without shrinking it.
    const v = window.visualViewport
    const seenTop = v ? v.offsetTop : 0
    const seenBottom = v ? v.offsetTop + v.height : window.innerHeight
    const below = seenBottom - r.bottom - EDGE - 4
    const above = r.top - seenTop - EDGE - 4
    const up = below < Math.min(LIST_MAX, 160) && above > below
    setAt({
      left: r.left, width: r.width, max: Math.min(LIST_MAX, Math.max(96, up ? above : below)),
      ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
    })
    setActive(Math.max(0, CODES.indexOf(country.dial)))
    typed.current = { text: '', time: 0 } // digits typed the last time it was open are not part of this time
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    list.current?.focus({ preventScroll: true })
    const onDown = (e: PointerEvent) => {
      const n = e.target as Node
      if (!list.current?.contains(n) && !button.current?.contains(n)) setOpen(false)
    }
    // The list does not follow a page that moves under it (but its own scrolling is not that).
    const away = (e: Event) => { if (!list.current?.contains(e.target as Node)) setOpen(false) }
    const gone = () => setOpen(false)
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('scroll', away, true)
    window.addEventListener('resize', gone)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('scroll', away, true)
      window.removeEventListener('resize', gone)
    }
  }, [open])
  useEffect(() => { if (open) list.current?.querySelector('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' }) }, [open, active])

  const choose = (dial: string) => { onPick(country.dial === dial ? country : countryFor(dial)); close(true) }

  const onKey = (e: KeyboardEvent) => {
    const last = CODES.length - 1
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true) } // closes the list, not the dialog
    else if (e.key === 'Tab') close(false)
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, last)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0) }
    else if (e.key === 'End') { e.preventDefault(); setActive(last) }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(CODES[active]!) }
    else if (/^\d$/.test(e.key)) {
      const now = Date.now()
      const t = typed.current
      t.text = now - t.time > 900 ? e.key : t.text + e.key
      t.time = now
      const i = CODES.findIndex((c) => c.startsWith(t.text))
      if (i >= 0) setActive(i)
    }
  }

  return (
    <>
      <button ref={button} type="button" aria-label={`Country code +${country.dial}`} aria-haspopup="listbox" aria-expanded={open}
        onClick={() => (open ? close(false) : show())}
        onKeyDown={(e) => { if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); show() } }}
        className={cn('flex h-10 w-24 shrink-0 items-center justify-between rounded-control border bg-card pl-3 pr-2.5 text-[14px] text-ink transition-colors duration-150 ease-calm hover:border-ink/25', open ? 'border-ink/25' : 'border-line')}>
        <span>+{country.dial}</span>
        <ChevronDown size={15} strokeWidth={1.5} className={cn('shrink-0 text-ink3 transition-transform duration-150 ease-calm', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && createPortal(
        <div style={{ left: at.left, width: at.width, top: at.top, bottom: at.bottom }}
          className="fixed z-[60] animate-rise overflow-hidden rounded-card border border-line bg-card shadow-float">
          <ul ref={list} role="listbox" aria-label="Country code" tabIndex={-1} onKeyDown={onKey} style={{ maxHeight: at.max }}
            aria-activedescendant={`${base}-${CODES[active]}`} className="rail-scroll overflow-y-auto p-1 focus:outline-none">
            {CODES.map((dial, i) => {
              const on = dial === country.dial
              return (
                <li key={dial} id={`${base}-${dial}`} role="option" aria-selected={on} data-active={i === active}
                  onClick={() => choose(dial)} onMouseMove={() => active !== i && setActive(i)}
                  className={cn('flex cursor-pointer items-center justify-between gap-2 rounded-control px-2.5 py-1.5 text-[14px] leading-5', i === active ? 'bg-raised text-ink' : 'text-ink2', on && 'font-medium text-ink')}>
                  <span>+{dial}</span>
                  {on && <Check size={14} strokeWidth={2} className="tick-draw shrink-0 text-ink" aria-hidden="true" />}
                </li>
              )
            })}
          </ul>
        </div>,
        document.body,
      )}
    </>
  )
}

/**
 * The phone number as two parts: the country code, picked from a list of codes, and the number. A number typed or pasted with a "+" and a
 * code from the list picks that code by itself, so "+234 813 245 2315" fills in both.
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
        <CodePicker country={country} onPick={(c) => onChange(c, number)} />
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
