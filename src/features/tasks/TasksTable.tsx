import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Bell, Pencil, Trash2 } from 'lucide-react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { Button } from '../../components/ui/Button'
import { Checkbox } from '../../components/ui/Checkbox'
import { ConfirmDialog } from '../../components/ui/Dialog'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { cn } from '../../lib/cn'
import { formatDMY, formatDue, formatTime, fromLocalInput, hasTimeOfDay, lateLabel, toLocalInput } from '../../lib/dates'
import { useNow } from '../../hooks/useNow'
import { checkTaskText, TASK_TEXT_MAX } from '../../lib/validation'
import type { Priority, Task } from '../../types'
import { recordDeleted } from './taskHistory'
import { tickedAt } from '../dashboard/todayTasks'
import { checkReminderTime, pendingReminder, syncTaskReminder } from './taskReminder'

const TH = 'px-3 py-2.5 text-left text-[12px] font-medium text-ink3'

/** Every task in one table. Columns collapse into a second line under the task on small screens. */
export function TasksTable({ tasks, focusId, focusKey }: { tasks: Task[]; focusId?: string | null; focusKey?: string }) {
  const now = useNow()
  return (
    <table className="block w-full md:table">
      <caption className="sr-only">Tasks</caption>
      <thead className="hidden border-b border-line bg-page/60 md:table-header-group">
        <tr>
          <th scope="col" className="w-14 px-3 py-2.5"><span className="sr-only">Done</span></th>
          <th scope="col" className={TH}>Task</th>
          <th scope="col" className={cn(TH, 'w-[180px]')}>List</th>
          <th scope="col" className={cn(TH, 'w-[190px]')}>Due</th>
          <th scope="col" className="w-[92px] px-3 py-2.5"><span className="sr-only">Actions</span></th>
        </tr>
      </thead>
      <tbody className="block md:table-row-group">
        {tasks.map((t) => <TaskTableRow key={t.id} task={t} now={now} focused={t.id === focusId} focusKey={focusKey} />)}
      </tbody>
    </table>
  )
}

function TaskTableRow({ task, now, focused, focusKey }: { task: Task; now: number; focused?: boolean; focusKey?: string }) {
  const { user } = useAuth()
  const store = useStore()
  const { lists, reminders, updateTask, deleteTask } = store
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(task.text)
  const [listId, setListId] = useState(task.list_id)
  const [due, setDue] = useState(toLocalInput(task.due_at))
  const reminder = pendingReminder(reminders, task.id)
  const [remind, setRemind] = useState(toLocalInput(reminder?.remind_at ?? null))
  const [remindError, setRemindError] = useState<string | null>(null)
  const [priority, setPriority] = useState<Priority | ''>(task.priority ?? '')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const act = useAction()
  const del = useAction()
  // Opened from a notification: scrolled into view and tinted for a moment, so it is clear which task it was about.
  const row = useRef<HTMLTableRowElement>(null)
  const [flash, setFlash] = useState(false)
  useEffect(() => {
    if (!focused) return
    row.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
    setFlash(true)
    const id = window.setTimeout(() => setFlash(false), 2800)
    return () => window.clearTimeout(id)
  }, [focused, focusKey])

  const listName = lists.find((l) => l.id === task.list_id)?.name ?? ''
  const late = !task.is_completed && task.due_at ? lateLabel(task.due_at, now) : ''
  const overdue = late !== ''
  // Late: just how late. Otherwise just the date, as 14/12/2026.
  const dueNode = !task.due_at ? null : overdue ? (
    <span title={`Due ${formatDMY(task.due_at)}${hasTimeOfDay(task.due_at) ? ' ' + formatTime(task.due_at) : ''}`}>{late}</span>
  ) : (
    <>{formatDMY(task.due_at)}</>
  )

  const save = async (e: FormEvent) => {
    e.preventDefault()
    const c = checkTaskText(text)
    setFieldError(c.error ?? null)
    // The reminder is checked first, so a time that cannot be used leaves the task as it was.
    const r = checkReminderTime(remind, reminder)
    setRemindError(r.ok ? null : r.error)
    if (!c.ok || !r.ok) return
    const ok = await act.run(async () => {
      await updateTask(task.id, { text: c.value, list_id: listId, due_at: fromLocalInput(due), priority: priority || null })
      await syncTaskReminder(store, { id: task.id, text: c.value }, r.iso)
      return true
    })
    if (ok) setEditing(false)
  }

  /** A reminder set for a task that is not done yet, one line under its date. */
  const reminderNode = reminder && !task.is_completed ? (
    <span className="mt-0.5 flex items-center gap-1 text-[12px] text-ink3">
      <Bell size={12} strokeWidth={1.5} className="shrink-0" aria-hidden="true" /><span><span className="sr-only">Reminder </span>{formatDue(reminder.remind_at)}</span>
    </span>
  ) : null

  if (editing) {
    return (
      <tr className="block border-t border-line bg-raised/50 md:table-row">
        <td colSpan={5} className="block p-4 md:table-cell">
          <form onSubmit={save} noValidate className="space-y-3">
            <div>
              <label htmlFor={`t-${task.id}`} className="label block">Task</label>
              <textarea id={`t-${task.id}`} rows={2} value={text} onChange={(e) => setText(e.target.value)} maxLength={TASK_TEXT_MAX + 50}
                aria-invalid={!!fieldError} className="mt-1.5 w-full resize-none rounded-control border border-line bg-card px-3 py-2 text-[14px]" />
              {fieldError && <p role="alert" className="mt-1 text-[13px] text-danger">{fieldError}</p>}
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor={`l-${task.id}`} className="label block">List</label>
                <select id={`l-${task.id}`} value={listId} onChange={(e) => setListId(e.target.value)} className="mt-1.5 h-10 w-full rounded-control border border-line bg-card px-3 text-[14px]">
                  {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor={`d-${task.id}`} className="label block">Due</label>
                <input id={`d-${task.id}`} type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className="mt-1.5 h-10 w-full rounded-control border border-line bg-card px-3 text-[14px]" />
              </div>
              <div>
                <label htmlFor={`r-${task.id}`} className="label block">Remind me</label>
                <input id={`r-${task.id}`} type="datetime-local" value={remind} onChange={(e) => setRemind(e.target.value)} aria-invalid={!!remindError}
                  className={cn('mt-1.5 h-10 w-full rounded-control border bg-card px-3 text-[14px]', remindError ? 'border-danger' : 'border-line')} />
                {remindError && <p role="alert" className="mt-1 text-[13px] text-danger">{remindError}</p>}
              </div>
              <div>
                <label htmlFor={`p-${task.id}`} className="label block">Priority</label>
                <select id={`p-${task.id}`} value={priority} onChange={(e) => setPriority(e.target.value as Priority | '')} className="mt-1.5 h-10 w-full rounded-control border border-line bg-card px-3 text-[14px]">
                  <option value="">None</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
                </select>
              </div>
            </div>
            {act.error && <Notice tone="error">{act.error}</Notice>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => { setEditing(false); setText(task.text); setRemindError(null); act.clear() }}>Cancel</Button>
              <Button type="submit" size="sm" disabled={act.busy}>Save</Button>
            </div>
          </form>
        </td>
      </tr>
    )
  }

  return (
    <tr ref={row} data-focused={flash || undefined} className={cn('group flex items-start border-t border-line px-1 py-1.5 transition-colors duration-500 ease-calm first:border-t-0 hover:bg-raised/40 md:table-row md:p-0', flash && 'bg-accent/10')}>
      <td className="md:w-14 md:px-3 md:py-2 md:align-top">
        <Checkbox checked={task.is_completed} disabled={act.busy} label={task.is_completed ? `Reopen ${task.text}` : `Complete ${task.text}`}
          onChange={(next) => {
            // The hour a ticked task stays in this list starts at the tick (see doneListing.ts). If saving fails it goes back to how it was.
            if (next) tickedAt.set(task.id, Date.now()); else tickedAt.delete(task.id)
            void act.run(async () => { await updateTask(task.id, { is_completed: next }); return true }).then((ok) => { if (!ok) tickedAt.delete(task.id) })
          }} />
      </td>
      <td className="min-w-0 flex-1 py-1.5 md:px-3 md:py-3 md:align-top">
        <p className={cn('break-words text-[14px] leading-[22px]', task.is_completed && 'text-ink3 line-through decoration-ink3/60')}>{task.text}</p>
        {/* Small screens: the other columns sit under the task. */}
        <p className="meta mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 md:hidden">
          <span>{listName}</span>
          {task.due_at && <span className={cn(overdue && 'text-danger')}>{dueNode}</span>}
          {reminderNode}
        </p>
        {act.error && <p role="alert" className="mt-1 text-[13px] text-danger">{act.error}</p>}
      </td>
      <td className="hidden px-3 py-3 align-top text-[13px] text-ink2 md:table-cell"><span className="line-clamp-2">{listName}</span></td>
      <td className={cn('hidden px-3 py-3 align-top text-[13px] md:table-cell', overdue ? 'text-danger' : 'text-ink2')}>{dueNode ?? <span className="text-ink3">No date</span>}{reminderNode}</td>
      <td className="md:px-3 md:py-2 md:align-top">
        <span className="flex justify-end md:opacity-0 md:transition-opacity md:duration-150 md:group-focus-within:opacity-100 md:group-hover:opacity-100">
          <button aria-label={`Edit ${task.text}`} onClick={() => { setRemind(toLocalInput(reminder?.remind_at ?? null)); setRemindError(null); setEditing(true) }} className="grid h-8 w-8 place-items-center rounded-control text-ink3 hover:bg-raised hover:text-ink"><Pencil size={14} strokeWidth={1.5} /></button>
          <button aria-label={`Delete ${task.text}`} onClick={() => { setConfirming(true); del.clear() }} className="grid h-8 w-8 place-items-center rounded-control text-ink3 hover:bg-raised hover:text-danger"><Trash2 size={14} strokeWidth={1.5} /></button>
        </span>
        {confirming && (
          <ConfirmDialog title="Delete this task?" confirmLabel="Delete task" busy={del.busy} error={del.error}
            body={<>“{task.text}” will be removed for good.</>} onClose={() => setConfirming(false)}
            onConfirm={async () => {
              const ok = await del.run(async () => { await deleteTask(task.id); return true })
              if (ok) { if (user) recordDeleted(user.id, [{ id: task.id, text: task.text, list: listName }]); setConfirming(false) }
            }} />
        )}
      </td>
    </tr>
  )
}
