import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../../app/DataProvider'
import { PageHeader } from '../../components/ui/PageHeader'
import { ListBar } from '../lists/ListBar'
import { ListForm } from '../lists/ListForm'
import { TaskHistoryButton } from './TaskHistoryButton'
import { TasksTable } from './TasksTable'
import { listedUntil } from './doneListing'

/** One table for every task. The box at the top makes a list; the list bar filters the table, and its plus adds a task under the list that is open. */
export function TasksPage() {
  const { lists, tasks } = useStore()
  const { listId } = useParams()
  const nav = useNavigate()
  // A notification can open the page on one task: it is scrolled to and shown for a moment (see TasksTable).
  const loc = useLocation()
  const focusId = (loc.state as { task?: string } | null)?.task ?? null
  const active = lists.find((l) => l.id === listId) ?? null
  const [tick, setTick] = useState(0) // goes up when a completed task is due to leave the list

  const rows = useMemo(() => {
    const now = Date.now()
    const mine = active ? tasks.filter((t) => t.list_id === active.id) : tasks
    const due = (t: typeof tasks[number]) => (t.due_at ? new Date(t.due_at).getTime() : Infinity)
    const open = mine.filter((t) => !t.is_completed).sort((a, b) => due(a) - due(b))
    // A task that was ticked off more than an hour ago has left this list (it is in the Task history, under Completed).
    const done = mine.filter((t) => t.is_completed && listedUntil(t) > now).sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
    return [...open, ...done]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, active, tick])

  // Wake up when the next completed task is due to leave, so it goes while the page is open.
  useEffect(() => {
    const now = Date.now()
    const soonest = Math.min(...tasks.filter((t) => t.is_completed).map(listedUntil).filter((u) => u > now))
    if (!Number.isFinite(soonest)) return
    const id = window.setTimeout(() => setTick((n) => n + 1), Math.min(soonest - now + 50, 2_000_000_000))
    return () => window.clearTimeout(id)
  }, [tasks, tick])

  const openCount = rows.filter((t) => !t.is_completed).length
  const sub = active
    ? `${openCount} unfinished in ${active.name}`
    : `${openCount} unfinished across ${lists.length} ${lists.length === 1 ? 'list' : 'lists'}`

  return (
    <>
      <PageHeader title="My Tasks" sub={sub} actions={<TaskHistoryButton />} />
      <section aria-label={active ? `Tasks in ${active.name}` : 'All tasks'} className="card overflow-hidden">
        <ListForm onCreated={(l) => nav(`/app/tasks/${l.id}`)} />
        <ListBar active={active} onDeleted={() => nav('/app/tasks')} />
        {lists.length === 0 ? (
          <p className="px-4 py-12 text-center text-ink2">Add a list in the box above, then add tasks to it.</p>
        ) : rows.length === 0 ? (
          <p className="px-4 py-12 text-center text-ink2">{tasks.some((t) => !active || t.list_id === active.id) ? 'Nothing left to do. Use the three dots beside the lists to add a task.' : 'No tasks yet. Use the three dots beside the lists to add the first one.'}</p>
        ) : (
          <TasksTable tasks={rows} focusId={focusId} focusKey={loc.key} />
        )}
      </section>
    </>
  )
}
