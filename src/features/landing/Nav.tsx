import { Menu, X } from '../../components/ui/PixelIcons'
import { ChevronDown } from '../../components/ui/DotArrows'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../app/AuthProvider'

/** Where each menu goes: the sections further down this page. Every address here is the id of something on the page. */
export const MENUS: Array<{ id: string; label: string; items: Array<[string, string]> }> = [
  { id: 'product', label: 'Product', items: [['Lists and tasks', '#tasks'], ['Schedule', '#schedule'], ['Reminders', '#reminders'], ['Productivity', '#productivity']] },
]

const LINK = 'flex h-8 items-center gap-1 rounded-md px-3 text-[14px] text-ink2 transition-colors hover:text-ink'

/** A link along the top that goes to a page of its own (Blog, About us, Our team), not to a menu. */
const TOP = (here: boolean) => `flex h-8 items-center rounded-md px-3 text-[14px] transition-colors ${here ? 'text-ink' : 'text-ink2 hover:text-ink'}`

const ITEM = 'block rounded-lg px-3 py-2 text-[14px] text-ink2 transition-colors hover:bg-raised hover:text-ink'

const LEAVE_MS = 150 // how long the pointer may be off the menus before they close, so crossing the small gap to a list does not shut it

/**
 * The menus along the top. A menu opens as soon as the pointer is over its name, and moving to another name opens that one instead.
 * They close when the pointer leaves, on Escape, on a click anywhere else, or when a choice is made. A click on a name keeps its menu
 * open (so it stays while the pointer is elsewhere) until the next click on it. A keyboard or a touch screen has the click only.
 */
export function SiteNav() {
  const [open, setOpen] = useState<string | null>(null)
  const [pinned, setPinned] = useState(false)
  const { pathname } = useLocation()
  const onHome = pathname === '/' // the menu goes to places on this page; from any other page it goes to them on the home page
  const onBlog = pathname === '/blog' || pathname.startsWith('/blog/')
  const onAbout = pathname === '/about'
  const onTeam = pathname === '/team'
  const root = useRef<HTMLElement>(null)
  const leaving = useRef<number>()
  const close = () => { setOpen(null); setPinned(false) }
  const hovering = (e: PointerEvent) => e.pointerType !== 'touch' && e.pointerType !== 'pen'
  const stayOpen = () => window.clearTimeout(leaving.current)
  useEffect(() => () => window.clearTimeout(leaving.current), [])

  useEffect(() => {
    if (!open) return
    const outside = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) close() }
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      root.current?.querySelector<HTMLButtonElement>(`[aria-controls="menu-${open}"]`)?.focus() // back to where the person was
      close()
    }
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', escape) }
  }, [open])

  return (
    <nav ref={root} aria-label="Main" className="ml-6 hidden items-center gap-1 md:flex lg:absolute lg:left-1/2 lg:ml-0 lg:-translate-x-1/2"
      onPointerEnter={stayOpen}
      onPointerLeave={(e) => { if (hovering(e) && !pinned) leaving.current = window.setTimeout(close, LEAVE_MS) }}>
      {MENUS.map((m) => (
        <div key={m.id} className="relative" onPointerEnter={(e) => { if (hovering(e)) { stayOpen(); if (open !== m.id) { setOpen(m.id); setPinned(false) } } }}>
          <button type="button" aria-expanded={open === m.id} aria-controls={`menu-${m.id}`}
            onClick={() => {
              if (open === m.id && !pinned) setPinned(true) // it opened under the pointer, and the click keeps it open
              else if (open === m.id) close()
              else { setOpen(m.id); setPinned(true) }
            }}
            className={`${LINK} ${open === m.id ? 'text-ink' : ''}`}>
            {m.label}<ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" />
          </button>
          {open === m.id && (
            <ul id={`menu-${m.id}`} className="absolute left-0 top-full z-20 mt-1 w-56 rounded-xl border border-ink/[0.12] bg-card p-2 shadow-float">
              {m.items.map(([label, href]) => (
                <li key={href}>
                  {onHome
                    ? <a href={href} onClick={close} className={ITEM}>{label}</a>
                    : <Link to={`/${href}`} onClick={close} className={ITEM}>{label}</Link>}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
      <Link to="/blog" aria-current={onBlog ? 'page' : undefined} className={TOP(onBlog)}>Blog</Link>
      <Link to="/about" aria-current={onAbout ? 'page' : undefined} className={TOP(onAbout)}>About us</Link>
      <Link to="/team" aria-current={onTeam ? 'page' : undefined} className={TOP(onTeam)}>Our team</Link>
    </nav>
  )
}

const ROW = (here: boolean) => `flex h-11 items-center rounded-lg px-3 text-[15px] transition-colors ${here ? 'text-ink' : 'text-ink2 hover:bg-raised hover:text-ink'}`

/**
 * The same links as the bar above, for a screen too narrow to lay them out in a row: a button at the right end of the bar that opens
 * them as a list under it, with the dashboard first for someone who is signed in (its button leaves the bar on a narrow screen). It closes when a choice is made, on Escape, on a press anywhere else, and when the page changes.
 */
export function MobileMenu() {
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null) // which group of the list is opened (none to start with)
  const { pathname } = useLocation()
  const { user } = useAuth()
  const onHome = pathname === '/'
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const close = () => setOpen(false)

  useEffect(() => { setOpen(false) }, [pathname])
  useEffect(() => { if (!open) setExpanded(null) }, [open]) // each time the menu opens, the groups are closed

  useEffect(() => {
    if (!open) return
    const outside = (e: Event) => {
      const t = e.target as Node
      if (!panel.current?.contains(t) && !button.current?.contains(t)) setOpen(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      button.current?.focus() // back to where the person was
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [open])

  const pages: Array<[string, string, boolean]> = [
    ['Blog', '/blog', pathname === '/blog' || pathname.startsWith('/blog/')],
    ['About us', '/about', pathname === '/about'],
    ['Our team', '/team', pathname === '/team'],
  ]
  return (
    <>
      <button ref={button} type="button" aria-expanded={open} aria-controls="mobile-menu" aria-label={open ? 'Close menu' : 'Open menu'}
        onClick={() => setOpen((v) => !v)}
        className="ml-2 grid h-8 w-8 shrink-0 place-items-center rounded-md text-ink2 transition-colors hover:text-ink min-[360px]:ml-3 md:hidden">
        {open ? <X className="x-turn" size={18} strokeWidth={1.5} aria-hidden="true" /> : <Menu size={18} strokeWidth={1.5} aria-hidden="true" />}
      </button>
      {open && (
        <div ref={panel} id="mobile-menu" className="absolute inset-x-0 top-full max-h-[calc(100dvh-3rem)] overflow-y-auto border-b border-ink/[0.09] bg-page shadow-float md:hidden">
          <nav aria-label="Menu" className="mx-auto max-w-[1200px] px-3 py-2 min-[380px]:px-4 sm:px-7">
            {user && (
              <ul className="mb-1 border-b border-ink/[0.09] pb-1">
                <li><Link to="/app" onClick={close} className={ROW(false)}>Dashboard</Link></li>
              </ul>
            )}
            {MENUS.map((m) => (
              <div key={m.id}>
                <button type="button" aria-expanded={expanded === m.id} aria-controls={`mobile-menu-${m.id}`}
                  onClick={() => setExpanded(expanded === m.id ? null : m.id)}
                  className={`${ROW(false)} w-full justify-between ${expanded === m.id ? 'text-ink' : ''}`}>
                  {m.label}
                  <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" className={`transition-transform duration-200 ease-calm motion-reduce:transition-none ${expanded === m.id ? 'rotate-180' : ''}`} />
                </button>
                {expanded === m.id && (
                  <ul id={`mobile-menu-${m.id}`}>
                    {m.items.map(([label, href]) => (
                      <li key={href}>
                        {onHome
                          ? <a href={href} onClick={close} className={`${ROW(false)} pl-6`}>{label}</a>
                          : <Link to={`/${href}`} onClick={close} className={`${ROW(false)} pl-6`}>{label}</Link>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
            <ul className="mt-1 border-t border-ink/[0.09] pt-1">
              {pages.map(([label, to, here]) => (
                <li key={to}><Link to={to} onClick={close} aria-current={here ? 'page' : undefined} className={ROW(here)}>{label}</Link></li>
              ))}
            </ul>
          </nav>
        </div>
      )}
    </>
  )
}
