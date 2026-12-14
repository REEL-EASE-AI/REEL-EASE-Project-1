import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useStore } from '../../app/DataProvider'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog, Dialog } from '../../components/ui/Dialog'
import { Field } from '../../components/ui/Field'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { cn } from '../../lib/cn'
import { checkListName } from '../../lib/validation'
import type { TaskList } from '../../types'

const pill = (active: boolean) => cn(
  'inline-flex h-9 items-center gap-2 rounded-full border px-4 text-[13px] transition-colors duration-150 ease-calm',
  active ? 'border-accent bg-accent/12 font-semibold text-accent' : 'border-line text-ink2 hover:bg-raised hover:text-ink',
)

/** List filter row for the tasks table: All, each list with its open count, and list management. */
export function ListBar({ active, onCreated, onDeleted }: {
  active: TaskList | null
  onCreated: (l: TaskList) => void
  onDeleted: () => void
}) {
  const { lists, tasks, openCount, createList, renameList, deleteList } = useStore()
  const [dialog, setDialog] = useState<'new' | 'rename' | 'delete' | null>(null)
  const [name, setName] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const act = useAction()

  const openDialog = (d: 'new' | 'rename' | 'delete') => {
    setName(d === 'rename' ? active?.name ?? '' : '')
    setFieldError(null)
    act.clear()
    setDialog(d)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const c = checkListName(name)
    setFieldError(c.error ?? null)
    if (!c.ok) return
    if (dialog === 'new') {
      const l = await act.run(() => createList(c.value))
      if (l) { setDialog(null); onCreated(l) }
    } else if (dialog === 'rename' && active) {
      const ok = await act.run(async () => { await renameList(active.id, c.value); return true })
      if (ok) setDialog(null)
    }
  }

  const confirmDelete = async () => {
    if (!active) return
    const ok = await act.run(async () => { await deleteList(active.id); return true })
    if (ok) { setDialog(null); onDeleted() }
  }

  const totalOpen = tasks.filter((t) => !t.is_completed).length

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
      <nav aria-label="Lists" className="flex flex-wrap items-center gap-2">
        <Link to="/app/tasks" className={pill(!active)} aria-current={!active ? 'page' : undefined}>
          All lists<span className="tnum text-[12px] opacity-75" aria-label={`${totalOpen} unfinished`}>{totalOpen}</span>
        </Link>
        {lists.map((l) => (
          <Link key={l.id} to={`/app/tasks/${l.id}`} className={pill(active?.id === l.id)} aria-current={active?.id === l.id ? 'page' : undefined}>
            {l.name}<span className="tnum text-[12px] opacity-75" aria-label={`${openCount(l.id)} unfinished`}>{openCount(l.id)}</span>
          </Link>
        ))}
        <button onClick={() => openDialog('new')} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-accent transition-colors duration-150 ease-calm hover:bg-accent/12">
          <Plus size={14} strokeWidth={1.75} aria-hidden="true" />New list
        </button>
      </nav>

      {active && (
        <div className="ml-auto flex items-center gap-1">
          <button onClick={() => openDialog('rename')} className="inline-flex h-9 items-center gap-1.5 rounded-control px-3 text-[13px] text-ink2 transition-colors duration-150 ease-calm hover:bg-raised hover:text-ink">
            <Pencil size={14} strokeWidth={1.5} aria-hidden="true" />Rename
          </button>
          <button onClick={() => openDialog('delete')} className="inline-flex h-9 items-center gap-1.5 rounded-control px-3 text-[13px] text-ink2 transition-colors duration-150 ease-calm hover:bg-danger/10 hover:text-danger">
            <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />Delete
          </button>
        </div>
      )}

      {(dialog === 'new' || dialog === 'rename') && (
        <form onSubmit={submit} noValidate>
          <Dialog title={dialog === 'new' ? 'New list' : 'Rename list'} onClose={() => setDialog(null)}
            footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button type="submit" disabled={act.busy}>{dialog === 'new' ? 'Create list' : 'Save'}</Button></>}>
            <Field label="List name" data-autofocus value={name} onChange={(e) => setName(e.target.value)} error={fieldError} placeholder="Groceries" />
            {act.error && <div className="mt-3"><Notice tone="error">{act.error}</Notice></div>}
          </Dialog>
        </form>
      )}
      {dialog === 'delete' && active && (
        <ConfirmDialog title={`Delete “${active.name}”?`} confirmLabel="Delete list" busy={act.busy} error={act.error}
          onClose={() => setDialog(null)} onConfirm={confirmDelete}
          body={<>This also deletes its {tasks.filter((t) => t.list_id === active.id).length} tasks. This cannot be undone.</>} />
      )}
    </div>
  )
}
