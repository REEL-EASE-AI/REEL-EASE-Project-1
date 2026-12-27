import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { CircleHelp, Search } from '../ui/PixelIcons'
import { useStore } from '../../app/DataProvider'
import { useMedia } from '../../hooks/useMedia'
import { cn } from '../../lib/cn'
import { LiquidGlass } from '../ui/LiquidGlass'
import { Logo } from '../ui/Logo'
import { HelpPanel } from '../../features/help/HelpPanel'
import { AccountMenu } from './AccountMenu'
import { FeedbackButton } from './FeedbackButton'
import { NotificationsBell } from './NotificationsBell'

/** From here the sidebar rail and the slim top bar are used; below it the tab bar and the small header. Matches Tailwind's lg. */
const DESKTOP = '(min-width: 1024px)'

/**
 * Finds tasks and lists. Two shapes of the same search: a wide box on phones and tablets, and on desktop a compact pill
 * in the top bar that opens out while it is used, and that the / key jumps to from anywhere you are not typing.
 */
function SearchBox({ pill }: { pill?: boolean }) {
  const { tasks, lists } = useStore()
  const nav = useNavigate()
  const field = useRef<HTMLInputElement>(null)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const needle = q.trim().toLowerCase()
  const hits = useMemo(() => {
    if (!needle) return []
    const l = lists.filter((x) => x.name.toLowerCase().includes(needle)).map((x) => ({ key: `l-${x.id}`, label: x.name, sub: 'List', to: `/app/tasks/${x.id}` }))
    const t = tasks.filter((x) => x.text.toLowerCase().includes(needle)).slice(0, 6)
      .map((x) => ({ key: `t-${x.id}`, label: x.text, sub: lists.find((y) => y.id === x.list_id)?.name ?? '', to: `/app/tasks/${x.list_id}` }))
    return [...l, ...t].slice(0, 7)
  }, [needle, tasks, lists])

  useEffect(() => {
    if (!pill) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return
      const at = e.target instanceof HTMLElement ? e.target : null
      if (at && (at.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName))) return // a / typed in a field is a /
      if (document.querySelector('[aria-modal="true"]')) return // not behind a pop-up card
      e.preventDefault() // the / itself is not typed into the box
      field.current?.focus()
      field.current?.select()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [pill])

  const go = (to: string) => { setQ(''); setOpen(false); field.current?.blur(); nav(to) }

  return (
    <div className={cn('relative', pill ? 'shrink-0' : 'min-w-0 flex-1')}>
      <label htmlFor={pill ? 'global-search' : 'global-search-wide'} className="sr-only">Search tasks and lists</label>
      <Search size={pill ? 15 : 18} strokeWidth={1.5} className={cn('pointer-events-none absolute top-1/2 -translate-y-1/2 text-ink3', pill ? 'left-3.5' : 'left-4')} aria-hidden="true" />
      <input ref={field} id={pill ? 'global-search' : 'global-search-wide'} value={q} autoComplete="off" placeholder={pill ? 'Search...' : 'Find your task or list'}
        aria-keyshortcuts={pill ? '/' : undefined}
        onChange={(e) => { setQ(e.target.value); setOpen(true) }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => { if (e.key === 'Escape') { setOpen(false); field.current?.blur() } if (e.key === 'Enter' && hits[0]) go(hits[0].to) }}
        className={cn(
          'rounded-full border border-line bg-card placeholder:text-ink3 outline-none focus:outline-none focus-visible:outline-none',
          pill
            ? 'h-9 w-[176px] pl-9 pr-4 text-[13px] transition-[width,border-color] duration-200 ease-calm focus:w-[320px] focus:border-ink/25 max-xl:focus:w-[260px] dark:bg-transparent' // in the top bar's glass, in the dark theme, an outline only
            : 'h-12 w-full pl-12 pr-4 text-[14px] shadow-[0_1px_4px_-1px_rgb(var(--ink)/0.04)] short:h-10 dark:bg-transparent', // on a phone in the dark theme it is an outline only, with no fill
        )} />
      {open && needle && (
        <ul role="listbox" className={cn('absolute z-40 overflow-hidden rounded-card border border-line bg-card p-1.5 shadow-float', pill ? 'right-0 top-11 w-[360px] max-w-[calc(100vw-2rem)]' : 'inset-x-0 top-14')}>
          {hits.length === 0 && <li className="px-3 py-3 text-[13px] text-ink2">No matches</li>}
          {hits.map((h) => (
            <li key={h.key} role="option" aria-selected="false">
              <button onMouseDown={(e) => e.preventDefault()} onClick={() => go(h.to)}
                className="flex w-full items-baseline justify-between gap-3 rounded-control px-3 py-2 text-left text-[14px] hover:bg-raised">
                <span className="truncate">{h.label}</span><span className="meta shrink-0">{h.sub}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** A round button in the top bar's glass. In the dark theme it has no fill, like the bell and the search beside it (it fills only under a finger or the pointer). */
const iconButton = 'relative grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-card text-ink transition-colors duration-150 ease-calm hover:bg-raised dark:bg-transparent dark:hover:bg-raised'
/** The same button, as big as the search beside it on a phone, and lifted off the page like it. In the dark theme it has no fill, like the search (it fills only under a finger or the pointer). */
const floatingButton = 'relative grid h-12 w-12 shrink-0 place-items-center rounded-full border border-line bg-card text-ink shadow-[0_1px_4px_-1px_rgb(var(--ink)/0.04)] transition-colors duration-150 ease-calm hover:bg-raised short:h-10 short:w-10 dark:bg-transparent dark:hover:bg-raised'

/**
 * Where the person is, as in "logo / Dashboard". On a list it goes one deeper: "My Tasks / Errands". In ORA's settings it does the same:
 * "Settings / ORA settings". The profile page is just "Settings", not the person's username.
 */
function Crumbs() {
  const { pathname } = useLocation()
  const { lists } = useStore()
  const onList = useMatch('/app/tasks/:listId')
  const page = pathname.startsWith('/app/tasks') ? 'My Tasks'
    : pathname.startsWith('/app/schedule') ? 'My Schedule'
      : pathname.startsWith('/app/productivity') ? 'Productivity'
        : pathname.startsWith('/app/settings') ? 'Settings' : 'Dashboard'
  const list = onList ? lists.find((l) => l.id === onList.params.listId)?.name : null
  const onOra = pathname.startsWith('/app/settings/ora')
  // One level deeper, with the level above as a link back to it.
  const deeper = list ? { up: '/app/tasks', here: list } : onOra ? { up: '/app/settings', here: 'ORA settings' } : null
  return (
    <nav aria-label="You are here" className="flex min-w-0 items-center gap-2.5 text-[14px]">
      <span aria-hidden="true" className="text-ink3">/</span>
      {deeper ? (
        <>
          <Link to={deeper.up} className="shrink-0 font-medium text-ink2 hover:text-ink">{page}</Link>
          <span aria-hidden="true" className="text-ink3">/</span>
          <span aria-current="page" className="truncate font-medium">{deeper.here}</span>
        </>
      ) : <span aria-current="page" className="truncate font-medium">{page}</span>}
    </nav>
  )
}

/** Opens the Help & Support panel, and closes it again. */
function HelpButton({ floating }: { floating?: boolean }) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const close = useCallback((restoreFocus: boolean) => { setOpen(false); if (restoreFocus) button.current?.focus() }, [])
  return (
    <>
      <button ref={button} type="button" onClick={() => (open ? close(false) : setOpen(true))} aria-label="Help" aria-haspopup="dialog" aria-expanded={open} title="Help" className={floating ? floatingButton : iconButton}>
        <CircleHelp size={floating ? 18 : 16} strokeWidth={1.5} aria-hidden="true" />
      </button>
      {open && <HelpPanel onClose={close} opener={button} />}
    </>
  )
}

/**
 * Desktop: one slim bar across the top. The logo and where you are on the left; search, help, notifications and your account on the right.
 * It is the same flat liquid glass as the phone's header, so what is behind it (the night picture on the dashboard in the dark theme) shows through.
 */
export function AppHeader() {
  // Only one of the two bars is built at a time: this one on a desktop screen, TopBar below it.
  if (!useMedia(DESKTOP)) return null
  return (
    <header className="relative z-30 shrink-0">
      <LiquidGlass className="glass-flat flex h-14 items-center justify-between gap-4 px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link to="/app" aria-label="Taskflo home" className="shrink-0 rounded-control"><Logo mark size={20} /></Link>
          <Crumbs />
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          <FeedbackButton />
          <SearchBox pill />
          <HelpButton />
          <NotificationsBell noFill />
          <AccountMenu />
        </div>
      </LiquidGlass>
    </header>
  )
}

/**
 * Phones and tablets, on the dashboard only: under the small header, one long search that floats on the page (no bar behind it), with Help
 * beside it. It is part of the page, so it scrolls up with it while the small header stays. The bell is up in the small header, beside the
 * picture (MobileBell).
 */
export function TopBar() {
  if (useMedia(DESKTOP)) return null
  return (
    <div className="flex items-center gap-3 bg-page px-4 py-3.5 short:py-2 sm:gap-4 dark:bg-transparent">
      <HelpButton floating />
      <SearchBox />
    </div>
  )
}

/** The bell in the small header of a phone or tablet. On a desktop it is in the top bar, so this builds nothing there. */
export function MobileBell() {
  if (useMedia(DESKTOP)) return null
  return <NotificationsBell noFill />
}
