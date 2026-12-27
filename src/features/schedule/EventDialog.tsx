import { useState, type FormEvent } from 'react'
import { CircleStop } from '../../components/ui/PixelIcons'
import { Button } from '../../components/ui/Button'
import { DateTimeField } from '../../components/ui/DateTimeField'
import { Dialog } from '../../components/ui/Dialog'
import { Field } from '../../components/ui/Field'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { fromLocalInput, toLocalInput } from '../../lib/dates'
import { isRunning } from '../../lib/running'
import { VENUE_MAX } from '../../lib/validation'
import type { NewScheduleInput, ScheduleItem } from '../../types'

/**
 * An event on the calendar. With no `item` it adds one (nothing appears on the calendar unless the user adds it); with an `item` it is that
 * event's details: the title, the kind, the day and the times, and where it is, all of them open to change, and the event can be ended: where
 * it is when it is on now, and by taking it off the calendar when it is not.
 */
export function EventDialog({ item, defaultStart, onClose, onSave, onDelete, onEnd }: {
  item?: ScheduleItem
  defaultStart?: Date
  onClose: () => void
  onSave: (i: NewScheduleInput) => Promise<unknown>
  onDelete?: () => Promise<unknown>
  /** Ends the event now. Offered only while the event is on. */
  onEnd?: () => Promise<unknown>
}) {
  const first = defaultStart ?? new Date()
  const [title, setTitle] = useState(item?.title ?? '')
  const [kind, setKind] = useState<'appointment' | 'block'>(item?.kind ?? 'appointment')
  const [start, setStart] = useState(toLocalInput(item?.starts_at ?? first.toISOString()))
  const [end, setEnd] = useState(toLocalInput(item?.ends_at ?? new Date(first.getTime() + 3_600_000).toISOString()))
  const [venue, setVenue] = useState(item?.venue ?? '')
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
    if (venue.trim().length > VENUE_MAX) return setErr(`The venue can be up to ${VENUE_MAX} characters`)
    setErr(null)
    const ok = await act.run(async () => {
      await onSave({ title: title.trim(), kind, starts_at: s, ends_at: en, venue: venue.trim() || null, ...(item ? {} : { source: 'user' as const }) })
      return true
    })
    if (ok) onClose()
  }

  const endNow = async () => {
    const ok = await act.run(async () => { await onEnd!(); return true })
    if (ok) onClose()
  }

  const running = Boolean(item && onEnd && isRunning(item, Date.now()))

  const remove = async () => {
    const ok = await act.run(async () => { await onDelete!(); return true })
    if (ok) onClose()
  }

  return (
    <form onSubmit={submit} noValidate>
      <Dialog title={item ? 'Event details' : 'Add event'} onClose={onClose}
        footer={<>
          {item && (running || onDelete) && (
            <div className="mr-auto">
              {/* One button: an event that is on now is ended where it is and stays on the calendar; one that is not on now is taken off it. */}
              <Button variant={running ? 'secondary' : 'danger'} disabled={act.busy} onClick={() => void (running ? endNow() : remove())}><CircleStop size={14} strokeWidth={1.5} aria-hidden="true" />End</Button>
            </div>
          )}
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={act.busy}>{item ? 'Save' : 'Add event'}</Button>
        </>}>
        <div className="space-y-3">
          {/* Adding puts the cursor in the title. Opening an event that is there already does not, so a phone's keyboard does not jump up. */}
          <Field label="Title" data-autofocus={item ? undefined : true} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Dentist" />
          <div>
            <label htmlFor="ev-kind" className="label block">Type</label>
            <select id="ev-kind" value={kind} onChange={(e) => setKind(e.target.value as 'appointment' | 'block')}
              className="mt-1.5 h-10 w-full rounded-control border border-line bg-card px-3 text-[14px]">
              <option value="appointment">Appointment</option>
              <option value="block">Time block</option>
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <DateTimeField label="Starts" value={start} onChange={changeStart} />
            <DateTimeField label="Ends" value={end} onChange={setEnd} />
          </div>
          <Field label="Venue" value={venue} onChange={(e) => setVenue(e.target.value)} maxLength={VENUE_MAX + 50} placeholder="Where is it? (optional)" />
          {(err || act.error) && <Notice tone="error">{err ?? act.error}</Notice>}
        </div>
      </Dialog>
    </form>
  )
}
