import { useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { useStore } from '../../app/DataProvider'
import { Button } from '../../components/ui/Button'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { checkTaskText, TASK_TEXT_MAX } from '../../lib/validation'

/** Quick add. The task goes into the list being viewed (or the first list). Due date, priority and list are set with Edit on the row. */
export function TaskForm({ defaultListId }: { defaultListId: string }) {
  const { createTask } = useStore()
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const act = useAction()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const c = checkTaskText(text)
    setError(c.error ?? null)
    if (!c.ok) return
    const t = await act.run(() => createTask({ list_id: defaultListId, text: c.value }))
    if (t) setText('')
  }

  return (
    <form onSubmit={submit} noValidate className="border-b border-line p-4 sm:p-5">
      <label htmlFor="new-task" className="sr-only">New task</label>
      <div className="flex gap-2">
        <input id="new-task" value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a task" maxLength={TASK_TEXT_MAX + 50}
          aria-invalid={!!error} className="h-11 min-w-0 flex-1 rounded-control border border-line bg-card px-3 text-[14px] placeholder:text-ink3 hover:border-ink/25" />
        <Button type="submit" disabled={act.busy} aria-label="Add task" className="h-11"><Plus size={16} strokeWidth={1.75} /><span className="hidden sm:inline">Add</span></Button>
      </div>
      {error && <p role="alert" className="mt-1.5 text-[13px] text-danger">{error}</p>}
      {act.error && <div className="mt-3"><Notice tone="error">{act.error}</Notice></div>}
    </form>
  )
}
