import { Check, X } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { formatDue, formatDay, formatTime } from '../../lib/dates'
import { conflictsWithExisting } from '../../lib/plan'
import type { AiAction, NewScheduleInput, ScheduleItem, Task } from '../../types'

const STATUS_TEXT: Record<AiAction['status'], string> = {
  proposed: 'Waiting for your approval',
  applied: 'Saved',
  rejected: 'Dismissed, nothing changed',
  failed: 'Not saved',
}

export function ProposalCard({ action, busy, schedule, tasks, onApprove, onReject }: {
  action: AiAction
  busy: boolean
  schedule: ScheduleItem[]
  tasks: Task[]
  onApprove: () => void
  onReject: () => void
}) {
  const p = action.payload as Record<string, unknown>
  const destructive = (['delete_task', 'delete_list', 'delete_event', 'delete_reminder'] as const).includes(action.kind as never)
  const blocks = (p.blocks as NewScheduleInput[] | undefined) ?? []
  const conflicts = action.kind === 'accept_plan' ? conflictsWithExisting(blocks, schedule) : []
  const target = tasks.find((t) => t.id === p.task_id)

  return (
    <div className="rounded-card border border-line bg-card p-4 shadow-small" data-testid="proposal">
      <p className="meta">Proposed change</p>
      <p className="mt-1 font-medium">{action.summary}</p>

      <ul className="ruled mt-3 text-[14px]">
        {action.kind === 'create_tasks' && ((p.tasks as Array<{ text: string; due_at?: string | null; priority?: string | null }>) ?? []).map((t, i) => (
          <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
            <span>{t.text}</span>
            <span className="meta">{t.due_at ? formatDue(t.due_at) : 'No date'}{t.priority ? `, ${t.priority}` : ''}</span>
          </li>
        ))}
        {(['update_task', 'complete_task', 'reopen_task', 'delete_task'] as const).includes(action.kind as never) && (
          <li className="py-2">
            <span className={destructive ? 'text-danger' : ''}>{target?.text ?? 'Task not found'}</span>
            {action.kind === 'update_task' && <span className="meta ml-3">{describePatch(p.patch as Record<string, unknown>)}</span>}
          </li>
        )}
        {action.kind === 'create_reminder' && (
          <li className="flex justify-between gap-3 py-2"><span>{String(p.title)}</span><span className="meta">{p.remind_at ? formatDue(String(p.remind_at)) : ''}</span></li>
        )}
        {action.kind === 'create_event' && ((p.events as NewScheduleInput[] | undefined) ?? []).map((e, i) => (
          <li key={i} className="flex justify-between gap-3 py-2">
            <span>{e.title}<span className="meta ml-3">{e.kind === 'block' ? 'Time block' : 'Appointment'}</span></span>
            <span className="meta shrink-0">{formatDay(e.starts_at)} {formatTime(e.starts_at)} to {formatTime(e.ends_at)}</span>
          </li>
        ))}
        {action.kind === 'update_settings' && (
          <li className="py-2"><span className="meta">{describePatch(p.patch as Record<string, unknown>)}</span></li>
        )}
        {action.kind === 'accept_plan' && blocks.map((b, i) => (
          <li key={i} className="flex justify-between gap-3 py-2">
            <span>{b.title}</span>
            <span className="meta shrink-0">{formatDay(b.starts_at)} {formatTime(b.starts_at)} to {formatTime(b.ends_at)}</span>
          </li>
        ))}
      </ul>

      {conflicts.length > 0 && (
        <p role="alert" className="mt-3 rounded-control bg-amber-500/10 px-3 py-2 text-[13px] text-amber-700 dark:text-amber-300">
          Conflict: {conflicts.map((c) => `“${c.a.title}” overlaps “${c.b.title}”`).join('; ')}. You can still accept, or dismiss and ask for another plan.
        </p>
      )}

      {action.status === 'proposed' ? (
        <div className="mt-4">
        <div className="flex gap-2">
          <Button size="sm" variant={destructive ? 'danger' : 'primary'} onClick={onApprove} disabled={busy}><Check size={14} strokeWidth={1.5} />{destructive ? 'Delete' : 'Approve'}</Button>
          <Button size="sm" variant="secondary" onClick={onReject} disabled={busy}><X size={14} strokeWidth={1.5} />Dismiss</Button>
        </div>
        </div>
      ) : (
        <p className="meta mt-3">{STATUS_TEXT[action.status]}{action.error ? `: ${action.error}` : ''}</p>
      )}
    </div>
  )
}

function describePatch(patch: Record<string, unknown> | undefined): string {
  if (!patch) return ''
  return Object.entries(patch).map(([k, v]) => `${k.replace('_', ' ')}: ${k === 'due_at' && typeof v === 'string' ? formatDue(v) : String(v ?? 'none')}`).join(', ')
}
