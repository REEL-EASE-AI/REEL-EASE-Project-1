import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { Field } from '../../components/ui/Field'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { fromLocalInput, toLocalInput } from '../../lib/dates'
import type { NewScheduleInput } from '../../types'

/** Add an event to the calendar. Nothing appears on the calendar unless the user adds it. */
export function EventDialog({ defaultStart, onClose, onSave }: {
  defaultStart: Date
  onClose: () => void
  onSave: (i: NewScheduleInput) => Promise<unknown>
}) {
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<'appointment' | 'block'>('appointment')
  const [start, setStart] = useState(toLocalInput(defaultStart.toISOString()))
  const [end, setEnd] = useState(toLocalInput(new Date(defaultStart.getTime() + 3_600_000).toISOString()))
  const [err, setErr] = useState<string | null>(null)
  const act = useAction()

  const changeStart = (v: string) => {
    setStart(v)
    const s = fromLocalInput(v)
    const e = fromLocalInput(end)
    if (s && (!e || new Date(e) <= new Date(s))) setEnd(toLocalInput(new Date(new Date(s).getTime() + 3_600_000).toISOString()))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const s = fromLocalInput(start)
    const en = fromLocalInput(end)
    if (!title.trim()) return setErr('Enter a title')
    if (!s || !en) return setErr('Choose a start and end time')
    if (new Date(en) <= new Date(s)) return setErr('The end time must be after the start')
    setErr(null)
    const ok = await act.run(async () => { await onSave({ title: title.trim(), kind, starts_at: s, ends_at: en, source: 'user' }); return true })
    if (ok) onClose()
  }

  return (
    <form onSubmit={submit} noValidate>
      <Dialog title="Add event" onClose={onClose}
        footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" disabled={act.busy}>Add event</Button></>}>
        <div className="space-y-3">
          <Field label="Title" data-autofocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Dentist" />
          <div>
            <label htmlFor="ev-kind" className="label block">Type</label>
            <select id="ev-kind" value={kind} onChange={(e) => setKind(e.target.value as 'appointment' | 'block')}
              className="mt-1.5 h-10 w-full rounded-control border border-line bg-card px-3 text-[14px]">
              <option value="appointment">Appointment</option>
              <option value="block">Time block</option>
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Starts" type="datetime-local" value={start} onChange={(e) => changeStart(e.target.value)} />
            <Field label="Ends" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
          </div>
          {(err || act.error) && <Notice tone="error">{err ?? act.error}</Notice>}
        </div>
      </Dialog>
    </form>
  )
}
