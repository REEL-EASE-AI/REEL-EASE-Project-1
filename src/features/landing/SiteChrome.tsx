import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../app/AuthProvider'
import { AccountMenu } from '../../components/layout/AccountMenu'
import { LiquidGlass } from '../../components/ui/LiquidGlass'
import { Logo } from '../../components/ui/Logo'
import { ThemeToggle } from '../../components/ui/ThemeToggle'
import { MobileMenu, SiteNav } from './Nav'
import { BackToTop } from './BackToTop'
import { PixelEdge } from './PixelEdge'
import { OUTLINE } from './styles'

/**
 * The bar along the top of the public pages (the home page and the blog): the logo, the menus, and Log in or the account.
 * It is the same flat glass as the phone's top bar in the app (full width, held to the top, not floating), so the page bends and blurs behind it as it scrolls.
 */
export function SiteHeader() {
  const { user } = useAuth()
  return (
    <header className="sticky top-0 z-50">
      <LiquidGlass className="glass-flat">
      <div className="relative mx-auto flex h-12 max-w-[1200px] items-center justify-between px-4 min-[380px]:px-5 sm:px-8">
        <Link to="/" aria-label="Taskflo home"><Logo /></Link>
        <SiteNav />
        <nav aria-label="Account" className="ml-auto flex items-center gap-2 whitespace-nowrap min-[360px]:gap-4">
          {user ? (
            <>
              {/* On a narrow screen the dashboard is in the menu list instead (see MobileMenu). */}
              <Link to="/app" className={`${OUTLINE} hidden h-8 px-3 text-[13px] md:inline-flex`}>Dashboard</Link>
              <AccountMenu withLinks={false} />
            </>
          ) : (
            <>
              {/* The page itself has a Log in button, so on the narrowest screens the bar keeps only Create account. */}
              <Link to="/login" className="hidden text-[14px] text-ink2 hover:text-ink xs:inline">Log in</Link>
              <Link to="/register" className={`${OUTLINE} h-8 px-3 text-[13px]`}>Create account</Link>
            </>
          )}
        </nav>
        <MobileMenu />
      </div>
      </LiquidGlass>
    </header>
  )
}

/** The foot of the public pages: a solid block of the brand blue under a ragged edge of squares that breaks up into the page. Only pages that exist: a signed-out visitor who picks one of the app's pages is asked to log in, and then taken to it. */
export function SiteFooter() {
  // On a phone the two groups sit side by side: Product and Company. From the large width they are in a row beside the logo.
  // There is no Account group (Create account, Log in): the way in is the bar at the top.
  const columns: Array<{ title: string; place: string; links: Array<[string, string]> }> = [
    { title: 'Product', place: 'col-start-1 row-start-2', links: [['Dashboard', '/app'], ['My Tasks', '/app/tasks'], ['My Schedule', '/app/schedule'], ['Productivity', '/app/productivity'], ['User guide', '/guide']] },
    { title: 'Company', place: 'col-start-2 row-start-2', links: [['About us', '/about'], ['Our team', '/team'], ['Blog', '/blog'], ['Terms of Service', '/terms'], ['Privacy Policy', '/privacy'], ['Security Policy', '/security']] },
  ]
  const foot = useRef<HTMLElement>(null)
  return (
    <footer ref={foot}>
      <PixelEdge />
      <div className="relative bg-[#2c64f2] text-white">
      <BackToTop foot={foot} />
      <div className="mx-auto grid max-w-[1200px] grid-cols-2 gap-x-6 gap-y-10 px-5 py-12 sm:px-8 lg:grid-cols-[2fr_1fr_1fr_1fr] lg:gap-10">
        <div className="col-span-2 lg:col-span-1">
          <Logo size={22} white />
          <p className="mt-5 max-w-[17rem] text-[14px] leading-[22px] text-white">A notebook for your lists, tasks and schedule.</p>
          <div className="mt-6 w-[180px]"><ThemeToggle onBlue /></div>
        </div>
        {columns.map((col) => (
          <nav key={col.title} aria-label={col.title} className={`${col.place} lg:col-auto lg:row-auto lg:row-span-1`}>
            <h2 className="text-[14px] font-semibold text-white">{col.title}</h2>
            <ul className="mt-4 grid gap-2.5 text-[14px]">
              {col.links.map(([label, to]) => (
                <li key={label}><Link to={to} className="text-white underline-offset-4 hover:underline focus-visible:outline-white">{label}</Link></li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      </div>
    </footer>
  )
}
