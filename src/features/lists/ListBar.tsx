import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog, Dialog } from '../../components/ui/Dialog'
import { Field } from '../../components/ui/Field'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { cn } from '../../lib/cn'
import { checkListName } from '../../lib/validation'
import { NewTaskDialog } from '../tasks/NewTaskDialog'
import { recordCancelled } from '../tasks/taskLog'
import { ListMenu } from './ListMenu'
import type { TaskList } from '../../types'

const pill = (active: boolean) => cn(
  'inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-[13px] transition-colors duration-150 ease-calm',
  active ? 'border-accent bg-accent/12 font-semibold text-accent' : 'border-line text-ink2 hover:bg-raised hover:text-ink',
)

/** List filter row for the tasks table: All, each list with its open count, and list management. */
export function ListBar({ active, onDeleted }: {
  active: TaskList | null
  onDeleted: () => void
}) {
  const { lists, tasks, openCount, renameList, deleteList } = useStore()
  const { user } = useAuth()
  const [dialog, setDialog] = useState<'rename' | 'delete' | null>(null)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const act = useAction()

  const openDialog = (d: 'rename' | 'delete') => {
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
    if (dialog === 'rename' && active) {
      const ok = await act.run(async () => { await renameList(active.id, c.value); return true })
      if (ok) setDialog(null)
    }
  }

  const confirmDelete = async () => {
    if (!active) return
    const going = tasks.filter((t) => t.list_id === active.id) // deleted with the list: those not done are cancelled
    const ok = await act.run(async () => { await deleteList(active.id); return true })
    if (ok) { if (user) recordCancelled(user.id, going); setDialog(null); onDeleted() }
  }

  const totalOpen = tasks.filter((t) => !t.is_completed).length

  // On a phone the lists are one row that slides sideways when there are more than fit: the list that is open is brought into view.
  const row = useRef<HTMLElement>(null)
  useEffect(() => {
    const nav = row.current
    const here = nav?.querySelector<HTMLElement>('[aria-current="page"]')
    if (nav && here) nav.scrollLeft = here.offsetLeft - (nav.clientWidth - here.offsetWidth) / 2
  }, [active?.id, lists.length])

  return (
    <div className="flex flex-nowrap items-center gap-2 border-b border-line px-4 py-3 sm:flex-wrap sm:px-5">
      <nav ref={row} aria-label="Lists" className="no-scrollbar relative flex min-w-0 flex-1 items-center gap-2 overflow-x-auto sm:flex-initial sm:flex-wrap sm:overflow-visible">
        <Link to="/app/tasks" className={pill(!active)} aria-current={!active ? 'page' : undefined}>
          All lists<span className="tnum text-[12px] opacity-75" aria-label={`${totalOpen} unfinished`}>{totalOpen}</span>
        </Link>
        {lists.map((l) => (
          <Link key={l.id} to={`/app/tasks/${l.id}`} className={pill(active?.id === l.id)} aria-current={active?.id === l.id ? 'page' : undefined}>
            <span className="max-w-[7rem] truncate sm:max-w-none">{l.name}</span><span className="tnum text-[12px] opacity-75" aria-label={`${openCount(l.id)} unfinished`}>{openCount(l.id)}</span>
          </Link>
        ))}
      </nav>

      {/* The three dots: add a task under the open list, rename it, delete it. On a phone they are pinned at the right while the lists slide; on a wide screen they follow the lists. */}
      {lists.length > 0 && <ListMenu canEdit={!!active} onAdd={() => setAdding(true)} onRename={() => openDialog('rename')} onDelete={() => openDialog('delete')} />}

      {adding && <NewTaskDialog defaultListId={active?.id} due="none" onClose={() => setAdding(false)} />}
      {dialog === 'rename' && (
        <form onSubmit={submit} noValidate>
          <Dialog title="Rename list" onClose={() => setDialog(null)}
            footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button type="submit" disabled={act.busy}>Save</Button></>}>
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
