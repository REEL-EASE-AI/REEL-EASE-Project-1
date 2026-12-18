import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { AtSign, CalendarDays, Camera, LoaderCircle, Mail, Palette, Pencil, Phone } from 'lucide-react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { Avatar } from '../../components/ui/Avatar'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { Field } from '../../components/ui/Field'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { AVATAR_ACCEPT, fileToAvatar } from '../../lib/avatarImage'
import { checkPhone, checkUsername } from '../../lib/validation'
import { ChangeEmail } from './ChangeEmail'
import { CoverPicker } from './CoverPicker'
import { coverById } from './covers'

const NAME_MAX = 80
const PROVIDER_NAMES: Record<string, string> = { google: 'Google', github: 'GitHub', discord: 'Discord' }

/** Personal information: the cover, the picture, the name, username, email address and phone number, and a way to change them. */
export function ProfileHeader() {
  const { user, changeEmail } = useAuth()
  const { settings, saveSettings } = useStore()
  const outside = user?.provider && user.provider !== 'email' ? (PROVIDER_NAMES[user.provider] ?? user.provider) : null
  const [editing, setEditing] = useState(false)
  const [choosingCover, setChoosingCover] = useState(false)
  const closeCover = useCallback(() => setChoosingCover(false), [])
  const cover = coverById(settings.cover_style)
  const savedName = settings.display_name ?? ''
  const shownName = savedName || user?.email.split('@')[0] || 'You'
  const [name, setName] = useState(savedName)
  const [username, setUsername] = useState(settings.username ?? '')
  const [phone, setPhone] = useState(settings.phone ?? '')
  const [errors, setErrors] = useState<{ username?: string; phone?: string }>({})
  const [changingEmail, setChangingEmail] = useState(false)
  const [emailNote, setEmailNote] = useState<string | null>(null)
  const save = useAction()
  useEffect(() => setName(savedName), [savedName])

  // The picture is saved the moment it is chosen and stays until the user picks another one.
  const photo = useAction()
  const picker = useRef<HTMLInputElement>(null)
  const savedPhoto = settings.avatar_url ?? null
  const closeEditing = useCallback(() => setEditing(false), [])

  const [photoNote, setPhotoNote] = useState<string | null>(null)
  useEffect(() => {
    if (!photoNote) return
    const t = setTimeout(() => setPhotoNote(null), 4000)
    return () => clearTimeout(t)
  }, [photoNote])

  const onPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // lets the same file be chosen again later
    if (!file) return
    setPhotoNote(null)
    const ok = await photo.run(async () => { await saveSettings({ avatar_url: await fileToAvatar(file) }); return true })
    if (ok) setPhotoNote('Profile picture updated')
  }

  const since = user?.created_at ? new Date(user.created_at).toLocaleDateString([], { month: 'long', year: 'numeric' }) : null
  const removePhoto = async () => {
    setPhotoNote(null)
    const ok = await photo.run(async () => { await saveSettings({ avatar_url: null }); return true })
    if (ok) setPhotoNote('Profile picture removed')
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const u = checkUsername(username)
    const p = checkPhone(phone)
    setErrors({ username: u.error, phone: p.error })
    if (!u.ok || !p.ok) return
    const ok = await save.run(async () => { await saveSettings({ display_name: name.trim() || null, username: u.value || null, phone: p.value || null }); return true })
    if (ok) setEditing(false)
  }

  return (
    <section aria-label="Personal information" className="card overflow-hidden">
      {/* Cover: one of seven templates the user picks. Gradients get soft shapes, solid colours stay plain. */}
      <div className="relative">
        <div aria-hidden="true" className="relative h-[120px] overflow-hidden sm:h-[148px]" style={{ background: cover.background }}>
          {cover.kind === 'gradient' && (
            <svg viewBox="0 0 600 150" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
              <circle cx="120" cy="190" r="170" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="2" />
              <circle cx="120" cy="190" r="120" fill="#fff" fillOpacity="0.14" />
              <path d="M470 0 C520 30 560 20 600 70 L600 0 Z" fill="#fff" fillOpacity="0.25" />
              <path d="M520 0 C540 40 580 50 600 110 L600 0 Z" fill="#8a5a3c" fillOpacity="0.1" />
            </svg>
          )}
          <div className="absolute inset-0 hidden bg-card dark:block" style={{ opacity: cover.darkDim }} />
        </div>
        <button type="button" onClick={() => setChoosingCover(true)}
          className="absolute right-3 top-3 inline-flex h-8 items-center gap-1.5 rounded-control bg-white/85 px-3 text-[13px] font-medium text-slate-800 shadow-sm backdrop-blur transition-colors duration-150 ease-calm hover:bg-white dark:bg-black/45 dark:text-white dark:hover:bg-black/60 sm:right-4 sm:top-4">
          <Palette size={14} strokeWidth={1.75} aria-hidden="true" />Change cover
        </button>
      </div>

      <div className="px-5 pb-5 sm:px-7">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="flex min-w-0 items-start gap-4">
            {/* The avatar overlaps the cover; the name and email sit fully below it. */}
            <span className="relative z-10 -mt-12 shrink-0 rounded-full ring-4 ring-card sm:-mt-14">
              <Avatar name={shownName} size={96} src={savedPhoto} />
              <button type="button" onClick={() => picker.current?.click()} disabled={photo.busy}
                aria-label={savedPhoto ? 'Change profile picture' : 'Add profile picture'}
                className="absolute bottom-0 right-0 grid h-8 w-8 place-items-center rounded-full border-2 border-card bg-accent text-white shadow-sm transition-colors duration-150 ease-calm hover:bg-accent-hover disabled:opacity-60">
                {photo.busy ? <LoaderCircle size={14} strokeWidth={2} aria-hidden="true" className="animate-spin" /> : <Camera size={14} strokeWidth={1.75} aria-hidden="true" />}
              </button>
            </span>
            <div className="min-w-0 pt-3">
              <h1 className="break-words text-[20px] font-semibold leading-7">{shownName}</h1>
              {settings.username && <p className="inline-flex items-center gap-1 text-[13px] text-ink2"><AtSign size={13} strokeWidth={1.5} aria-hidden="true" />{settings.username}</p>}
              <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink2">
                <span className="inline-flex min-w-0 items-center gap-1.5"><Mail size={14} strokeWidth={1.5} aria-hidden="true" className="shrink-0" /><span className="truncate">{user?.email}</span></span>
                {settings.phone && <span className="inline-flex items-center gap-1.5"><Phone size={14} strokeWidth={1.5} aria-hidden="true" />{settings.phone}</span>}
                {since && <span className="inline-flex items-center gap-1.5"><CalendarDays size={14} strokeWidth={1.5} aria-hidden="true" />Member since {since}</span>}
              </p>
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={() => { setName(savedName); setUsername(settings.username ?? ''); setPhone(settings.phone ?? ''); setErrors({}); save.clear(); photo.clear(); setEmailNote(null); setEditing(true) }} className="mt-3">
            <Pencil size={14} strokeWidth={1.5} aria-hidden="true" />Edit profile
          </Button>
        </div>
        <input ref={picker} type="file" accept={AVATAR_ACCEPT} onChange={(e) => void onPick(e)} className="hidden" aria-label="Choose a profile picture" tabIndex={-1} />
        {photo.error && <div className="mt-3"><Notice tone="error">{photo.error}</Notice></div>}
        {photoNote && <p role="status" className="mt-3 text-[13px] text-accent">{photoNote}</p>}
        {emailNote && <p role="status" className="mt-3 text-[13px] text-accent">{emailNote}</p>}
      </div>

      {choosingCover && <CoverPicker onClose={closeCover} />}

      {changingEmail && (
        <ChangeEmail current={user?.email ?? ''} change={changeEmail} onClose={() => setChangingEmail(false)}
          onDone={(result, email) => {
            setChangingEmail(false)
            setEmailNote(result === 'pending' ? `We sent a link to ${email}. Your email changes when you open it.` : `Your email is now ${email}`)
          }} />
      )}

      {editing && (
        <form onSubmit={submit} noValidate>
          <Dialog title="Edit profile" onClose={closeEditing}
            footer={<><Button variant="secondary" onClick={closeEditing}>Cancel</Button><Button type="submit" disabled={save.busy}>Save changes</Button></>}>
            <div className="space-y-4">
              {savedPhoto && (
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-3"><Avatar name={shownName} size={40} src={savedPhoto} /><span className="text-[14px]">Profile picture</span></span>
                  <Button variant="ghost" size="sm" onClick={() => void removePhoto()} disabled={photo.busy}>Remove picture</Button>
                </div>
              )}
              <Field label="Full name" data-autofocus value={name} maxLength={NAME_MAX} placeholder={user?.email.split('@')[0]}
                onChange={(e) => setName(e.target.value)} hint="Shown in the sidebar and used by ORA. Leave it empty to use the first part of your email." />
              <Field label="Username" value={username} maxLength={20} error={errors.username} placeholder="Choose one"
                onChange={(e) => setUsername(e.target.value)} hint="Letters, numbers and underscores, 3 to 20. Each username belongs to one account." />
              <div>
                <Field label="Email address" value={user?.email ?? ''} readOnly className="text-ink2"
                  hint={outside ? `You sign in with ${outside}, so ${outside} holds your email address.` : 'This is how you log in, and where codes and links are sent.'} />
                {!outside && <Button variant="secondary" size="sm" className="mt-2" onClick={() => { setEditing(false); setChangingEmail(true) }}>Change email</Button>}
              </div>
              <Field label="Phone number" value={phone} maxLength={30} inputMode="tel" error={errors.phone} placeholder="Add a number"
                onChange={(e) => setPhone(e.target.value)} hint="Kept as you wrote it. It is not verified, and TaskFlow sends nothing to it." />
              {save.error && <Notice tone="error">{save.error}</Notice>}
            </div>
          </Dialog>
        </form>
      )}
    </section>
  )
}
