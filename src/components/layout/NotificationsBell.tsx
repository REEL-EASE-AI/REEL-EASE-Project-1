import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, CheckCheck } from '../ui/PixelIcons'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { useNow } from '../../hooks/useNow'
import { listNameOf } from '../../lib/briefing'
import { cn } from '../../lib/cn'
import { formatDue, lateLabel } from '../../lib/dates'
import { loadRead, readStorageKey, saveRead, stillShown, type ReadMap } from '../../lib/notificationsRead'

const DAY = 86_400_000
const SHOWN = 6

interface Item {
  key: string
  tone: 'accent' | 'danger'
  title: string
  sub: string
  /** Where clicking it goes. Nowhere for a reminder that is not for a task: it is only marked as read. */
  to: string | null
  /** The task to open there, when it is about one. */
  task?: string
}

const circle = 'relative grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-card text-ink transition-colors duration-150 ease-calm hover:bg-raised'
/** On the glass bar at the top (the phone's small header and the desktop's top bar), in the dark theme, the circle has no fill: the outline only (it still answers a finger or the pointer). */
const bare = 'dark:bg-transparent dark:hover:bg-raised'

/**
 * The bell in the top bar. Opens a card listing what needs the user's attention, built only from their own data:
 * reminders that are due, overdue or soon-due tasks and events coming up. The number on the bell is how many of them have not been read yet:
 * pressing one reads it (and goes to it), and "Mark all as read" reads them all. What is read stays in the card, quieter, for a day after it was
 * read, and then it is left out of the card (it stays read).
 */
export function NotificationsBell({ noFill = false }: { noFill?: boolean }) {
  const { tasks, lists, reminders, schedule } = useStore()
  const { user } = useAuth()
  const uid = user?.id ?? ''
  const nav = useNavigate()
  const now = useNow(30_000)
  const [open, setOpen] = useState(false)
  const [read, setRead] = useState<ReadMap>(() => (uid ? loadRead(uid) : new Map()))
  const box = useRef<HTMLDivElement>(null)

  const items = useMemo(() => {
    const out: Item[] = []
    const dueReminders = reminders.filter((x) => x.status === 'pending' && new Date(x.remind_at).getTime() <= now + DAY)
    // A task that already has a reminder card in the list is not listed a second time.
    const reminded = new Set(dueReminders.map((r) => r.task_id).filter(Boolean))
    for (const r of [...dueReminders].sort((x, y) => x.remind_at.localeCompare(y.remind_at))) {
      const late = new Date(r.remind_at).getTime() <= now
      // A reminder for a task opens that task (in its list), not the schedule.
      const task = r.task_id ? tasks.find((t) => t.id === r.task_id) : undefined
      out.push({ key: `r-${r.id}`, tone: late ? 'danger' : 'accent', title: r.title, sub: late ? `Reminder · ${formatDue(r.remind_at)} · due now` : `Reminder · ${formatDue(r.remind_at)}`, to: task ? `/app/tasks/${task.list_id}` : null, task: task?.id })
    }
    const open_ = tasks.filter((t) => !t.is_completed && t.due_at && !reminded.has(t.id))
    for (const t of open_.filter((x) => new Date(x.due_at!).getTime() < now).sort((x, y) => x.due_at!.localeCompare(y.due_at!))) {
      out.push({ key: `o-${t.id}`, tone: 'danger', title: t.text, sub: `${listNameOf(lists, t.list_id)} · ${lateLabel(t.due_at!, now)}`, to: `/app/tasks/${t.list_id}`, task: t.id })
    }
    for (const t of open_.filter((x) => { const d = new Date(x.due_at!).getTime(); return d >= now && d <= now + DAY }).sort((x, y) => x.due_at!.localeCompare(y.due_at!))) {
      out.push({ key: `d-${t.id}`, tone: 'accent', title: t.text, sub: `${listNameOf(lists, t.list_id)} · due ${formatDue(t.due_at!)}`, to: `/app/tasks/${t.list_id}`, task: t.id })
    }
    for (const e of schedule.filter((x) => new Date(x.ends_at).getTime() >= now && new Date(x.starts_at).getTime() <= now + DAY).sort((x, y) => x.starts_at.localeCompare(y.starts_at))) {
      out.push({ key: `e-${e.id}`, tone: 'accent', title: e.title, sub: `${e.kind === 'block' ? 'Time block' : 'Appointment'} · ${formatDue(e.starts_at)}`, to: '/app/schedule' })
    }
    return out
  }, [reminders, tasks, schedule, lists, now])

  // The badge is how many of them have not been read: it goes down by one for each one read, and away when all are.
  const unread = items.filter((i) => !read.has(i.key))
  const count = unread.length
  // What was read stays in the card for a day after it was read; after that it is left out (and stays read: it is not unread again).
  const readShown = items.filter((i) => { const at = read.get(i.key); return at !== undefined && stillShown(at, now) })

  // What this person has read (it may be known a moment after the bell is), and read in another tab of this browser: this one follows.
  useEffect(() => {
    if (!uid) return
    setRead(loadRead(uid))
    const on = (e: StorageEvent) => { if (e.key === readStorageKey(uid)) setRead(loadRead(uid)) }
    window.addEventListener('storage', on)
    return () => window.removeEventListener('storage', on)
  }, [uid])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  const markRead = (keys: string[]) => {
    const next: ReadMap = new Map(read)
    const at = Date.now()
    keys.forEach((k) => { if (!next.has(k)) next.set(k, at) }) // one that was read earlier keeps the time it was read
    setRead(next)
    if (uid) saveRead(uid, next, items.map((i) => i.key))
  }

  const choose = (n: Item) => {
    markRead([n.key])
    if (!n.to) return // nowhere to go: it is read, and the card stays open
    setOpen(false)
    nav(n.to, n.task ? { state: { task: n.task } } : undefined)
  }

  // What is not read comes first, so it is never the part under "and more".
  const ordered = [...unread, ...readShown]
  const shown = ordered.slice(0, SHOWN)

  // Below sm the card is placed against the header the bell is in (a sticky header holds it), across the screen, since the bell is beside the picture
  // and not at the screen's edge.
  return (
    <div ref={box} className="shrink-0 sm:relative">
      <button onClick={() => setOpen((o) => !o)} aria-haspopup="dialog" aria-expanded={open}
        aria-label={count > 0 ? `Notifications, ${count} to look at` : 'Notifications'} className={cn(circle, noFill && bare)}>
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
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="text-[15px] font-semibold leading-5">Notifications</h2>
              {count > 0 && <span className="tnum text-[14px] font-semibold leading-5 text-ink2">{count}</span>}
            </div>
            {count > 0 && (
              // A double tick, not words: its name is for a screen reader and for the tooltip.
              <button type="button" onClick={() => markRead(items.map((i) => i.key))} aria-label="Mark all as read" title="Mark all as read"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-accent transition-colors duration-150 ease-calm hover:bg-accent/10 focus-visible:bg-accent/10">
                <CheckCheck size={18} strokeWidth={1.75} className="tick-draw" aria-hidden="true" />
              </button>
            )}
          </div>

          {ordered.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-[14px] font-medium">You are all caught up</p>
              <p className="meta mt-1">Reminders, overdue tasks and upcoming events will show here.</p>
            </div>
          ) : (
            <ul className="rail-scroll max-h-[min(400px,60vh)] overflow-y-auto p-1.5">
              {shown.map((n) => {
                const isRead = read.has(n.key)
                return (
                  <li key={n.key}>
                    <button onClick={() => choose(n)} data-read={isRead} className="flex w-full items-start gap-3 rounded-control px-3 py-2.5 text-left transition-colors duration-150 ease-calm hover:bg-raised">
                      {/* A plain dot, blue (red for what is overdue); once it is read the dot, the words and the line under them go quiet. */}
                      <span aria-hidden="true" data-dot={n.tone} className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', isRead ? 'bg-ink3/30' : n.tone === 'danger' ? 'bg-danger' : 'bg-accent')} />
                      <span className="min-w-0 flex-1">
                        {!isRead && <span className="sr-only">Unread. </span>}
                        <span className={cn('block break-words text-[14px] leading-5', isRead ? 'font-normal text-ink2' : 'font-medium')}>{n.title}</span>
                        <span className={cn('mt-0.5 block text-[12px] leading-4', !isRead && n.tone === 'danger' ? 'text-danger' : 'text-ink3')}>{n.sub}</span>
                      </span>
                    </button>
                  </li>
                )
              })}
              {ordered.length > SHOWN && <li className="meta px-3 py-2">and {ordered.length - SHOWN} more</li>}
            </ul>
          )}

        </div>
      )}
    </div>
  )
}
