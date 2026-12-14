import { useState, type FormEvent } from 'react'
import { Bell, Trash2 } from 'lucide-react'
import { useStore } from '../../app/DataProvider'
import { Button } from '../../components/ui/Button'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { formatDue, fromLocalInput, toLocalInput } from '../../lib/dates'

export function RemindersPanel() {
  const { reminders, createReminder, updateReminder, deleteReminder } = useStore()
  const [title, setTitle] = useState('')
  const [when, setWhen] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const act = useAction()
  const pending = reminders.filter((r) => r.status === 'pending').sort((a, b) => a.remind_at.localeCompare(b.remind_at))
  const past = reminders.filter((r) => r.status === 'sent').slice(-3)

  const add = async (e: FormEvent) => {
    e.preventDefault()
    const iso = fromLocalInput(when)
    if (!title.trim()) return setFormError('Enter what to be reminded about')
    if (!iso) return setFormError('Choose a date and time')
    setFormError(null)
    const r = await act.run(() => createReminder({ title: title.trim(), remind_at: iso }))
    if (r) { setTitle(''); setWhen('') }
  }

  return (
    <section aria-label="Reminders" className="card p-4 sm:p-5">
      <h2 className="text-[13px] text-ink2">Reminders</h2>
      <ul className="ruled mt-2">
        {pending.map((r) => (
          <li key={r.id} className="flex items-center gap-2 py-2.5">
            <Bell size={14} strokeWidth={1.5} className="shrink-0 text-ink3" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px]">{r.title}</span>
              <input aria-label={`Change time for ${r.title}`} type="datetime-local" defaultValue={toLocalInput(r.remind_at)}
                onBlur={(e) => { const iso = fromLocalInput(e.target.value); if (iso && iso !== r.remind_at) void act.run(() => updateReminder(r.id, { remind_at: iso })) }}
                className="meta mt-0.5 h-7 w-full max-w-[200px] rounded-control border border-transparent bg-transparent px-0 hover:border-line" />
            </span>
            <button aria-label={`Cancel reminder ${r.title}`} onClick={() => void act.run(() => deleteReminder(r.id))}
              className="grid h-8 w-8 place-items-center rounded-control text-ink3 hover:bg-raised hover:text-danger"><Trash2 size={14} strokeWidth={1.5} /></button>
          </li>
        ))}
        {pending.length === 0 && <li className="py-3 text-[14px] text-ink2">No upcoming reminders.</li>}
      </ul>
      {past.length > 0 && <p className="meta mt-1">Last sent: {past.map((r) => `${r.title} (${formatDue(r.remind_at)})`).join('; ')}</p>}

      <form onSubmit={add} noValidate className="mt-3 space-y-2 border-t border-line pt-3">
        <label htmlFor="rem-title" className="sr-only">Reminder</label>
        <input id="rem-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Remind me about" maxLength={200}
          className="h-10 w-full rounded-control border border-line bg-card px-3 text-[14px] placeholder:text-ink3" />
        <label htmlFor="rem-when" className="sr-only">When</label>
        <input id="rem-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="h-10 w-full rounded-control border border-line bg-card px-3 text-[14px]" />
        {(formError || act.error) && <Notice tone="error">{formError ?? act.error}</Notice>}
        <Button type="submit" variant="secondary" size="sm" className="w-full" disabled={act.busy}>Add reminder</Button>
      </form>
      <p className="meta mt-3">Delivered as browser notifications while TaskFlow is open. Turn them on in Settings.</p>
    </section>
  )
}
