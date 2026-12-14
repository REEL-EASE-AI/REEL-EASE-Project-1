import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { useStore } from '../../app/DataProvider'
import { NotificationsBell } from './NotificationsBell'

function SearchBox() {
  const { tasks, lists } = useStore()
  const nav = useNavigate()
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

  const go = (to: string) => { setQ(''); setOpen(false); nav(to) }

  return (
    <div className="relative min-w-0 flex-1">
      <label htmlFor="global-search" className="sr-only">Search tasks and lists</label>
      <Search size={18} strokeWidth={1.5} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink3" aria-hidden="true" />
      <input id="global-search" value={q} autoComplete="off" placeholder="Find your task or list"
        onChange={(e) => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)} onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); if (e.key === 'Enter' && hits[0]) go(hits[0].to) }}
        className="h-12 w-full rounded-full border border-line bg-card pl-12 pr-4 text-[14px] placeholder:text-ink3 transition-colors duration-150 ease-calm hover:border-ink/25" />
      {open && needle && (
        <ul role="listbox" className="absolute inset-x-0 top-14 z-40 overflow-hidden rounded-card border border-line bg-card p-1.5 shadow-float">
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

export function TopBar() {
  return (
    <div className="flex h-[85px] items-center gap-3 border-b border-line px-4 sm:gap-5 lg:px-8">
      <SearchBox />
      <NotificationsBell />
    </div>
  )
}
