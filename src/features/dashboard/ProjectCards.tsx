import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, MoreHorizontal, Pencil, Plus, Trash2 } from '../../components/ui/PixelIcons'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog, Dialog } from '../../components/ui/Dialog'
import { Field } from '../../components/ui/Field'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { cn } from '../../lib/cn'
import { formatDay } from '../../lib/dates'
import { checkListName } from '../../lib/validation'
import { recordDeletions } from '../tasks/taskLog'
import type { TaskList } from '../../types'

// The card colours come from the gradient ring round the assistant button, minus its brightest colours (yellow and the
// pale cyan), which glared on a card. What is left is four: indigo, purple, pink and cyan, in that order, so the first
// lists are the deep ones. The pink and the cyan are light enough to need dark text rather than white; `light` says
// which, and sets the progress bar, the soft waves and the menu button to match.
interface Skin { bg: string; light: boolean }
const SKINS: Skin[] = [
  { bg: 'bg-[#5b4df0]', light: false },
  { bg: 'bg-[#b14bf4]', light: false },
  { bg: 'bg-[#ff5d8f]', light: true },
  { bg: 'bg-[#22d3ee]', light: true },
]
const INK = '#14161f'

export function ProjectCards() {
  const { lists, tasks, createList } = useStore()
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const act = useAction()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const c = checkListName(name)
    setErr(c.error ?? null)
    if (!c.ok) return
    const l = await act.run(() => createList(c.value))
    if (l) { setAdding(false); setName('') }
  }

  return (
    <section aria-label="Lists">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="text-[20px] font-semibold leading-7">Lists</h2>
        </div>
        <button onClick={() => { setAdding(true); act.clear() }}
          className="inline-flex h-10 items-center gap-2 rounded-control bg-accent/12 px-4 text-[14px] font-semibold text-accent transition-colors duration-150 ease-calm hover:bg-accent/20">
          <Plus size={16} strokeWidth={1.75} aria-hidden="true" />Add
        </button>
      </div>

      {lists.length === 0 ? (
        <p className="mt-4 rounded-card border border-dashed border-line px-5 py-8 text-center text-ink2">No lists yet. Use Add to create your first one.</p>
      ) : (
        <ul className="mt-4 grid grid-cols-1 gap-4 pb-6 pt-1 min-[480px]:grid-cols-2 xl:grid-cols-3">
          {lists.map((l, i) => {
            const skin = SKINS[i % SKINS.length]
            const mine = tasks.filter((t) => t.list_id === l.id)
            const done = mine.filter((t) => t.is_completed).length
            const pct = mine.length ? Math.round((done / mine.length) * 100) : 0
            const next = mine.filter((t) => !t.is_completed && t.due_at).sort((a, b) => a.due_at!.localeCompare(b.due_at!))[0]
            return (
              <li key={l.id} className="relative min-w-0">
                <Link to={`/app/tasks/${l.id}`} aria-label={`${l.name}, ${pct}% done`}
                  className={cn('relative block h-[172px] overflow-hidden rounded-card p-5 transition-transform duration-150 ease-calm active:scale-[0.98]', skin.bg, skin.light ? 'text-[#14161f]' : 'text-white')}>
                  <svg aria-hidden="true" viewBox="0 0 232 172" className="pointer-events-none absolute inset-0 h-full w-full" preserveAspectRatio="none">
                    <path d="M0 62 C70 20 120 120 232 52 L232 0 L0 0 Z" fill="#fff" fillOpacity={skin.light ? 0.3 : 0.07} />
                    <path d="M0 120 C80 80 140 170 232 110 L232 172 L0 172 Z" fill="#fff" fillOpacity={skin.light ? 0.2 : 0.05} />
                  </svg>
                  <div className="relative flex items-start justify-between gap-2">
                    <h3 className="line-clamp-2 pr-8 text-[17px] font-semibold leading-6">{l.name}</h3>
                  </div>
                  <div className="relative mt-4">
                    <div className="flex justify-between text-[12px] opacity-90"><span>Progress</span><span className="tnum">{pct}%</span></div>
                    <div className="mt-1.5 grid grid-cols-5 gap-1" aria-hidden="true">
                      {[0, 1, 2, 3, 4].map((s) => {
                        const fill = Math.min(1, Math.max(0, pct / 20 - s))
                        return <span key={s} className="h-1 overflow-hidden rounded-full" style={{ background: skin.light ? 'rgba(20,22,31,0.2)' : 'rgba(255,255,255,0.35)' }}><span className="block h-full rounded-full" style={{ width: `${fill * 100}%`, background: skin.light ? INK : '#fff' }} /></span>
                      })}
                    </div>
                  </div>
                  <div className="relative mt-5 flex items-center justify-between text-[12px]">
                    <span className="tnum opacity-90">{mine.length - done} {mine.length - done === 1 ? 'Activity' : 'Activities'}</span>
                    <span className="inline-flex items-center gap-1.5 opacity-90"><CalendarDays size={14} strokeWidth={1.5} aria-hidden="true" />{next ? formatDay(next.due_at!) : 'No due date'}</span>
                  </div>
                </Link>
                <ListMenu list={l} light={skin.light} />
              </li>
            )
          })}
        </ul>
      )}

      {adding && (
        <form onSubmit={submit} noValidate>
          <Dialog title="New list" onClose={() => setAdding(false)}
            footer={<><Button variant="secondary" onClick={() => setAdding(false)}>Cancel</Button><Button type="submit" disabled={act.busy}>Create list</Button></>}>
            <Field label="List name" data-autofocus value={name} onChange={(e) => setName(e.target.value)} error={err} placeholder="Groceries" />
            {act.error && <div className="mt-3"><Notice tone="error">{act.error}</Notice></div>}
          </Dialog>
        </form>
      )}
    </section>
  )
}

/** Three-dot menu on a list card: rename or delete. Sits beside the card link, not inside it. */
function ListMenu({ list, light }: { list: TaskList; light: boolean }) {
  const { tasks, renameList, deleteList } = useStore()
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [name, setName] = useState(list.name)
  const [err, setErr] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const rename = useAction()
  const del = useAction()

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  const submitRename = async (e: FormEvent) => {
    e.preventDefault()
    const c = checkListName(name)
    setErr(c.error ?? null)
    if (!c.ok) return
    const ok = await rename.run(async () => { await renameList(list.id, c.value); return true })
    if (ok) setRenaming(false)
  }

  const count = tasks.filter((t) => t.list_id === list.id).length

  return (
    <div ref={box} className="absolute right-3 top-3">
      <button aria-label={`Options for ${list.name}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className={cn('relative z-10 grid h-8 w-8 place-items-center rounded-full transition-colors duration-150 ease-calm', light ? 'text-[#14161f]/90 hover:bg-black/10' : 'text-white/90 hover:bg-white/20')}>
        <MoreHorizontal size={18} strokeWidth={1.5} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-9 z-10 w-40 animate-rise rounded-card border border-line bg-card p-1.5 text-ink shadow-float">
          <button role="menuitem" onClick={() => { setOpen(false); setName(list.name); setErr(null); rename.clear(); setRenaming(true) }}
            className="flex h-10 w-full items-center gap-3 rounded-control px-3 text-[14px] hover:bg-raised"><Pencil size={16} strokeWidth={1.5} aria-hidden="true" />Edit</button>
          <button role="menuitem" onClick={() => { setOpen(false); del.clear(); setDeleting(true) }}
            className="flex h-10 w-full items-center gap-3 rounded-control px-3 text-[14px] text-danger hover:bg-danger/10"><Trash2 size={16} strokeWidth={1.5} aria-hidden="true" />Delete</button>
        </div>
      )}

      {renaming && (
        <form onSubmit={submitRename} noValidate>
          <Dialog title="Edit list" onClose={() => setRenaming(false)}
            footer={<><Button variant="secondary" onClick={() => setRenaming(false)}>Cancel</Button><Button type="submit" disabled={rename.busy}>Save</Button></>}>
            <Field label="List name" data-autofocus value={name} onChange={(e) => setName(e.target.value)} error={err} />
            {rename.error && <div className="mt-3"><Notice tone="error">{rename.error}</Notice></div>}
          </Dialog>
        </form>
      )}
      {deleting && (
        <ConfirmDialog title={`Delete “${list.name}”?`} confirmLabel="Delete list" busy={del.busy} error={del.error}
          body={<>This also deletes its {count} {count === 1 ? 'task' : 'tasks'}. This cannot be undone.</>}
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            const going = tasks.filter((t) => t.list_id === list.id) // deleted with the list, so they count as deleted
            const ok = await del.run(async () => { await deleteList(list.id); return true })
            if (ok) { if (user) recordDeletions(user.id, going); setDeleting(false) }
          }} />
      )}
    </div>
  )
}
