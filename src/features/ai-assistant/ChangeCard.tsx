import { formatDue, formatDay, formatTime } from '../../lib/dates'
import type { AiAction, NewScheduleInput } from '../../types'

/** What a change is called once ORA has dealt with it. There is nothing to approve: it is made right away, or it says why it was not. */
const STATUS_TEXT: Record<AiAction['status'], string> = {
  proposed: 'Not applied',
  applied: 'Done',
  rejected: 'Not applied',
  failed: 'Didn\u2019t go through',
  undone: 'Undone',
}

/** A record of one change ORA made for the person, in the chat. It has no buttons: undoing is offered once for the whole reply. */
export function ChangeCard({ action }: { action: AiAction }) {
  const p = action.payload as Record<string, unknown>
  const blocks = (p.blocks as NewScheduleInput[] | undefined) ?? []

  return (
    <div className="rounded-card border border-line bg-card p-4 shadow-small" data-testid="change" data-status={action.status}>
      <p className="meta">{STATUS_TEXT[action.status]}</p>
      <p className="mt-1 font-medium">{action.summary}</p>

      <ul className="ruled mt-3 text-[14px]">
        {action.kind === 'create_tasks' && ((p.tasks as Array<{ text: string; due_at?: string | null; priority?: string | null }>) ?? []).map((t, i) => (
          <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
            <span>{t.text}</span>
            <span className="meta">{t.due_at ? formatDue(t.due_at) : 'No date'}{t.priority ? `, ${t.priority}` : ''}</span>
          </li>
        ))}
        {action.kind === 'update_task' && (
          <li className="py-2"><span className="meta">{describePatch(p.patch as Record<string, unknown>)}</span></li>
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

      {action.error && <p className="meta mt-3">{action.error}</p>}
    </div>
  )
}

function describePatch(patch: Record<string, unknown> | undefined): string {
  if (!patch) return ''
  return Object.entries(patch).map(([k, v]) => `${k.replace('_', ' ')}: ${k === 'due_at' && typeof v === 'string' ? formatDue(v) : String(v ?? 'none')}`).join(', ')
}
