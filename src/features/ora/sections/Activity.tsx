import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../../../app/DataProvider'
import { formatDay, formatTime } from '../../../lib/dates'
import { ago, KIND_LABELS } from '../labels'
import { Group, Pill, SELECT_CLASS, type Tone } from '../ui'

const STATUS: Record<string, { label: string; tone: Tone }> = {
  proposed: { label: 'Waiting for you', tone: 'warn' }, applied: { label: 'Saved', tone: 'ok' }, rejected: { label: 'Dismissed', tone: 'off' }, failed: { label: 'Failed', tone: 'warn' },
}
const FILTERS = [
  { value: 'all', label: 'Everything' }, { value: 'proposed', label: 'Waiting for you' }, { value: 'applied', label: 'Saved' },
  { value: 'rejected', label: 'Dismissed' }, { value: 'failed', label: 'Failed' },
]

/** Everything ORA proposed and what became of it. */
export function Activity() {
  const { actions } = useStore()
  const [filter, setFilter] = useState('all')
  const shown = filter === 'all' ? actions : actions.filter((a) => a.status === filter)

  return (
    <Group title="Activity" intro="The latest 50 things ORA proposed, and what happened to each. A change counts as saved only when the database confirmed it.">
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-[13px] text-ink2">Show
          <select aria-label="Show activity" value={filter} onChange={(e) => setFilter(e.target.value)} className={SELECT_CLASS}>
            {FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        </label>
        <p className="meta">{shown.length} {shown.length === 1 ? 'entry' : 'entries'}. Delete old ones in <Link className="underline" to="/app/settings/ora/privacy">Privacy &amp; security</Link>.</p>
      </div>
      {shown.length === 0 ? <p className="meta mt-4">{actions.length === 0 ? 'Nothing yet. When ORA proposes a change, it is listed here.' : 'Nothing matches.'}</p> : (
        <ul className="ruled mt-3">
          {shown.map((a) => (
            <li key={a.id} className="flex items-start justify-between gap-3 py-3.5">
              <div className="min-w-0">
                <p className="break-words text-[14px] leading-5">{a.summary}</p>
                <p className="meta mt-1">{KIND_LABELS[a.kind]} · <time dateTime={a.created_at} title={`${formatDay(a.created_at)} ${formatTime(a.created_at)}`}>{ago(a.created_at)}</time></p>
                {a.error && <p className="mt-1 text-[13px] leading-5 text-danger">{a.error}</p>}
              </div>
              <Pill tone={STATUS[a.status]!.tone}>{STATUS[a.status]!.label}</Pill>
            </li>
          ))}
        </ul>
      )}
    </Group>
  )
}
