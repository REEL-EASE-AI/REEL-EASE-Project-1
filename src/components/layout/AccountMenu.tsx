import { Check, Globe, Search, Sparkles, UserRound } from '../ui/PixelIcons'
import type { LucideIcon } from 'lucide-react'
import { ChevronRight } from '../ui/DotArrows'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { useAssistantUi } from '../../features/ai-assistant/AssistantProvider'
import { TWIN } from '../../features/ai-assistant/twin'
import { type Theme, useTheme } from '../../hooks/useTheme'
import { useAction } from '../../hooks/useAction'
import { cn } from '../../lib/cn'
import { normalisePreferences } from '../../lib/preferences'
import { deviceZone, zoneOptions } from '../../lib/timezones'
import { Avatar } from '../ui/Avatar'

// The card is 16.5rem (264px) wide, with 28px rows, 14px words for what you press and 13px for the small print.
const ROW = 'flex h-7 w-full items-center gap-2 rounded-control px-3 text-[14px] text-ink2 transition-colors duration-150 ease-calm hover:bg-raised hover:text-ink'
const SECTION = 'border-t border-line p-1'
const THEMES: Array<[Theme, string]> = [['system', 'System'], ['dark', 'Dark'], ['light', 'Light']]
/** The list's own height limit (its rows), and what is needed round them: the search box and the edges. */
const LIST_MAX = 304
const LIST_MIN = 120
const LIST_CHROME = 48
const SCREEN_EDGE = 12

/** The pause between the pointer arriving on the Timezone row and the list opening beside it, and between leaving and it closing. */
const OPEN_AFTER_MS = 150
const CLOSE_AFTER_MS = 250

/**
 * The person's picture in the corner, and what opens from it: who they are (name and email), where their own pages are (and the way back to the
 * landing page), light or dark, the time zone, and logging out. The choice of theme stays open so it can be tried; anything else closes the menu.
 */
export function AccountMenu({ withLinks = true }: {
  /** Off on the landing page, where the profile and the chat are not offered: it keeps the name, the theme, the time zone and logging out. */
  withLinks?: boolean
}) {
  const { user, logout } = useAuth()
  const { settings } = useStore()
  const { theme, setTheme } = useTheme()
  const chat = useAssistantUi()
  const nav = useNavigate()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const name = settings.display_name || user?.email.split('@')[0] || 'You'
  const who = settings.username || name // the name the menu greets them by

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  const signOut = async () => {
    setOpen(false)
    await logout()
    // Inside the app a signed-out person has nothing to see, so they go to the login page. Anywhere else (the landing page) they
    // stay where they are: the page simply turns into its signed-out version.
    if (pathname.startsWith('/app')) nav('/login', { replace: true })
  }

  const links: Array<[string, string, LucideIcon]> = [
    ['My profile', '/app/settings', UserRound],
  ]

  return (
    <div ref={box} className="relative shrink-0">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label="Your account"
        className="grid h-9 w-9 place-items-center rounded-full ring-1 ring-line transition-shadow duration-150 ease-calm hover:ring-ink/25">
        <Avatar name={name} size={36} src={settings.avatar_url} />
      </button>
      {open && (
        // From a tablet up there is no overflow clipping here: the time zone list opens out beside the card. On a phone the card scrolls inside itself (the list opens below its row) so Log out is never under the tab bar.
        <div role="menu" aria-label="Your account" className="rail-scroll absolute right-0 top-12 z-40 max-h-[calc(100dvh-8rem)] w-[16.5rem] animate-rise overflow-y-auto rounded-card border border-line bg-card shadow-float sm:max-h-none sm:overflow-visible">
          <div className="px-4 py-3">
            <p className="truncate text-[14px] font-semibold" title={who}>{who}</p>
            <p className="truncate text-[13px] text-ink2" title={user?.email}>{user?.email}</p>
          </div>

          {withLinks && <div className={SECTION}>
            {links.map(([label, to, Icon]) => (
              <Link key={to} role="menuitem" to={to} onClick={() => setOpen(false)} className={ROW}>
                <Icon size={15} strokeWidth={1.5} aria-hidden="true" />{label}
              </Link>
            ))}
            {/* ORA is a person to talk to, not a page: this opens the chat. Its settings are under Settings. */}
            <button type="button" role="menuitem" onClick={() => { setOpen(false); chat.open() }} className={ROW}>
              <Sparkles size={15} strokeWidth={1.5} aria-hidden="true" />{TWIN.name}
            </button>
            {/* Back to the page people first see, from inside the app, on a phone and on a desktop (this is the same menu). */}
            <Link role="menuitem" to="/" onClick={() => setOpen(false)} className={ROW}>
              <Globe size={15} strokeWidth={1.5} aria-hidden="true" />Return to web
            </Link>
          </div>}

          <div role="group" aria-label="Theme" className={SECTION}>
            <p className="px-3 pb-0.5 pt-1 text-[13px] text-ink3">Theme</p>
            {THEMES.map(([id, label]) => {
              const on = theme === id
              return (
                <button key={id} type="button" role="menuitemradio" aria-checked={on} onClick={() => setTheme(id)}
                  className={cn(ROW, on && 'font-medium text-ink')}>
                  <span aria-hidden="true" className="grid h-[15px] w-[15px] shrink-0 place-items-center">{on && <span className="h-2 w-2 rounded-full bg-ink" />}</span>
                  {label}
                </button>
              )
            })}
          </div>

          <TimezoneRow />

          <div className={SECTION}>
            <button type="button" role="menuitem" onClick={() => void signOut()} className={ROW}>
              Log out
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * "Timezone", with what it is now, and a list that opens beside it when the pointer rests on the row (or it is pressed, or the right
 * arrow is). The list has a search box, "Auto detect" first, and then every zone from west to east. Choosing one is saved with the
 * account and applies everywhere at once.
 */
function TimezoneRow() {
  const { settings, saveSettings } = useStore()
  const save = useAction()
  const device = deviceZone()
  const options = useMemo(() => zoneOptions(), []) // as of the moment the menu opened, which is when the offsets are right
  const chosen = normalisePreferences(settings.preferences).timeZone
  const [list, setList] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const timer = useRef<number | undefined>(undefined)
  const row = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const scroller = useRef<HTMLUListElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  // The list starts level with the top of the Timezone row and opens downwards. When the window is too short for that, it is
  // made shorter first, and only if it still does not fit is it moved up, by just as much as it needs.
  const [fit, setFit] = useState({ rows: LIST_MAX, lift: 0 })

  useEffect(() => () => window.clearTimeout(timer.current), [])
  useLayoutEffect(() => {
    if (!list || !wrap.current) return
    const room = window.innerHeight - wrap.current.getBoundingClientRect().top - SCREEN_EDGE
    const rows = Math.min(LIST_MAX, Math.max(LIST_MIN, room - LIST_CHROME))
    setFit({ rows, lift: Math.max(0, rows + LIST_CHROME - room) })
  }, [list])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const zones = options.filter((o) => !q || o.search.includes(q)).map((o) => ({ id: o.id, title: o.label, sub: undefined as string | undefined }))
    const auto = { id: '', title: 'Auto detect', sub: device }
    return !q || 'auto detect'.includes(q) || device.toLowerCase().includes(q) ? [auto, ...zones] : zones
  }, [options, query, device])

  useEffect(() => { setActive(0) }, [query])
  useEffect(() => { scroller.current?.querySelector('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' }) }, [active, list])

  const subtitle = chosen ? (options.find((o) => o.id === chosen)?.label ?? chosen) : `Auto (${device})`

  const openSoon = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setList(true), OPEN_AFTER_MS) }
  const closeSoon = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => { setList(false); setQuery('') }, CLOSE_AFTER_MS) }
  const closeNow = () => { window.clearTimeout(timer.current); setList(false); setQuery('') }

  const choose = async (zone: string) => {
    const ok = await save.run(async () => { await saveSettings({ preferences: { ...settings.preferences, timeZone: zone } }); return true })
    if (ok) closeNow()
  }

  const onSearchKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, shown.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); const pick = shown[active]; if (pick) void choose(pick.id) }
    else if (e.key === 'Escape' || e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); closeNow(); row.current?.focus() } // closes the list, not the whole card
  }

  // On a phone the list opens below its row, inside the card (beside it there is no room), and is not typed into until it is tapped: the keyboard would cover it.
  const touch = () => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
  const opened = (key: boolean) => { window.clearTimeout(timer.current); setList(true); if (key && !touch()) window.setTimeout(() => search.current?.focus(), 0) }

  return (
    <div ref={wrap} className={cn(SECTION, 'relative')} onMouseEnter={openSoon} onMouseLeave={closeSoon}>
      <button ref={row} type="button" role="menuitem" aria-haspopup="listbox" aria-expanded={list}
        onClick={() => (list ? closeNow() : opened(true))}
        onKeyDown={(e) => { if (e.key === 'ArrowRight') { e.preventDefault(); opened(true) } }}
        className={cn(ROW, 'h-auto justify-between py-1')}>
        <span className="min-w-0 text-left">
          <span className="block text-[14px] text-ink">Timezone</span>
          <span className="block truncate text-[13px] text-ink2" title={subtitle}>{subtitle}</span>
        </span>
        <ChevronRight size={15} strokeWidth={1.5} className="shrink-0 text-ink3" aria-hidden="true" />
      </button>

      {list && (
        <div style={{ top: 4 - fit.lift }} className="mx-1 mb-1 overflow-hidden rounded-card border border-line bg-card sm:absolute sm:right-full sm:z-50 sm:m-0 sm:mr-1 sm:w-[17rem] sm:shadow-float">
          <div className="flex items-center gap-2 border-b border-line px-2.5">
            <Search size={14} strokeWidth={1.5} className="shrink-0 text-ink3" aria-hidden="true" />
            <input ref={search} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onSearchKey} placeholder="Search timezone..."
              role="combobox" aria-expanded="true" aria-controls="timezone-list" aria-autocomplete="list" aria-label="Search timezone"
              aria-activedescendant={shown[active] ? `tz-${shown[active]!.id || 'auto'}` : undefined}
              className="h-9 min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-ink3" />
          </div>
          <ul ref={scroller} id="timezone-list" role="listbox" aria-label="Timezone" style={{ maxHeight: fit.rows }} className="rail-scroll overflow-y-auto p-1">
            {shown.map((z, i) => {
              const on = z.id === chosen
              return (
                <li key={z.id || 'auto'} id={`tz-${z.id || 'auto'}`} role="option" aria-selected={on} data-active={i === active}
                  onClick={() => void choose(z.id)} onMouseMove={() => active !== i && setActive(i)}
                  className={cn('flex cursor-pointer items-center justify-between gap-2 rounded-control px-2 py-1 text-[13px] leading-5', i === active ? 'bg-raised text-ink' : 'text-ink2')}>
                  <span className="min-w-0">
                    <span className="block truncate">{z.title}</span>
                    {z.sub && <span className="block truncate text-[12px] text-ink3">{z.sub}</span>}
                  </span>
                  {on && <Check size={14} strokeWidth={2} className="tick-draw shrink-0 text-ink" aria-hidden="true" />}
                </li>
              )
            })}
            {shown.length === 0 && <li role="presentation" className="px-2 py-3 text-center text-[13px] text-ink3">No timezone matches</li>}
          </ul>
          {save.error && <p role="alert" className="border-t border-line px-2.5 py-1.5 text-[11px] text-danger">{save.error}</p>}
        </div>
      )}
    </div>
  )
}
