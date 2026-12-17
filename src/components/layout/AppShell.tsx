import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useMatch, useNavigate } from 'react-router-dom'
import { CalendarDays, ChartNoAxesColumn, ChevronDown, LayoutGrid, ListChecks, LogOut, Settings, UserRound } from 'lucide-react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { Logo } from '../ui/Logo'
import { Avatar } from '../ui/Avatar'
import { Notice } from '../ui/Notice'
import { Button } from '../ui/Button'
import { Spinner } from '../ui/Spinner'
import { TopBar } from './TopBar'
import { cn } from '../../lib/cn'
import { ThemeToggle } from '../ui/ThemeToggle'
import { useReminderNotifier } from '../../features/reminders/useReminderNotifier'

const NAV = [
  { to: '/app', label: 'Dashboard', short: 'Home', icon: LayoutGrid, end: true },
  { to: '/app/tasks', label: 'My Tasks', short: 'Tasks', icon: ListChecks },
  { to: '/app/schedule', label: 'My Schedule', short: 'Schedule', icon: CalendarDays },
  { to: '/app/productivity', label: 'Productivity', short: 'Progress', icon: ChartNoAxesColumn },
]

const row = (active: boolean) => cn(
  'flex h-11 items-center gap-3 rounded-control px-[13px] text-[14px] transition-colors duration-150 ease-calm',
  active ? 'bg-accent/12 font-semibold text-accent' : 'text-ink2 hover:bg-raised hover:text-ink',
)

function Profile({ onSignOut, expanded, open, setOpen }: { onSignOut: () => void; expanded: boolean; open: boolean; setOpen: (v: boolean | ((o: boolean) => boolean)) => void }) {
  const { user } = useAuth()
  const { settings } = useStore()
  const name = settings.display_name || user?.email.split('@')[0] || 'You'
  const h = new Date().getHours()
  return (
    <div className="relative flex h-[84px] items-center px-5">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu"
        className="flex w-full items-center gap-3 rounded-control text-left">
        <Avatar name={name} size={44} src={settings.avatar_url} />
        <span className={cn('min-w-0 flex-1 transition-opacity duration-150', !expanded && 'opacity-0')}>
          <span className="block truncate text-[14px] font-semibold leading-5">{name}</span>
          <span className="meta block truncate">{h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening'}, {name.split(' ')[0]}</span>
        </span>
        <ChevronDown size={16} strokeWidth={1.5} className={cn('shrink-0 text-ink3 transition-opacity duration-150', !expanded && 'opacity-0')} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="absolute inset-x-5 top-[68px] z-40 rounded-card border border-line bg-card p-1.5 shadow-float">
          <Link role="menuitem" to="/app/settings" onClick={() => setOpen(false)} className="flex h-10 w-full items-center gap-3 rounded-control px-3 text-[14px] text-ink2 hover:bg-raised hover:text-ink">
            <UserRound size={16} strokeWidth={1.5} aria-hidden="true" />My profile
          </Link>
          <button role="menuitem" onClick={onSignOut} className="flex h-10 w-full items-center gap-3 rounded-control px-3 text-[14px] text-ink2 hover:bg-raised hover:text-ink">
            <LogOut size={16} strokeWidth={1.5} aria-hidden="true" />Log out
          </button>
        </div>
      )}
    </div>
  )
}

function Body() {
  const { logout, user } = useAuth()
  const { loading, loadError, reload, settings } = useStore()
  const myName = settings.display_name || user?.email.split('@')[0] || 'You'
  const nav = useNavigate()
  const isDashboard = !!useMatch({ path: '/app', end: true })
  useReminderNotifier()

  // The sidebar is a slim icon rail that opens while the pointer is over it (or while the keyboard is inside it)
  // and closes the moment the pointer leaves. A click leaves focus behind, which is why only keyboard focus counts.
  const [hover, setHover] = useState(false)
  const [keys, setKeys] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const expanded = hover || keys
  useEffect(() => { if (!expanded) setMenuOpen(false) }, [expanded])

  const signOut = async () => {
    await logout()
    nav('/login', { replace: true })
  }

  const content = loadError ? (
    <Notice tone="error" action={<Button size="sm" variant="secondary" onClick={() => void reload()}>Try again</Button>}>{loadError}</Notice>
  ) : loading ? (
    <div className="grid place-items-center py-24"><Spinner /></div>
  ) : (
    <Outlet />
  )

  return (
    <div className="min-h-screen">
      <div className="flex min-h-screen overflow-hidden bg-card lg:h-screen">
        {/* Sidebar: the placeholder keeps the page beside the rail, the panel itself opens over the page. */}
        <div className="relative hidden w-[84px] shrink-0 lg:block">
          <aside
            onPointerEnter={(e) => { if (e.pointerType !== 'touch') setHover(true) }}
            onPointerLeave={() => setHover(false)}
            onFocus={(e) => { if (e.target.matches(':focus-visible')) setKeys(true) }}
            onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setKeys(false) }}
            className={cn(
              'absolute inset-y-0 left-0 z-30 flex flex-col overflow-hidden border-r border-line bg-card transition-[width,box-shadow] duration-200 ease-calm motion-reduce:transition-none',
              expanded ? 'w-[268px] shadow-float' : 'w-[84px]',
            )}>
            <Profile onSignOut={() => void signOut()} expanded={expanded} open={menuOpen} setOpen={setMenuOpen} />
            <div className="border-t border-line px-5 pb-4 pt-6">
              <p className={cn('meta mb-3 px-3 tracking-[0.04em] transition-opacity duration-150', !expanded && 'opacity-0')}>Menu</p>
              <nav aria-label="Main" className="space-y-1">
                {NAV.map((n) => (
                  <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => row(isActive)}>
                    <n.icon size={18} strokeWidth={1.5} className="shrink-0" aria-hidden="true" /><span className={cn('whitespace-nowrap transition-opacity duration-150', !expanded && 'opacity-0')}>{n.label}</span>
                  </NavLink>
                ))}
              </nav>
              <div className="my-5 border-t border-line" />
              <p className={cn('meta mb-3 px-3 tracking-[0.04em] transition-opacity duration-150', !expanded && 'opacity-0')}>General</p>
              <NavLink to="/app/settings" className={({ isActive }) => row(isActive)}>
                <Settings size={18} strokeWidth={1.5} className="shrink-0" aria-hidden="true" /><span className={cn('whitespace-nowrap transition-opacity duration-150', !expanded && 'opacity-0')}>Settings</span>
              </NavLink>
            </div>
            <div className={cn('mt-auto p-5 transition-opacity duration-150', !expanded && 'invisible opacity-0')}><ThemeToggle /></div>
          </aside>
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Mobile header */}
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-card/95 px-4 backdrop-blur lg:hidden">
            <Logo size={16} />
            <div className="flex items-center gap-1">
              <NavLink to="/app/settings" aria-label="My profile" className="grid h-10 w-10 place-items-center rounded-full"><Avatar name={myName} size={32} src={settings.avatar_url} /></NavLink>
              <button onClick={() => void signOut()} aria-label="Log out" className="grid h-10 w-10 place-items-center rounded-control text-ink2 hover:bg-raised"><LogOut size={18} strokeWidth={1.5} /></button>
            </div>
          </header>

          <TopBar />

          <main className={cn('slim-scroll min-h-0 flex-1 bg-page', isDashboard ? 'lg:flex lg:flex-col lg:overflow-hidden' : 'overflow-y-auto px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-10 lg:pt-8')}>
            {content}
          </main>
        </div>
      </div>

      {/* Mobile tab bar */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end}
            className={({ isActive }) => cn('flex h-14 flex-col items-center justify-center gap-1 text-[11px] leading-none transition-colors duration-150 ease-calm', isActive ? 'text-accent' : 'text-ink3')}>
            <n.icon size={18} strokeWidth={1.5} aria-hidden="true" />{n.short}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}

export function AppShell() {
  return <Body />
}
