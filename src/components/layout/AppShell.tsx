import { useLayoutEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useMatch } from 'react-router-dom'
import { useStore } from '../../app/DataProvider'
import { normalisePreferences } from '../../lib/preferences'
import night from '../../assets/night.jpg'
import { Logo } from '../ui/Logo'
import { DashboardIcon, ProgressIcon, ScheduleIcon, SettingsIcon, TasksIcon } from '../ui/NavIcons'
import { LiquidGlass } from '../ui/LiquidGlass'
import { AccountMenu } from './AccountMenu'
import { PageUnavailable } from '../../features/notfound/NotFoundPage'
import { AppHeader, MobileBell, TopBar } from './TopBar'
import { cn } from '../../lib/cn'
import { useLoadingHold } from '../../lib/loading'
import { ThemeToggle } from '../ui/ThemeToggle'
import { usePushSync } from '../../features/reminders/usePushSync'
import { useReminderNotifier } from '../../features/reminders/useReminderNotifier'
import { useScrolling } from '../../hooks/useScrolling'
import { useTheme } from '../../hooks/useTheme'

const NAV = [
  { to: '/app', label: 'Dashboard', short: 'Home', icon: DashboardIcon, end: true },
  { to: '/app/tasks', label: 'My Tasks', short: 'Tasks', icon: TasksIcon },
  { to: '/app/schedule', label: 'My Schedule', short: 'Schedule', icon: ScheduleIcon },
  { to: '/app/productivity', label: 'Productivity', short: 'Progress', icon: ProgressIcon },
]

const row = (active: boolean) => cn(
  'flex h-10 items-center gap-3 rounded-control px-[11px] text-[14px] transition-colors duration-150 ease-calm',
  active ? 'bg-accent/12 font-semibold text-accent' : 'text-ink2 hover:bg-raised hover:text-ink',
)

function Body() {
  const { loading, loadError, reload, settings } = useStore()
  const { resolved } = useTheme()
  const zone = normalisePreferences(settings.preferences).timeZone // pages start afresh when the time zone changes, so none is left on the old one
  const isDashboard = !!useMatch({ path: '/app', end: true })
  useLoadingHold(loading && !loadError) // the one loading screen stays up while the data comes in
  // On every page of a phone the tab bar slides down out of the way while the page is being scrolled, and comes back when it has stopped.
  const scrolling = useScrolling(true)
  useReminderNotifier()
  usePushSync()

  // Every page opens at its top. The area that scrolls is the same element from one page to the next, so without this a page
  // would open at wherever the last one was scrolled to (ORA settings, opened from the bottom of Settings, started halfway down).
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (main.current) main.current.scrollTop = 0
    if (window.scrollY > 0) window.scrollTo(0, 0) // on a phone the window itself scrolls
  }, [pathname])

  // The sidebar is a slim icon rail that opens while the pointer is over it (or while the keyboard is inside it)
  // and closes the moment the pointer leaves. A click leaves focus behind, which is why only keyboard focus counts.
  const [hover, setHover] = useState(false)
  const [keys, setKeys] = useState(false)
  const expanded = hover || keys

  const content = loadError ? (
    <PageUnavailable reason={loadError} onRetry={() => void reload()} />
  ) : loading ? null : ( // while the data loads, the one loading screen is over the page (see lib/loading.ts)

    <Outlet key={zone} />
  )

  return (
    <div className="min-h-app">
      {/* On a phone or a tablet in the dark theme the pages are on a night picture (a blue light on black, 70% see-through so it only tints the page) that stays put while the page scrolls under the glass bars. On a desktop the dashboard has the same picture. */}
      <div aria-hidden="true" data-testid="wallpaper" className={cn('pointer-events-none fixed inset-0 -z-10 hidden bg-cover bg-top bg-no-repeat opacity-30 dark:block', !isDashboard && 'dark:lg:hidden')} style={{ backgroundImage: `url(${night})` }} />
      {/* On a phone the page itself scrolls, so this must not be a scroll box (overflow-hidden would be one): the small header can only stay put at the top if it is not. */}
      <div className={cn('flex min-h-app flex-col overflow-x-clip bg-card dark:bg-transparent lg:h-screen lg:overflow-hidden', !isDashboard && 'dark:lg:bg-card')}>
        <AppHeader />
        <div className="flex min-h-0 flex-1">
        {/* Sidebar: the placeholder keeps the page beside the rail, the panel itself opens over the page. */}
        <div className="relative hidden w-14 shrink-0 lg:block">
          <aside
            onPointerEnter={(e) => { if (e.pointerType !== 'touch') setHover(true) }}
            onPointerLeave={() => setHover(false)}
            onFocus={(e) => { if (e.target.matches(':focus-visible')) setKeys(true) }}
            onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setKeys(false) }}
            className={cn(
              'absolute inset-y-0 left-0 z-30 transition-[width,box-shadow] duration-200 ease-calm motion-reduce:transition-none',
              expanded ? 'w-[268px] shadow-float' : 'w-14',
            )}>
            {/* Glass, like the top bar, held to the left edge. Open over the page it is firmer, so the words on it can be read over whatever is under it. */}
            <LiquidGlass bend={false} className={cn('glass-side flex h-full flex-col overflow-hidden transition-colors duration-200 ease-calm motion-reduce:transition-none', expanded && 'bg-card/70 dark:bg-card/70')}>
              <div className="px-2 pb-4 pt-4">
                <nav aria-label="Main" className="space-y-1">
                  {NAV.map((n) => (
                    <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => row(isActive)}>
                      <n.icon size={18} strokeWidth={1.75} className="shrink-0" aria-hidden="true" /><span className={cn('whitespace-nowrap transition-opacity duration-150', !expanded && 'opacity-0')}>{n.label}</span>
                    </NavLink>
                  ))}
                </nav>
                <div className="my-4 border-t border-line" />
                <NavLink to="/app/settings" className={({ isActive }) => row(isActive)}>
                  <SettingsIcon size={18} strokeWidth={1.75} className="shrink-0" aria-hidden="true" /><span className={cn('whitespace-nowrap transition-opacity duration-150', !expanded && 'opacity-0')}>Settings</span>
                </NavLink>
              </div>
              <div className={cn('mt-auto p-4 transition-opacity duration-150', !expanded && 'invisible opacity-0')}><ThemeToggle /></div>
            </LiquidGlass>
          </aside>
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Mobile header: the same glass as the tab bar, but fixed to the top of the page and the width of it, not floating. */}
          <header className="sticky top-0 z-30 short:static lg:hidden">
            <LiquidGlass className="glass-flat flex h-14 items-center justify-between px-4 short:h-12">
              <Logo size={16} />
              {/* The bell, then the same card as on a desktop: who you are, your profile, ORA, theme, time zone and log out. */}
              <div className="flex items-center gap-2.5">
                <MobileBell />
                <AccountMenu />
              </div>
            </LiquidGlass>
          </header>

          {isDashboard && <TopBar />}

          <main ref={main} className={cn('rail-scroll relative min-h-0 flex-1 bg-page dark:bg-transparent', !isDashboard && 'dark:lg:bg-page', isDashboard ? 'lg:flex lg:flex-col lg:overflow-hidden' : 'overflow-y-auto px-4 pb-28 pt-6 short:pb-20 short:pt-4 sm:px-6 lg:px-8 lg:pb-10 lg:pt-8')}>
            {content}
          </main>
        </div>
        </div>
      </div>

      {/* Mobile tab bar: a pane of glass floating above the page (the page behind it shows through and bends at its edges). In the dark theme it is the same pill, with a firmer tint and less glass. The space round it takes no touches. */}
      <nav aria-label="Main" data-away={scrolling || undefined} className={cn('pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] transition-transform duration-200 ease-calm motion-reduce:transition-none lg:hidden', scrolling && 'translate-y-full')}>
        <LiquidGlass gentle={resolved === 'dark'} className="glass-panel pointer-events-auto grid grid-cols-4 rounded-full px-1">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}
              className={({ isActive }) => cn('flex h-14 flex-col items-center justify-center gap-1 text-[11px] leading-none transition-colors duration-150 ease-calm short:h-10 short:flex-row short:gap-2', isActive ? 'font-semibold text-accent' : 'text-ink2')}>
              {/* In the dark theme the icons are white (the page you are on keeps the accent colour). */}
              {({ isActive }) => (<><n.icon size={18} strokeWidth={1.75} aria-hidden="true" className={cn(!isActive && 'dark:text-white')} />{n.short}</>)}
            </NavLink>
          ))}
        </LiquidGlass>
      </nav>
    </div>
  )
}

export function AppShell() {
  return <Body />
}
