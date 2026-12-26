import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useStore } from '../../app/DataProvider'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { listNameOf } from '../../lib/briefing'
import { formatDay, formatDue, formatTime, isOverdue } from '../../lib/dates'
import { panelTasks, tickedAt, visibleUntil } from './todayTasks'
import { cn } from '../../lib/cn'
import { TWIN } from '../ai-assistant/twin'
import { NewTaskDialog } from '../tasks/NewTaskDialog'
import type { Task } from '../../types'

type Tab = 'today' | 'activity'
type Filter = 'all' | 'list' | 'closed'
const TABS: Array<[Tab, string]> = [['today', 'Your Tasks'], ['activity', 'Last Activity']]

export function SidePanel() {
  const [tab, setTab] = useState<Tab>('today')
  // On a phone the page ends with this panel, and the tab bar is fixed over the foot of the screen: the room under it (pb-24) is what lets the scroll reach the last card.
  return (
    <aside aria-label="Day panel" className="flex min-h-0 flex-col border-t border-line bg-card pb-24 lg:w-[348px] lg:shrink-0 lg:border-l lg:border-t-0 lg:pb-0">
      <div role="tablist" aria-label="Panel" className="flex shrink-0 border-b border-line px-4">
        {TABS.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={cn('-mb-px flex-1 whitespace-nowrap border-b-2 px-1 py-4 text-[13px] transition-colors duration-150 ease-calm',
              tab === id ? 'border-ink font-semibold text-ink' : 'border-transparent text-ink3 hover:text-ink')}>{label}</button>
        ))}
      </div>
      <div role="tabpanel" className="rail-scroll min-h-0 flex-1 overflow-y-auto p-5 lg:p-6">
        {tab === 'today' && <TodayTasks />}
        {tab === 'activity' && <Activity />}
      </div>
    </aside>
  )
}

function TodayTasks() {
  const { tasks, lists, updateTask } = useStore()
  const [filter, setFilter] = useState<Filter>('all')
  const [adding, setAdding] = useState(false)
  const [tick, setTick] = useState(0) // bumped when a completed card is due to go
  const act = useAction()

  const todays = useMemo(() => panelTasks(tasks, new Date()), [tasks, tick])

  // The page may stay open past midnight: look again every minute, so the new day's tasks are there and "overdue" is up to date.
  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 60_000)
    return () => window.clearInterval(id)
  }, [])

  // Wake up when the next completed card is due to disappear.
  useEffect(() => {
    const soonest = Math.min(...tasks.filter((t) => t.is_completed).map(visibleUntil).filter((u) => u > Date.now()))
    if (!Number.isFinite(soonest)) return
    const id = window.setTimeout(() => setTick((n) => n + 1), soonest - Date.now() + 50)
    return () => window.clearTimeout(id)
  }, [tasks, tick])

  const toggle = (t: Task, next: boolean) => {
    // The minute starts at the click. If saving fails the card goes back to how it was.
    if (next) tickedAt.set(t.id, Date.now()); else tickedAt.delete(t.id)
    setTick((n) => n + 1)
    void act.run(async () => { await updateTask(t.id, { is_completed: next }); return true }).then((ok) => {
      if (!ok) { tickedAt.delete(t.id); setTick((n) => n + 1) }
    })
  }

  const shown = todays.filter((t) => filter !== 'closed' || t.is_completed)

  return (
    <div>
      <div className="flex justify-end">
        <button onClick={() => setAdding(true)} className="inline-flex h-9 items-center gap-1.5 rounded-control bg-accent/12 px-3 text-[13px] font-semibold text-accent transition-colors duration-150 ease-calm hover:bg-accent/20">
          <Plus size={14} strokeWidth={1.75} aria-hidden="true" />New Task
        </button>
      </div>

      <FilterTabs value={filter} onChange={setFilter} />

      {act.error && <div className="mt-3"><Notice tone="error">{act.error}</Notice></div>}

      {filter === 'list' ? <ListsAvailable /> : shown.length === 0 ? (
        <p className="mt-6 rounded-card border border-dashed border-line px-4 py-8 text-center text-ink2">
          {todays.length > 0 ? 'No closed tasks.' : 'No open tasks. Use New Task to add something.'}
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {shown.map((t) => <TodayCard key={t.id} task={t} list={listNameOf(lists, t.list_id)} onToggle={(next) => toggle(t, next)} />)}
        </ul>
      )}
      {adding && <NewTaskDialog onClose={() => setAdding(false)} />}
    </div>
  )
}

/**
 * The filter: a track of three equal columns, one word in each, and one blue container behind the chosen word. Choosing another slides the
 * container to its column. The columns are equal, so the container needs no measuring: it is one column wide and moves by whole columns.
 * It does not slide in on the first show, and not at all for someone who has asked for less motion.
 */
const FILTERS = [['all', 'All'], ['list', 'List'], ['closed', 'Closed']] as const
function FilterTabs({ value, onChange }: { value: Filter; onChange: (f: Filter) => void }) {
  const index = FILTERS.findIndex(([id]) => id === value)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(id)
  }, [])
  return (
    <div className="relative mt-5 grid grid-cols-3 rounded-full bg-raised p-1 text-[13px]" role="group" aria-label="Filter">
      <span aria-hidden="true" data-testid="filter-pill"
        className={cn('pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-full bg-accent shadow-small motion-reduce:transition-none', ready && 'transition-transform duration-300 ease-calm')}
        style={{ transform: `translateX(${index * 100}%)` }} />
      {FILTERS.map(([id, label]) => (
        <button key={id} aria-pressed={value === id} onClick={() => onChange(id)}
          className={cn('relative h-8 rounded-full transition-colors duration-150 ease-calm', value === id ? 'font-semibold text-white' : 'text-ink3 hover:text-ink')}>{label}</button>
      ))}
    </div>
  )
}

/** What the List tab shows: the lists you have, each opening its own page. */
function ListsAvailable() {
  const { lists, tasks } = useStore()
  if (lists.length === 0) return <p className="mt-6 rounded-card border border-dashed border-line px-4 py-8 text-center text-ink2">You have no lists yet.</p>
  return (
    <ul className="mt-4 space-y-3">
      {lists.map((l) => {
        const n = tasks.filter((t) => t.list_id === l.id && !t.is_completed).length
        return (
          <li key={l.id}>
            <Link to={`/app/tasks/${l.id}`} className="block rounded-card border border-line bg-card px-4 py-3.5 shadow-small transition-colors duration-150 ease-calm hover:bg-raised">
              <p className="break-words text-[14px] font-semibold leading-5">{l.name}</p>
              <p className="meta mt-0.5">{n} {n === 1 ? 'Activity' : 'Activities'}</p>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

function TodayCard({ task, list, onToggle }: { task: Task; list: string; onToggle: (next: boolean) => void }) {
  const late = !task.is_completed && isOverdue(task.due_at)
  return (
    <li className="rounded-card border border-line bg-card px-4 pt-3.5 shadow-small">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={cn('break-words text-[14px] font-semibold leading-5', task.is_completed && 'text-ink2 line-through')}>{task.text}</p>
          <p className="meta mt-0.5 truncate">{list}</p>
        </div>
        <button role="checkbox" aria-checked={task.is_completed} aria-label={task.is_completed ? `Reopen ${task.text}` : `Complete ${task.text}`} onClick={() => onToggle(!task.is_completed)}
          className={cn('mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition-colors duration-150 ease-calm', task.is_completed ? 'border-accent bg-accent' : 'border-ink/20 hover:border-accent')}>
          <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="check-stroke" d="M3.5 8.5l3 3 6-7" /></svg>
        </button>
      </div>
      <div className="mt-3 border-t border-line py-2.5 text-[12px]">
        <span className={late ? 'text-danger' : 'text-ink3'}>{task.due_at ? `${late ? 'Overdue · ' : ''}${formatDue(task.due_at)}` : task.completed_at ? `Done ${formatTime(task.completed_at)}` : 'No time set'}</span>
      </div>
    </li>
  )
}

function Activity() {
  const { tasks, actions, lists } = useStore()
  const twin = TWIN
  const items = useMemo(() => {
    const done = tasks.filter((t) => t.completed_at).map((t) => ({ key: `t-${t.id}`, at: t.completed_at!, title: `Completed “${t.text}”`, sub: listNameOf(lists, t.list_id) }))
    const ai = actions.filter((a) => a.status !== 'proposed').map((a) => ({ key: `a-${a.id}`, at: a.created_at, title: a.summary, sub: `${twin.name} · ${a.status}` }))
    return [...done, ...ai].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10)
  }, [tasks, actions, lists, twin.name])
  return (
    <div>
      <h2 className="text-[20px] font-semibold leading-7">Last Activity</h2>
      {items.length === 0 ? <p className="mt-4 text-ink2">Completed tasks and assistant changes will show up here.</p> : (
        <ul className="ruled mt-3">
          {items.map((i) => (
            <li key={i.key} className="py-3">
              <p className="break-words text-[14px] leading-5">{i.title}</p>
              <p className="meta mt-0.5">{i.sub} · {formatDay(i.at)}, {formatTime(i.at)}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
