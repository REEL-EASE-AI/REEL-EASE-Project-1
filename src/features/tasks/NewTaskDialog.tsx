import { useRef, useState, type FormEvent } from 'react'
import { useStore } from '../../app/DataProvider'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { useAction } from '../../hooks/useAction'
import { fromLocalInput, nextFullHour, toLocalInput } from '../../lib/dates'
import { checkTaskText, TASK_TEXT_MAX } from '../../lib/validation'
import { checkReminderTime } from './taskReminder'

/**
 * Adds a task: its words, the list it goes under, when it is due and when to be reminded. The list is the one given (the list being looked at),
 * and can be changed. `due` says what the Due box starts with: the next full hour (the dashboard's New Task) or nothing at all.
 */
export function NewTaskDialog({ onClose, defaultListId, due: dueStart = 'next-hour' }: { onClose: () => void; defaultListId?: string; due?: 'next-hour' | 'none' }) {
  const { lists, createTask, createReminder } = useStore()
  const nextHour = nextFullHour()
  const [text, setText] = useState('')
  const [listId, setListId] = useState(lists.find((l) => l.id === defaultListId)?.id ?? lists[0]?.id ?? '')
  const [due, setDue] = useState(dueStart === 'none' ? '' : toLocalInput(nextHour.toISOString()))
  const [remind, setRemind] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const added = useRef<string | null>(null) // the task, once it exists: a retry after the reminder failed must not add it again
  const act = useAction()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const c = checkTaskText(text)
    if (!c.ok) return setErr(c.error ?? null)
    if (!listId) return setErr('Create a list first')
    const r = checkReminderTime(remind)
    if (!r.ok) return setErr(r.error)
    setErr(null)
    const ok = await act.run(async () => {
      if (!added.current) added.current = (await createTask({ list_id: listId, text: c.value, due_at: fromLocalInput(due) })).id
      if (r.iso) await createReminder({ title: c.value, remind_at: r.iso, task_id: added.current })
      return true
    })
    if (ok) onClose()
  }

  return (
    <form onSubmit={submit} noValidate>
      <Dialog title="New task" onClose={onClose} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" disabled={act.busy}>Add task</Button></>}>
        <div className="space-y-3">
          <div>
            <label htmlFor="nt-text" className="label block">Task</label>
            <input id="nt-text" data-autofocus value={text} maxLength={TASK_TEXT_MAX + 50} onChange={(e) => setText(e.target.value)} aria-invalid={!!err}
              className="mt-1.5 h-10 w-full rounded-control border border-line bg-card px-3 text-[14px]" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="nt-list" className="label block">List</label>
              <select id="nt-list" value={listId} onChange={(e) => setListId(e.target.value)} className="mt-1.5 h-10 w-full rounded-control border border-line bg-card px-3 text-[14px]">
                {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="nt-due" className="label block">Due</label>
              <input id="nt-due" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className="mt-1.5 h-10 w-full rounded-control border border-line bg-card px-3 text-[14px]" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="nt-remind" className="label block">Remind me</label>
              <input id="nt-remind" type="datetime-local" value={remind} onChange={(e) => setRemind(e.target.value)} className="mt-1.5 h-10 w-full rounded-control border border-line bg-card px-3 text-[14px]" />
            </div>
          </div>
          {(err || act.error) && <p role="alert" className="text-[13px] text-danger">{err ?? act.error}</p>}
        </div>
      </Dialog>
    </form>
  )
}
