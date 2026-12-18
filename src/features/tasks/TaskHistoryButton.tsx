import { History } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog, Dialog } from '../../components/ui/Dialog'
import { useAction } from '../../hooks/useAction'
import { cn } from '../../lib/cn'
import { formatDay, formatTime } from '../../lib/dates'
import { clearDeleted, loadDeleted, TASK_HISTORY_CHANGED, type DeletedTask } from './taskHistory'

type Tab = 'all' | 'completed' | 'deleted'

/** One line of the history, whichever way it ended. */
type Item = { id: string, text: string, at: string, kind: 'completed' | 'deleted' }

/** The history icon at the right of the My Tasks heading. It opens every task that was completed or deleted, and a way to clear it. */
export function TaskHistoryButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Task history" aria-haspopup="dialog" title="History"
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line bg-card text-ink transition-colors duration-150 ease-calm hover:bg-raised">
        <History size={18} strokeWidth={1.5} aria-hidden="true" />
      </button>
      {open && <TaskHistory onClose={() => setOpen(false)} />}
    </>
  )
}

function TaskHistory({ onClose }: { onClose: () => void }) {
  const { user } = useAuth()
  const { tasks, deleteTask } = useStore()
  const [tab, setTab] = useState<Tab>('all')
  const [asking, setAsking] = useState(false)
  const [deleted, setDeleted] = useState<DeletedTask[]>(() => (user ? loadDeleted(user.id) : []))
  const act = useAction()

  // Follows the list while this is open: ORA may delete something, or it may be cleared.
  useEffect(() => {
    if (!user) return
    const read = () => setDeleted(loadDeleted(user.id))
    window.addEventListener(TASK_HISTORY_CHANGED, read)
    return () => window.removeEventListener(TASK_HISTORY_CHANGED, read)
  }, [user])

  const completed = useMemo<Item[]>(
    () => tasks.filter((t) => t.is_completed).map((t) => ({ id: t.id, text: t.text, at: t.completed_at ?? t.created_at, kind: 'completed' as const })),
    [tasks],
  )
  const gone = useMemo<Item[]>(() => deleted.map((d) => ({ id: d.id, text: d.text, at: d.at, kind: 'deleted' as const })), [deleted])
  // Newest first, whichever way each one ended.
  const items = useMemo(() => {
    const byDate = (a: Item, b: Item) => b.at.localeCompare(a.at)
    if (tab === 'completed') return [...completed].sort(byDate)
    if (tab === 'deleted') return [...gone].sort(byDate)
    return [...completed, ...gone].sort(byDate)
  }, [tab, completed, gone])
  const empty = completed.length === 0 && gone.length === 0

  const clear = async () => {
    const ok = await act.run(async () => {
      const results = await Promise.allSettled(completed.map((t) => deleteTask(t.id)))
      const failed = results.filter((r) => r.status === 'rejected').length
      if (user) clearDeleted(user.id)
      if (failed) throw new Error(`${failed} completed ${failed === 1 ? 'task' : 'tasks'} could not be cleared. Please try again.`)
      return true
    })
    if (ok) setAsking(false)
  }

  const TABS: Array<[Tab, string, number]> = [['all', 'All', completed.length + gone.length], ['completed', 'Completed', completed.length], ['deleted', 'Deleted', gone.length]]
  const LABEL: Record<Tab, string> = { all: 'All tasks', completed: 'Completed tasks', deleted: 'Deleted tasks' }
  const NONE: Record<Tab, string> = { all: 'No history yet.', completed: 'No completed tasks yet.', deleted: 'No deleted tasks.' }

  return (
    <>
      <Dialog title="Task history" onClose={onClose} wide closeButton
        footer={<Button variant="dangerText" onClick={() => { act.clear(); setAsking(true) }} disabled={empty}>Clear history</Button>}>
        <div role="group" aria-label="Show" className="flex gap-4 text-[13px]">
          {TABS.map(([id, label, n]) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}
              className={cn('inline-flex items-center gap-1.5 transition-colors duration-150 ease-calm', tab === id ? 'font-semibold text-accent' : 'text-ink3 hover:text-ink')}>
              {label}<span className={cn('tnum rounded-full px-1.5 text-[11px] leading-4', tab === id ? 'bg-accent text-white' : 'bg-raised')}>{n}</span>
            </button>
          ))}
        </div>

        {items.length === 0 ? <p className="mt-4 text-ink2">{NONE[tab]}</p> : (
          <ul aria-label={LABEL[tab]} className="ruled mt-2">
            {items.map((t) => (
              <li key={`${t.kind}-${t.id}`} className="py-3">
                <p className={cn('break-words text-[14px] leading-5', t.kind === 'completed' && 'line-through decoration-ink3/60')}>{t.text}</p>
                <p className="meta mt-0.5">{t.kind === 'completed' ? 'Completed' : 'Deleted'} {formatDay(t.at)}, {formatTime(t.at)}</p>
              </li>
            ))}
          </ul>
        )}
      </Dialog>

      {asking && (
        <ConfirmDialog title="Clear task history?" confirmLabel="Yes, clear it" busy={act.busy} error={act.error} onClose={() => setAsking(false)} onConfirm={() => void clear()}
          body={<p>
            This permanently deletes {completed.length} completed {completed.length === 1 ? 'task' : 'tasks'} and empties the list of {gone.length} deleted {gone.length === 1 ? 'task' : 'tasks'}.
            Your unfinished tasks and your lists are not touched.
          </p>} />
      )}
    </>
  )
}
