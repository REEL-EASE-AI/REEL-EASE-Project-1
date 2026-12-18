import { useMemo } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../../app/DataProvider'
import { PageHeader } from '../../components/ui/PageHeader'
import { ListBar } from '../lists/ListBar'
import { TaskForm } from './TaskForm'
import { TaskHistoryButton } from './TaskHistoryButton'
import { TasksTable } from './TasksTable'

/** One table for every task. The list bar filters it; the form adds to any list. */
export function TasksPage() {
  const { lists, tasks } = useStore()
  const { listId } = useParams()
  const nav = useNavigate()
  const active = lists.find((l) => l.id === listId) ?? null

  const rows = useMemo(() => {
    const mine = active ? tasks.filter((t) => t.list_id === active.id) : tasks
    const due = (t: typeof tasks[number]) => (t.due_at ? new Date(t.due_at).getTime() : Infinity)
    const open = mine.filter((t) => !t.is_completed).sort((a, b) => due(a) - due(b))
    const done = mine.filter((t) => t.is_completed).sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
    return [...open, ...done]
  }, [tasks, active])

  const openCount = rows.filter((t) => !t.is_completed).length
  const sub = active
    ? `${openCount} unfinished in ${active.name}`
    : `${openCount} unfinished across ${lists.length} ${lists.length === 1 ? 'list' : 'lists'}`

  return (
    <>
      <PageHeader title="My Tasks" sub={sub} actions={<TaskHistoryButton />} />
      <section aria-label={active ? `Tasks in ${active.name}` : 'All tasks'} className="card overflow-hidden">
        {lists.length > 0 && <TaskForm key={active?.id ?? 'all'} defaultListId={active?.id ?? lists[0].id} />}
        <ListBar active={active} onCreated={(l) => nav(`/app/tasks/${l.id}`)} onDeleted={() => nav('/app/tasks')} />
        {lists.length === 0 ? (
          <p className="px-4 py-12 text-center text-ink2">Create a list with New list above, then add tasks to it.</p>
        ) : rows.length === 0 ? (
          <p className="px-4 py-12 text-center text-ink2">No tasks yet. Add the first one above.</p>
        ) : (
          <TasksTable tasks={rows} />
        )}
      </section>
    </>
  )
}
