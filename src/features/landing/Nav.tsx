import { ChevronDown } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'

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
    <nav ref={root} aria-label="Main" className="ml-6 hidden items-center gap-1 md:flex"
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
