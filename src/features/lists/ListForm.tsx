import { useState, type FormEvent } from 'react'
import { Plus } from '../../components/ui/PixelIcons'
import { useStore } from '../../app/DataProvider'
import { Button } from '../../components/ui/Button'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { checkListName } from '../../lib/validation'
import type { TaskList } from '../../types'

/** The box at the top of My Tasks: type a name and press + to make a new list. The page then opens it. */
export function ListForm({ onCreated }: { onCreated: (l: TaskList) => void }) {
  const { createList } = useStore()
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const act = useAction()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const c = checkListName(name)
    setError(c.error ?? null)
    if (!c.ok) return
    const l = await act.run(() => createList(c.value))
    if (l) { setName(''); onCreated(l) }
  }

  return (
    <form onSubmit={submit} noValidate className="border-b border-line p-4 sm:p-5">
      <label htmlFor="new-list" className="sr-only">New list</label>
      <div className="flex gap-2">
        <input id="new-list" value={name} onChange={(e) => setName(e.target.value)} placeholder="Add a list" maxLength={100}
          aria-invalid={!!error} className="h-11 min-w-0 flex-1 rounded-control border border-line bg-card px-3 text-[14px] placeholder:text-ink3 hover:border-ink/25" />
        <Button type="submit" disabled={act.busy} aria-label="Add list" className="h-11"><Plus size={16} strokeWidth={1.75} /><span className="hidden sm:inline">Add</span></Button>
      </div>
      {error && <p role="alert" className="mt-1.5 text-[13px] text-danger">{error}</p>}
      {act.error && <div className="mt-3"><Notice tone="error">{act.error}</Notice></div>}
    </form>
  )
}
