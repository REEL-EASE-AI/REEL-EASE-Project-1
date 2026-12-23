import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell } from 'lucide-react'
import { useStore } from '../../app/DataProvider'
import { useNow } from '../../hooks/useNow'
import { listNameOf } from '../../lib/briefing'
import { cn } from '../../lib/cn'
import { formatDue, lateLabel } from '../../lib/dates'

const DAY = 86_400_000
const SHOWN = 6

interface Item {
  key: string
  tone: 'accent' | 'danger'
  title: string
  sub: string
  /** Where clicking it goes. */
  to: string
}

const circle = 'relative grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-card text-ink transition-colors duration-150 ease-calm hover:bg-raised'

/**
 * The bell in the top bar. Opens a card listing what needs the user's attention, built only from their own data:
 * reminders that are due, overdue or soon-due tasks and events coming up.
 */
export function NotificationsBell() {
  const { tasks, lists, reminders, schedule } = useStore()
  const nav = useNavigate()
  const now = useNow(30_000)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  const items = useMemo(() => {
    const out: Item[] = []
    const dueReminders = reminders.filter((x) => x.status === 'pending' && new Date(x.remind_at).getTime() <= now + DAY)
    // A task that already has a reminder card in the list is not listed a second time.
    const reminded = new Set(dueReminders.map((r) => r.task_id).filter(Boolean))
    for (const r of [...dueReminders].sort((x, y) => x.remind_at.localeCompare(y.remind_at))) {
      const late = new Date(r.remind_at).getTime() <= now
      out.push({ key: `r-${r.id}`, tone: late ? 'danger' : 'accent', title: r.title, sub: late ? `Reminder · ${formatDue(r.remind_at)} · due now` : `Reminder · ${formatDue(r.remind_at)}`, to: '/app/schedule' })
    }
    const open_ = tasks.filter((t) => !t.is_completed && t.due_at && !reminded.has(t.id))
    for (const t of open_.filter((x) => new Date(x.due_at!).getTime() < now).sort((x, y) => x.due_at!.localeCompare(y.due_at!))) {
      out.push({ key: `o-${t.id}`, tone: 'danger', title: t.text, sub: `${listNameOf(lists, t.list_id)} · ${lateLabel(t.due_at!, now)}`, to: `/app/tasks/${t.list_id}` })
    }
    for (const t of open_.filter((x) => { const d = new Date(x.due_at!).getTime(); return d >= now && d <= now + DAY }).sort((x, y) => x.due_at!.localeCompare(y.due_at!))) {
      out.push({ key: `d-${t.id}`, tone: 'accent', title: t.text, sub: `${listNameOf(lists, t.list_id)} · due ${formatDue(t.due_at!)}`, to: `/app/tasks/${t.list_id}` })
    }
    for (const e of schedule.filter((x) => new Date(x.ends_at).getTime() >= now && new Date(x.starts_at).getTime() <= now + DAY).sort((x, y) => x.starts_at.localeCompare(y.starts_at))) {
      out.push({ key: `e-${e.id}`, tone: 'accent', title: e.title, sub: `${e.kind === 'block' ? 'Time block' : 'Appointment'} · ${formatDue(e.starts_at)}`, to: '/app/schedule' })
    }
    return out
  }, [reminders, tasks, schedule, lists, now])

  // The badge is simply how many things need attention right now, so it only goes away when they are dealt with.
  const count = items.length

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  const go = (to: string) => {
    setOpen(false)
    nav(to)
  }

  const shown = items.slice(0, SHOWN)

  // Below sm the card is placed against the header the bell is in (a sticky header holds it), across the screen, since the bell is beside the picture
  // and not at the screen's edge.
  return (
    <div ref={box} className="shrink-0 sm:relative">
      <button onClick={() => setOpen((o) => !o)} aria-haspopup="dialog" aria-expanded={open}
        aria-label={count > 0 ? `Notifications, ${count} to look at` : 'Notifications'} className={circle}>
        <Bell size={16} strokeWidth={1.5} />
        {count > 0 && (
          <span aria-hidden="true" className="tnum absolute -right-1.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-danger px-1 text-[10px] font-semibold leading-none text-white">
            {count > 9 ? '9+' : count}
          </span>
        )}
      </button>

      {open && (
        <div role="dialog" aria-label="Notifications"
          className="absolute inset-x-4 top-full z-40 mt-2 animate-rise overflow-hidden rounded-card border border-line bg-card shadow-float sm:inset-x-auto sm:right-0 sm:top-12 sm:mt-0 sm:w-[min(380px,calc(100vw-2rem))]">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5">
            <h2 className="text-[15px] font-semibold leading-5">Notifications</h2>
            {items.length > 0 && <span className="tnum rounded-full bg-accent px-2 text-[11px] font-semibold leading-5 text-white">{items.length}</span>}
          </div>

          {items.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-[14px] font-medium">You are all caught up</p>
              <p className="meta mt-1">Reminders, overdue tasks and upcoming events will show here.</p>
            </div>
          ) : (
            <ul className="rail-scroll max-h-[min(400px,60vh)] overflow-y-auto p-1.5">
              {shown.map((n) => (
                <li key={n.key}>
                  <button onClick={() => go(n.to)} className="flex w-full items-start gap-3 rounded-control px-3 py-2.5 text-left transition-colors duration-150 ease-calm hover:bg-raised">
                    {/* A plain dot, blue (red for what is overdue), instead of a round badge with a picture in it. */}
                    <span aria-hidden="true" data-dot={n.tone} className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.tone === 'danger' ? 'bg-danger' : 'bg-accent')} />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-[14px] font-medium leading-5">{n.title}</span>
                      <span className={cn('mt-0.5 block text-[12px] leading-4', n.tone === 'danger' ? 'text-danger' : 'text-ink3')}>{n.sub}</span>
                    </span>
                  </button>
                </li>
              ))}
              {items.length > SHOWN && <li className="meta px-3 py-2">and {items.length - SHOWN} more</li>}
            </ul>
          )}

        </div>
      )}
    </div>
  )
}
