import { ChevronDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

/** Where each menu goes: the sections further down this page. Every address here is the id of something on the page. */
export const MENUS: Array<{ id: string; label: string; items: Array<[string, string]> }> = [
  { id: 'product', label: 'Product', items: [['Lists and tasks', '#tasks'], ['Schedule', '#schedule'], ['Reminders', '#reminders'], ['Productivity', '#productivity']] },
  { id: 'assistant', label: 'Assistant', items: [['Ask ORA', '#ask-ora'], ['Say ORA', '#say-ora'], ['Permission levels', '#permissions'], ['Pause and stop', '#pause']] },
  { id: 'data', label: 'Your data', items: [['Sign in', '#sign-in'], ['Your conversations', '#conversations'], ['Download or delete', '#your-data']] },
]

const LINK = 'flex h-8 items-center gap-1 rounded-md px-3 text-[14px] text-ink2 transition-colors hover:text-ink'

/** The menus along the top. A menu opens on a click, and closes on Escape, on a click anywhere else, or when a choice is made. */
export function SiteNav() {
  const [open, setOpen] = useState<string | null>(null)
  const root = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!open) return
    const outside = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(null) }
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      root.current?.querySelector<HTMLButtonElement>(`[aria-controls="menu-${open}"]`)?.focus() // back to where the person was
      setOpen(null)
    }
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', escape) }
  }, [open])

  return (
    <nav ref={root} aria-label="Main" className="ml-6 hidden items-center gap-1 md:flex">
      {MENUS.map((m) => (
        <div key={m.id} className="relative">
          <button type="button" aria-expanded={open === m.id} aria-controls={`menu-${m.id}`} onClick={() => setOpen(open === m.id ? null : m.id)}
            className={`${LINK} ${open === m.id ? 'text-ink' : ''}`}>
            {m.label}<ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" />
          </button>
          {open === m.id && (
            <ul id={`menu-${m.id}`} className="absolute left-0 top-full z-20 mt-1 w-56 rounded-xl border border-ink/[0.12] bg-card p-2 shadow-float">
              {m.items.map(([label, href]) => (
                <li key={href}>
                  <a href={href} onClick={() => setOpen(null)} className="block rounded-lg px-3 py-2 text-[14px] text-ink2 transition-colors hover:bg-raised hover:text-ink">{label}</a>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
      <Link to="/terms" className={LINK}>Terms</Link>
    </nav>
  )
}
