import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { RefreshCw, Search } from 'lucide-react'
import { useStore } from '../../app/DataProvider'
import { useAction } from '../../hooks/useAction'
import { cn } from '../../lib/cn'
import { formatDMY, isOverdue } from '../../lib/dates'

type Status = 'Active' | 'Overdue' | 'Done' | 'Empty'
const BADGE: Record<Status, string> = {
  Active: 'bg-[#2fbf71]/15 text-[#1f9d57] dark:text-[#4ed88d]',
  Overdue: 'bg-danger/10 text-danger',
  Done: 'bg-raised text-ink2',
  Empty: 'bg-raised text-ink3',
}
const SHOWN = 8

/** The user's lists as a table, with how each one stands. */
export function MyLists() {
  const { lists, tasks, refresh } = useStore()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const reload = useAction()

  const rows = useMemo(() => lists.map((l) => {
    const mine = tasks.filter((t) => t.list_id === l.id)
    const open = mine.filter((t) => !t.is_completed)
    const next = open.filter((t) => t.due_at).sort((a, b) => a.due_at!.localeCompare(b.due_at!))[0]
    const status: Status = !mine.length ? 'Empty' : !open.length ? 'Done' : open.some((t) => isOverdue(t.due_at)) ? 'Overdue' : 'Active'
    return { l, open: open.length, next: next?.due_at ?? null, status }
  }), [lists, tasks])

  const needle = q.trim().toLowerCase()
  const found = rows.filter((r) => !needle || r.l.name.toLowerCase().includes(needle))
  const shown = found.slice(0, SHOWN)

  return (
    <section aria-label="My lists" className="card min-w-0 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">My lists</h2>
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Refresh" title="Refresh" disabled={reload.busy} onClick={() => void reload.run(async () => { await refresh(); return true })}
            className="grid h-9 w-9 place-items-center rounded-control border border-line text-ink2 transition-colors duration-150 ease-calm hover:bg-raised disabled:opacity-50">
            <RefreshCw size={15} strokeWidth={1.5} className={cn(reload.busy && 'animate-spin')} />
          </button>
          <div className="relative">
            <label htmlFor="lists-search" className="sr-only">Search your lists</label>
            <Search size={15} strokeWidth={1.5} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink3" />
            <input id="lists-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" autoComplete="off"
              className="h-9 w-36 rounded-control border border-line bg-card pl-9 pr-3 text-[13px] placeholder:text-ink3 sm:w-48" />
          </div>
          <Link to="/app/tasks" className="inline-flex h-9 items-center rounded-control border border-line px-3 text-[13px] font-semibold text-ink transition-colors duration-150 ease-calm hover:bg-raised">View all</Link>
        </div>
      </div>

      {lists.length === 0 ? (
        <p className="mt-5 rounded-card border border-dashed border-line px-4 py-8 text-center text-ink2">No lists yet. Create one on <Link to="/app/tasks" className="font-semibold text-accent hover:underline">My Tasks</Link>.</p>
      ) : found.length === 0 ? (
        <p className="mt-5 px-1 py-6 text-center text-ink2">No list matches “{q.trim()}”.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[420px] text-left text-[13px]">
            <thead className="text-ink3">
              <tr className="border-b border-line">
                <th scope="col" className="w-8 py-2.5 pr-2 font-medium">#</th>
                <th scope="col" className="py-2.5 pr-3 font-medium">List</th>
                <th scope="col" className="hidden py-2.5 pr-3 font-medium sm:table-cell">Created</th>
                <th scope="col" className="hidden py-2.5 pr-3 font-medium sm:table-cell">Next due</th>
                <th scope="col" className="py-2.5 pr-3 text-right font-medium">Open</th>
                <th scope="col" className="py-2.5 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(({ l, open, next, status }, i) => (
                <tr key={l.id} onClick={() => nav(`/app/tasks/${l.id}`)} className="cursor-pointer border-b border-line transition-colors duration-150 ease-calm last:border-0 hover:bg-raised/60">
                  <td className="tnum py-3 pr-2 text-ink3">{i + 1}</td>
                  <td className="max-w-[220px] py-3 pr-3"><Link to={`/app/tasks/${l.id}`} onClick={(e) => e.stopPropagation()} className="block truncate text-[14px] font-medium text-ink hover:underline">{l.name}</Link></td>
                  <td className="tnum hidden py-3 pr-3 text-ink2 sm:table-cell">{formatDMY(l.created_at)}</td>
                  <td className="tnum hidden py-3 pr-3 text-ink2 sm:table-cell">{next ? formatDMY(next) : 'None'}</td>
                  <td className="tnum py-3 pr-3 text-right">{open}</td>
                  <td className="py-3 text-right"><span className={cn('inline-block rounded-md px-2 py-0.5 text-[12px] font-medium', BADGE[status])}>{status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {found.length > SHOWN && <p className="meta mt-3">Showing {SHOWN} of {found.length}. <Link to="/app/tasks" className="font-semibold text-accent hover:underline">View all</Link></p>}
        </div>
      )}
      {reload.error && <p role="alert" className="mt-3 text-[13px] text-danger">{reload.error}</p>}
    </section>
  )
}
