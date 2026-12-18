import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { CircleHelp, LogOut, Search, UserRound } from 'lucide-react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { useMedia } from '../../hooks/useMedia'
import { cn } from '../../lib/cn'
import { Avatar } from '../ui/Avatar'
import { Logo } from '../ui/Logo'
import { HelpPanel } from '../../features/help/HelpPanel'
import { NotificationsBell } from './NotificationsBell'

/** From here the sidebar rail and the slim top bar are used; below it the tab bar and the small header. Matches Tailwind's lg. */
const DESKTOP = '(min-width: 1024px)'

const isMac = () => typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent)

/**
 * Finds tasks and lists. Two shapes of the same search: a wide box on phones and tablets, and on desktop a compact pill
 * in the top bar that opens out while it is used, and that Ctrl+K (⌘K on a Mac) jumps to from anywhere.
 */
function SearchBox({ pill }: { pill?: boolean }) {
  const { tasks, lists } = useStore()
  const nav = useNavigate()
  const field = useRef<HTMLInputElement>(null)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [focused, setFocused] = useState(false)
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
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        field.current?.focus()
        field.current?.select()
      }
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
        aria-keyshortcuts={pill ? (isMac() ? 'Meta+K' : 'Control+K') : undefined}
        onChange={(e) => { setQ(e.target.value); setOpen(true) }}
        onFocus={() => { setOpen(true); setFocused(true) }}
        onBlur={() => { setFocused(false); window.setTimeout(() => setOpen(false), 120) }}
        onKeyDown={(e) => { if (e.key === 'Escape') { setOpen(false); field.current?.blur() } if (e.key === 'Enter' && hits[0]) go(hits[0].to) }}
        className={cn(
          'rounded-full border border-line bg-card placeholder:text-ink3 outline-none focus:outline-none focus-visible:outline-none',
          pill
            ? 'h-9 w-[176px] pl-9 pr-16 text-[13px] transition-[width,border-color] duration-200 ease-calm focus:w-[320px] focus:border-ink/25 max-xl:focus:w-[260px]'
            : 'h-12 w-full pl-12 pr-4 text-[14px]',
        )} />
      {pill && !focused && !q && (
        <kbd aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md border border-line px-1.5 py-0.5 font-sans text-[11px] leading-none text-ink3">{isMac() ? '⌘ K' : 'Ctrl K'}</kbd>
      )}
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

const iconButton = 'relative grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-card text-ink transition-colors duration-150 ease-calm hover:bg-raised'

/** Where the person is, as in "logo / Dashboard". On a list it goes one deeper: "My Tasks / Errands". */
function Crumbs() {
  const { pathname } = useLocation()
  const { lists } = useStore()
  const onList = useMatch('/app/tasks/:listId')
  const page = pathname.startsWith('/app/tasks') ? 'My Tasks'
    : pathname.startsWith('/app/schedule') ? 'My Schedule'
      : pathname.startsWith('/app/productivity') ? 'Productivity'
        : pathname.startsWith('/app/settings') ? 'Settings' : 'Dashboard'
  const list = onList ? lists.find((l) => l.id === onList.params.listId)?.name : null
  return (
    <nav aria-label="You are here" className="flex min-w-0 items-center gap-2.5 text-[14px]">
      <span aria-hidden="true" className="text-ink3">/</span>
      {list ? (
        <>
          <Link to="/app/tasks" className="shrink-0 font-medium text-ink2 hover:text-ink">{page}</Link>
          <span aria-hidden="true" className="text-ink3">/</span>
          <span aria-current="page" className="truncate font-medium">{list}</span>
        </>
      ) : <span aria-current="page" className="truncate font-medium">{page}</span>}
    </nav>
  )
}

/** Opens the Help & Support panel, and closes it again. */
function HelpButton() {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const close = useCallback((restoreFocus: boolean) => { setOpen(false); if (restoreFocus) button.current?.focus() }, [])
  return (
    <>
      <button ref={button} type="button" onClick={() => (open ? close(false) : setOpen(true))} aria-label="Help" aria-haspopup="dialog" aria-expanded={open} title="Help" className={iconButton}>
        <CircleHelp size={16} strokeWidth={1.5} aria-hidden="true" />
      </button>
      {open && <HelpPanel onClose={close} opener={button} />}
    </>
  )
}

/** The person's picture in the corner. It opens their profile and Log out. */
function AccountMenu() {
  const { user, logout } = useAuth()
  const { settings } = useStore()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const name = settings.display_name || user?.email.split('@')[0] || 'You'

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  const signOut = async () => {
    setOpen(false)
    await logout()
    nav('/login', { replace: true })
  }

  return (
    <div ref={box} className="relative shrink-0">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label="Your account"
        className="grid h-9 w-9 place-items-center rounded-full ring-1 ring-line transition-shadow duration-150 ease-calm hover:ring-ink/25">
        <Avatar name={name} size={36} src={settings.avatar_url} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-12 z-40 w-48 animate-rise rounded-card border border-line bg-card p-1.5 shadow-float">
          <Link role="menuitem" to="/app/settings" onClick={() => setOpen(false)} className="flex h-10 w-full items-center gap-3 rounded-control px-3 text-[14px] text-ink2 hover:bg-raised hover:text-ink">
            <UserRound size={16} strokeWidth={1.5} aria-hidden="true" />My profile
          </Link>
          <button role="menuitem" onClick={() => void signOut()} className="flex h-10 w-full items-center gap-3 rounded-control px-3 text-[14px] text-ink2 hover:bg-raised hover:text-ink">
            <LogOut size={16} strokeWidth={1.5} aria-hidden="true" />Log out
          </button>
        </div>
      )}
    </div>
  )
}

/** Desktop: one slim bar across the top. The logo and where you are on the left; search, help, notifications and your account on the right. */
export function AppHeader() {
  // Only one of the two bars is built at a time: this one on a desktop screen, TopBar below it.
  if (!useMedia(DESKTOP)) return null
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-line bg-card px-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <Link to="/app" aria-label="TaskFlow AI home" className="shrink-0 rounded-control"><Logo mark size={20} /></Link>
        <Crumbs />
      </div>
      <div className="flex shrink-0 items-center gap-2.5">
        <SearchBox pill />
        <HelpButton />
        <NotificationsBell />
        <AccountMenu />
      </div>
    </header>
  )
}

/** Phones and tablets keep the wide search and the bell in a row under the small header. */
export function TopBar() {
  if (useMedia(DESKTOP)) return null
  return (
    <div className="flex h-[85px] items-center gap-3 border-b border-line px-4 sm:gap-5">
      <SearchBox />
      <NotificationsBell />
    </div>
  )
}
