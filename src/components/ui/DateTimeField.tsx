import { X } from './PixelIcons'
import { ChevronLeft, ChevronRight } from './DotArrows'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { useVisibleArea } from '../../hooks/useVisibleArea'
import { cn } from '../../lib/cn'
import { atWall, dateText, monthName, nextFullHour, wallOf } from '../../lib/dates'

/**
 * Choosing a date and a time. One design on every device, in place of the browser's own picker (which looks different on each phone):
 * a row of day chips for the month, with the chosen day outlined in the accent colour, an hour wheel and a minute wheel to turn, and one
 * large button to set it. It holds and gives back the same text the browser's picker did, "2026-12-28T15:30" (the clock in the zone in use),
 * and "" for none. The hour wheel runs from 00 to 24: 24 is midnight at the end of the chosen day, so it is given back as 00:00 on the next day.
 */

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const two = (n: number) => String(n).padStart(2, '0')
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
const weekdayOf = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).getUTCDay()

interface Parts { y: number; m: number; d: number; h: number; min: number }

function parse(value: string): Parts | null {
  const r = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value)
  return r ? { y: +r[1]!, m: +r[2]! - 1, d: +r[3]!, h: +r[4]!, min: +r[5]! } : null
}
const compose = (p: Parts) => `${String(p.y).padStart(4, '0')}-${two(p.m + 1)}-${two(p.d)}T${two(p.h)}:${two(p.min)}`
/** With nothing chosen yet, the picker starts at the next full hour. */
function nextHour(): Parts {
  const w = wallOf(nextFullHour())
  return { y: w.year, m: w.month, d: w.day, h: w.hour, min: w.minute }
}
/** "Thu, 28 Dec, 15:30": on the 24-hour clock, which is the one the wheels turn. */
function describe(p: Parts): string {
  return `${dateText(atWall(p.y, p.m, p.d, 12), { weekday: 'short', day: 'numeric', month: 'short' })}, ${two(p.h)}:${two(p.min)}`
}

export function DateTimeField({ label, ariaLabel, value, onChange, clearable, invalid, placeholder = 'Not set', compact, id, className }: {
  /** Shown above the box. Without one, give `ariaLabel`. */
  label?: string
  ariaLabel?: string
  value: string
  onChange: (value: string) => void
  /** Adds Clear to the picker, for a time that is allowed to be empty. */
  clearable?: boolean
  invalid?: boolean
  placeholder?: string
  /** Plain small text instead of a box, for a time shown inside a list row. */
  compact?: boolean
  id?: string
  className?: string
}) {
  const auto = useId()
  const fid = id ?? auto
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const parts = parse(value)
  const text = parts ? describe(parts) : ''
  const title = label ?? ariaLabel ?? 'Date and time'
  const close = () => { setOpen(false); trigger.current?.focus() }

  const box = (
    <button ref={trigger} id={fid} type="button" aria-haspopup="dialog" aria-expanded={open} aria-label={label ? undefined : ariaLabel}
      aria-invalid={invalid || undefined} aria-describedby={`${fid}-value`} onClick={() => setOpen(true)}
      className={compact
        ? 'meta mt-0.5 flex h-7 max-w-full items-center rounded-control border border-transparent text-left transition-colors duration-150 ease-calm hover:border-line'
        : cn('flex h-10 w-full items-center rounded-control border bg-card px-3 text-left text-[14px] text-ink transition-colors duration-150 ease-calm hover:border-ink/25', invalid ? 'border-danger' : 'border-line')}>
      <span id={`${fid}-value`} className={cn('truncate', !text && !compact && 'text-ink3')}>{text || placeholder}</span>
    </button>
  )

  return (
    <>
      {label ? (
        <div className={cn('space-y-1.5', className)}>
          <label htmlFor={fid} className="label block">{label}</label>
          {box}
        </div>
      ) : box}
      {open && (
        <Sheet title={title} initial={value} clearable={!!clearable && !!parts} onClose={close}
          onSet={(v) => { onChange(v); close() }} onClear={() => { onChange(''); close() }} />
      )}
    </>
  )
}

function Sheet({ title, initial, clearable, onSet, onClear, onClose }: {
  title: string
  initial: string
  clearable: boolean
  onSet: (value: string) => void
  onClear: () => void
  onClose: () => void
}) {
  const area = useVisibleArea()
  const start = useMemo(() => parse(initial) ?? nextHour(), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [date, setDate] = useState({ y: start.y, m: start.m, d: start.d })
  const [view, setView] = useState({ y: start.y, m: start.m })
  const [hour, setHour] = useState(start.h) // 0 to 24
  const [minute, setMinute] = useState(start.min)
  const titleId = useId()
  const days = useRef<HTMLDivElement>(null)
  const typing = useRef(false)

  // Minutes go in fives, and a time that is not on a five (14:07) keeps its own minute in the list, so opening and setting never changes it.
  const minutes = useMemo(() => {
    const all = Array.from({ length: 12 }, (_, i) => i * 5)
    if (!all.includes(start.min)) all.push(start.min)
    return all.sort((a, b) => a - b)
  }, [start.min])

  // 24 is the end of the day, and there is no 24:30: while it is chosen the minute wheel holds only 00 (the minute chosen before is kept for when the hour goes back).
  const midnight = hour === 24
  const wheelMinutes = midnight ? [0] : minutes
  const setClock = () => {
    if (!midnight) return compose({ ...date, h: hour, min: minute })
    const n = new Date(Date.UTC(date.y, date.m, date.d + 1))
    return compose({ y: n.getUTCFullYear(), m: n.getUTCMonth(), d: n.getUTCDate(), h: 0, min: 0 })
  }

  // Escape closes the picker and not the dialog it was opened from: this listener comes first and stops it there.
  const closing = useRef(onClose)
  closing.current = onClose
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closing.current() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const inView = date.y === view.y && date.m === view.m
  // The chosen day comes to the middle of the row of days (or the row starts at the first when the chosen day is in another month).
  useLayoutEffect(() => {
    const row = days.current
    if (!row) return
    const chip = row.querySelector<HTMLElement>('[data-selected="true"]')
    row.scrollLeft = chip ? Math.max(0, chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2) : 0
    if (typing.current) { typing.current = false; row.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true }) }
  }, [view.y, view.m, date.y, date.m, date.d])
  useEffect(() => { days.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true }) }, [])

  const step = (by: number) => setView((v) => { const n = new Date(Date.UTC(v.y, v.m + by, 1)); return { y: n.getUTCFullYear(), m: n.getUTCMonth() } })
  const moveDay = (by: number) => {
    const n = new Date(Date.UTC(date.y, date.m, date.d + by))
    typing.current = true
    setDate({ y: n.getUTCFullYear(), m: n.getUTCMonth(), d: n.getUTCDate() })
    setView({ y: n.getUTCFullYear(), m: n.getUTCMonth() })
  }
  const onDayKey = (e: KeyboardEvent) => {
    const by = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!by) return
    e.preventDefault()
    // From a month other than the one chosen in, the arrows start from the first day shown.
    if (!inView) { typing.current = true; setDate({ y: view.y, m: view.m, d: 1 }); return }
    moveDay(by)
  }

  const count = daysIn(view.y, view.m)
  return createPortal(
    <div className="fixed inset-0 z-[70] grid place-items-end bg-scrim sm:place-items-center sm:p-4" style={area}
      onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId}
        className="dialog-card flex w-full max-w-sm animate-rise flex-col overflow-y-auto rounded-t-panel bg-card shadow-float sm:rounded-panel">
        <div className="relative flex h-14 shrink-0 items-center justify-center border-b border-line px-14">
          {clearable && (
            <button type="button" onClick={onClear} className="absolute left-4 rounded-control px-2 py-1 text-[14px] text-ink2 transition-colors duration-150 ease-calm hover:bg-raised hover:text-ink">Clear</button>
          )}
          <h2 id={titleId} className="truncate text-[17px] font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close"
            className="absolute right-3 grid h-8 w-8 place-items-center rounded-full text-ink3 transition-colors duration-150 ease-calm hover:bg-raised hover:text-ink">
            <X className="x-turn" size={16} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        <div className="shrink-0 border-b border-line pb-4 pt-2">
          <div className="flex items-center justify-between px-3">
            <button type="button" onClick={() => step(-1)} aria-label="Previous month"
              className="grid h-8 w-8 place-items-center rounded-full text-ink2 transition-colors duration-150 ease-calm hover:bg-raised hover:text-ink">
              <ChevronLeft size={18} strokeWidth={1.5} aria-hidden="true" />
            </button>
            <p aria-live="polite" className="text-[14px] font-medium">{monthName(view.m)} {view.y}</p>
            <button type="button" onClick={() => step(1)} aria-label="Next month"
              className="grid h-8 w-8 place-items-center rounded-full text-ink2 transition-colors duration-150 ease-calm hover:bg-raised hover:text-ink">
              <ChevronRight size={18} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
          <div ref={days} role="radiogroup" aria-label="Day" onKeyDown={onDayKey} className="no-scrollbar relative mt-2 flex gap-2 overflow-x-auto px-5 py-1">
            {Array.from({ length: count }, (_, i) => i + 1).map((d) => {
              const on = inView && date.d === d
              const stop = inView ? on : d === 1 // the one chip the Tab key stops at
              return (
                <button key={d} type="button" role="radio" aria-checked={on} tabIndex={stop ? 0 : -1} data-selected={on}
                  data-date={`${String(view.y).padStart(4, '0')}-${two(view.m + 1)}-${two(d)}`}
                  aria-label={`${WEEKDAYS[weekdayOf(view.y, view.m, d)]} ${d} ${monthName(view.m)} ${view.y}`}
                  onClick={() => setDate({ y: view.y, m: view.m, d })}
                  className={cn('flex h-[68px] w-[68px] shrink-0 flex-col items-center justify-center rounded-card border transition-colors duration-150 ease-calm',
                    on ? 'border-accent text-accent ring-1 ring-accent' : 'border-line bg-raised text-ink2 hover:border-ink/25')}>
                  <span aria-hidden="true" className="text-[13px] leading-4">{WEEKDAYS[weekdayOf(view.y, view.m, d)]}</span>
                  <span aria-hidden="true" className="mt-1 text-[20px] leading-6">{d}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="relative flex shrink-0 justify-center gap-10 border-b border-line">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 border-y border-line" style={{ top: PAD, height: ROW }} />
          <Wheel label="Hour" items={Array.from({ length: 25 }, (_, i) => two(i))} index={hour} onIndex={setHour} />
          <Wheel label="Minute" items={wheelMinutes.map(two)} index={midnight ? 0 : Math.max(0, minutes.indexOf(minute))} onIndex={(i) => { if (!midnight) setMinute(minutes[i]!) }} />
        </div>

        <div className="shrink-0 px-5 pb-5 pt-4">
          <button type="button" onClick={() => onSet(setClock())}
            className="h-12 w-full rounded-full bg-accent text-[16px] font-medium text-white transition-colors duration-150 ease-calm hover:bg-accent-hover active:scale-[0.99]">
            Set
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

const ROW = 36 // px for each number on a wheel
const PAD = ROW * 2 // five rows show, so two above and two below the one in the middle
const HEIGHT = ROW * 5

/**
 * A column of numbers that turns: scroll or swipe it and the number in the middle (between the two lines) is the one chosen; click a number to
 * bring it there; or use the arrow keys, Page Up and Down, Home and End, or type the digits. Numbers fade the further they are from the middle.
 */
function Wheel({ label, items, index, onIndex }: { label: string; items: string[]; index: number; onIndex: (i: number) => void }) {
  const list = useRef<HTMLUListElement>(null)
  const settle = useRef(0)
  const frame = useRef(0)
  const typed = useRef({ text: '', time: 0 })
  const [pos, setPos] = useState(index) // where the wheel is now, in numbers, between the two it is turning through
  const base = useId()
  const last = items.length - 1
  const clamp = (n: number) => Math.max(0, Math.min(last, n))

  const turnTo = (i: number, smooth: boolean) => {
    const el = list.current
    if (!el || Math.abs(el.scrollTop - i * ROW) < 1) return
    if (typeof el.scrollTo === 'function') el.scrollTo({ top: i * ROW, behavior: smooth ? 'smooth' : 'auto' })
    else el.scrollTop = i * ROW
  }
  // At the start, and when the numbers change (the minutes are only 00 while the hour is 24), it is put where the chosen number is.
  useLayoutEffect(() => { turnTo(index, false); setPos(index) }, [items.length]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { turnTo(index, true); setPos((p) => (Math.abs(p - index) < 0.01 ? p : p)) }, [index]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { window.clearTimeout(settle.current); cancelAnimationFrame(frame.current) }, [])

  const onScroll = () => {
    const el = list.current!
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => setPos(el.scrollTop / ROW))
    // Once it has stopped moving, the number it stopped on is the one chosen.
    window.clearTimeout(settle.current)
    settle.current = window.setTimeout(() => onIndex(clamp(Math.round(el.scrollTop / ROW))), 110)
  }

  const onKey = (e: KeyboardEvent) => {
    let n = -1
    if (e.key === 'ArrowDown') n = index + 1
    else if (e.key === 'ArrowUp') n = index - 1
    else if (e.key === 'PageDown') n = index + 5
    else if (e.key === 'PageUp') n = index - 5
    else if (e.key === 'Home') n = 0
    else if (e.key === 'End') n = last
    else if (/^\d$/.test(e.key)) {
      const now = Date.now()
      const t = typed.current
      t.text = now - t.time > 900 ? e.key : t.text + e.key
      t.time = now
      const hit = items.findIndex((x) => x.startsWith(t.text.slice(-2)))
      if (hit >= 0) { e.preventDefault(); onIndex(hit) }
      return
    } else return
    e.preventDefault()
    onIndex(clamp(n))
  }

  return (
    <ul ref={list} role="listbox" aria-label={label} tabIndex={0} aria-activedescendant={`${base}-${index}`} onKeyDown={onKey} onScroll={onScroll}
      style={{ height: HEIGHT, paddingTop: PAD, paddingBottom: PAD }}
      className="no-scrollbar w-20 snap-y snap-mandatory overflow-y-scroll overscroll-contain rounded-control focus-visible:outline-none">
      {items.map((t, i) => {
        const away = Math.abs(i - pos)
        return (
          <li key={t} id={`${base}-${i}`} role="option" aria-selected={i === index} onClick={() => onIndex(i)}
            style={{ height: ROW, opacity: Math.max(0.14, 1 - away * 0.42), transform: `scale(${1 - Math.min(away, 3) * 0.07})` }}
            className="grid cursor-pointer snap-center snap-always place-items-center text-[24px] leading-none tabular-nums text-ink">
            {t}
          </li>
        )
      })}
    </ul>
  )
}
