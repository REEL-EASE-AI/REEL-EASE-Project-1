import { useEffect, useState, type FormEvent } from 'react'
import { CalendarDays, Mail, Pencil } from 'lucide-react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { Avatar } from '../../components/ui/Avatar'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { Field } from '../../components/ui/Field'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'

const NAME_MAX = 80

/** Cover, avatar, name and a row of numbers taken from the user's own tasks. */
export function ProfileHeader() {
  const { user } = useAuth()
  const { settings, saveSettings, tasks, lists } = useStore()
  const [editing, setEditing] = useState(false)
  const savedName = settings.display_name ?? ''
  const shownName = savedName || user?.email.split('@')[0] || 'You'
  const [name, setName] = useState(savedName)
  const save = useAction()
  useEffect(() => setName(savedName), [savedName])

  const done = tasks.filter((t) => t.is_completed).length
  const rate = tasks.length ? Math.round((done / tasks.length) * 100) : 0
  const since = user?.created_at ? new Date(user.created_at).toLocaleDateString([], { month: 'long', year: 'numeric' }) : null
  const stats: Array<[string, string | number]> = [
    ['Lists', lists.length],
    ['Open tasks', tasks.length - done],
    ['Completed tasks', done],
    ['Completion rate', `${rate}%`],
  ]

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const ok = await save.run(async () => { await saveSettings({ display_name: name.trim() || null }); return true })
    if (ok) setEditing(false)
  }

  return (
    <section aria-label="Your profile" className="card overflow-hidden">
      {/* Cover */}
      <div aria-hidden="true" className="relative h-[120px] sm:h-[148px]"
        style={{ background: 'radial-gradient(90% 140% at 88% 0%, #f6b58a 0%, rgba(246,181,138,0) 58%), radial-gradient(80% 130% at 8% 100%, #9fb9f6 0%, rgba(159,185,246,0) 62%), linear-gradient(110deg, #cddcf8 0%, #f6e3d6 100%)' }}>
        <svg viewBox="0 0 600 150" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          <circle cx="120" cy="190" r="170" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="2" />
          <circle cx="120" cy="190" r="120" fill="#fff" fillOpacity="0.14" />
          <path d="M470 0 C520 30 560 20 600 70 L600 0 Z" fill="#fff" fillOpacity="0.25" />
          <path d="M520 0 C540 40 580 50 600 110 L600 0 Z" fill="#8a5a3c" fillOpacity="0.1" />
        </svg>
        <div className="absolute inset-0 hidden bg-card/55 dark:block" />
      </div>

      <div className="px-5 pb-5 sm:px-7">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="flex min-w-0 items-start gap-4">
            {/* The avatar overlaps the cover; the name and email sit fully below it. */}
            <span className="relative z-10 -mt-12 shrink-0 rounded-full ring-4 ring-card sm:-mt-14"><Avatar name={shownName} size={96} /></span>
            <div className="min-w-0 pt-3">
              <h1 className="break-words text-[20px] font-semibold leading-7">{shownName}</h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink2">
                <span className="inline-flex min-w-0 items-center gap-1.5"><Mail size={14} strokeWidth={1.5} aria-hidden="true" className="shrink-0" /><span className="truncate">{user?.email}</span></span>
                {since && <span className="inline-flex items-center gap-1.5"><CalendarDays size={14} strokeWidth={1.5} aria-hidden="true" />Member since {since}</span>}
              </p>
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={() => { setName(savedName); save.clear(); setEditing(true) }} className="mt-3">
            <Pencil size={14} strokeWidth={1.5} aria-hidden="true" />Edit profile
          </Button>
        </div>
      </div>

      <dl aria-label="Your work so far" className="grid grid-cols-2 border-t border-line sm:grid-cols-4">
        {stats.map(([label, value], i) => (
          <div key={label} className={`px-5 py-5 text-center sm:py-6 ${i % 2 === 1 ? 'border-l border-line' : ''} ${i > 0 ? 'sm:border-l sm:border-line' : ''} ${i >= 2 ? 'border-t border-line sm:border-t-0' : ''}`}>
            <dd className="tnum text-[24px] font-semibold leading-8">{value}</dd>
            <dt className="mt-0.5 text-[13px] text-ink2">{label}</dt>
          </div>
        ))}
      </dl>

      {editing && (
        <form onSubmit={submit} noValidate>
          <Dialog title="Edit profile" onClose={() => setEditing(false)}
            footer={<><Button variant="secondary" onClick={() => setEditing(false)}>Cancel</Button><Button type="submit" disabled={save.busy}>Save changes</Button></>}>
            <div className="space-y-4">
              <Field label="Display name" data-autofocus value={name} maxLength={NAME_MAX} placeholder={user?.email.split('@')[0]}
                onChange={(e) => setName(e.target.value)} hint="Shown in the sidebar and used by the assistant. Leave it empty to use the first part of your email." />
              <Field label="Email" value={user?.email ?? ''} readOnly className="text-ink2" hint="This is how you sign in, so it cannot be changed here." />
              {save.error && <Notice tone="error">{save.error}</Notice>}
            </div>
          </Dialog>
        </form>
      )}
    </section>
  )
}
