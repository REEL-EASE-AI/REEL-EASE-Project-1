import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { AtSign, CalendarDays, Camera, LoaderCircle, Mail, Pencil, Phone, Share } from '../../components/ui/PixelIcons'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { Avatar } from '../../components/ui/Avatar'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { Field } from '../../components/ui/Field'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { useMedia } from '../../hooks/useMedia'
import { AVATAR_ACCEPT, fileToAvatar } from '../../lib/avatarImage'
import { composePhone, defaultCountry, formatPhone, samePhone, splitPhone, type Country } from '../../lib/phone'
import { BIO_MAX, checkBio, checkUsername } from '../../lib/validation'
import { ChangeEmail } from './ChangeEmail'
import { CoverPicker } from './CoverPicker'
import { ConfirmPhoneDialog } from './ConfirmPhoneDialog'
import { coverById } from './covers'
import { PhoneField } from './PhoneField'

const NAME_MAX = 80
/** The picture is 96px on a phone. On a desktop it is 141px: 0.7 times the 201px it was. */
const AVATAR = 96
const AVATAR_DESKTOP = 141
const PROVIDER_NAMES: Record<string, string> = { google: 'Google', discord: 'Discord' }
/** The two round buttons on the cover. */
const COVER_BUTTON = 'grid h-8 w-8 place-items-center rounded-full bg-white/85 text-slate-800 shadow-sm backdrop-blur transition-colors duration-150 ease-calm hover:bg-white dark:bg-black/45 dark:text-white dark:hover:bg-black/60'

/** The two parts of a saved phone number as the edit form shows them: the country, and the rest. A number saved before country codes is shown whole. */
function phoneParts(saved: string | null | undefined): { country: Country; number: string } {
  const { country, national } = splitPhone(saved ?? '')
  return { country: country ?? defaultCountry(), number: national }
}

/**
 * Personal information: the cover, the picture, the name, username, email address and phone number, and a way to change them.
 * A new or changed phone number is saved only after the 6-digit code emailed to the account has confirmed it.
 */
export function ProfileHeader() {
  const { user, changeEmail } = useAuth()
  const { settings, saveSettings } = useStore()
  const desktop = useMedia('(min-width: 1024px)')
  const outside = user?.provider && user.provider !== 'email' ? (PROVIDER_NAMES[user.provider] ?? user.provider) : null
  const [editing, setEditing] = useState(false)
  const [choosingCover, setChoosingCover] = useState(false)
  const closeCover = useCallback(() => setChoosingCover(false), [])
  const cover = coverById(settings.cover_style)
  const savedName = settings.display_name ?? ''
  const shownName = savedName || user?.email.split('@')[0] || 'You'
  const [name, setName] = useState(savedName)
  const [username, setUsername] = useState(settings.username ?? '')
  const [bio, setBio] = useState(settings.bio ?? '')
  const [country, setCountry] = useState(() => phoneParts(settings.phone).country)
  const [number, setNumber] = useState(() => phoneParts(settings.phone).number)
  const [phoneEdited, setPhoneEdited] = useState(false)
  const [confirming, setConfirming] = useState<string | null>(null) // the number waiting for its code
  const [phoneNote, setPhoneNote] = useState<string | null>(null)
  const [errors, setErrors] = useState<{ username?: string; bio?: string; phone?: string }>({})
  const [changingEmail, setChangingEmail] = useState(false)
  const [emailNote, setEmailNote] = useState<string | null>(null)
  const save = useAction()
  useEffect(() => setName(savedName), [savedName])

  // The picture is saved the moment it is chosen and stays until the user picks another one.
  const photo = useAction()
  const picker = useRef<HTMLInputElement>(null)
  const savedPhoto = settings.avatar_url ?? null
  const closeEditing = useCallback(() => setEditing(false), [])

  const [flash, setFlash] = useState<string | null>(null)
  useEffect(() => {
    if (!flash) return
    const t = setTimeout(() => setFlash(null), 4000)
    return () => clearTimeout(t)
  }, [flash])

  // Sharing: the browser's own share sheet (so the person picks WhatsApp, a message, an email, any app), or, where there is none, the text is copied.
  // There is no public page for a profile, so what goes out is the name, the username and the bio, with the link to Taskflo; never the email or the phone.
  const share = async () => {
    const handle = settings.username ? ` (@${settings.username})` : ''
    const data = { title: `${shownName} on Taskflo`, text: `${shownName}${handle} on Taskflo${settings.bio ? `\n${settings.bio}` : ''}`, url: `${window.location.origin}/` }
    setFlash(null)
    if (typeof navigator.share === 'function') {
      try { await navigator.share(data); return } catch (e) { if ((e as Error).name === 'AbortError') return } // closing the sheet is not a failure
    }
    try {
      await navigator.clipboard.writeText(`${data.text}\n${data.url}`)
      setFlash('Profile copied. Paste it anywhere to share it.')
    } catch { setFlash('This browser could not share or copy the profile') }
  }

  const onPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // lets the same file be chosen again later
    if (!file) return
    setFlash(null)
    const ok = await photo.run(async () => { await saveSettings({ avatar_url: await fileToAvatar(file) }); return true })
    if (ok) setFlash('Profile picture updated')
  }

  const since = user?.created_at ? new Date(user.created_at).toLocaleDateString([], { month: 'long', year: 'numeric' }) : null
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const u = checkUsername(username)
    const b = checkBio(bio)
    const p = phoneEdited ? composePhone(country, number) : null
    setErrors({ username: u.error, bio: b.error, phone: p && !p.ok ? p.error : undefined })
    if (!u.ok || !b.ok || (p && !p.ok)) return
    // The name and username are saved now. A number that was emptied goes now too; one that was added or changed waits for its code.
    const phone = p?.ok ? p.value : null
    const needsCode = !!phone && !samePhone(phone, settings.phone)
    const ok = await save.run(async () => {
      await saveSettings({ display_name: name.trim() || null, username: u.value || null, bio: b.value || null, ...(p?.ok && !needsCode && !phone ? { phone: null } : {}) })
      return true
    })
    if (!ok) return
    setEditing(false)
    if (needsCode) setConfirming(phone)
  }

  return (
    <section aria-label="Personal information" className="card overflow-hidden">
      {/* Cover: one of eight gradient templates the user picks, with soft shapes over it. */}
      <div className="relative">
        <div aria-hidden="true" className="relative h-[120px] overflow-hidden sm:h-[148px]" style={{ background: cover.background }}>
          <svg viewBox="0 0 600 150" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
            <circle cx="120" cy="190" r="170" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="2" />
            <circle cx="120" cy="190" r="120" fill="#fff" fillOpacity="0.14" />
            <path d="M470 0 C520 30 560 20 600 70 L600 0 Z" fill="#fff" fillOpacity="0.25" />
            <path d="M520 0 C540 40 580 50 600 110 L600 0 Z" fill="#8a5a3c" fillOpacity="0.1" />
          </svg>
          <div className="absolute inset-0 hidden bg-card dark:block" style={{ opacity: cover.darkDim }} />
        </div>
        {/* Only icons: their names are for a screen reader and the tooltip. */}
        <div className="absolute right-3 top-3 flex gap-2 sm:right-4 sm:top-4">
          <button type="button" onClick={() => void share()} aria-label="Share profile" title="Share profile" className={COVER_BUTTON}>
            <Share size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setChoosingCover(true)} aria-label="Change cover" title="Change cover" className={COVER_BUTTON}>
            <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="px-5 pb-5 sm:px-7">
        {/* Everything is centred, on a phone and on a desktop: the picture in the middle of the cover's lower edge (bigger on a desktop), and the name,
            the details and the button under it. */}
        <div className="flex flex-col items-center text-center">
          <div className="flex min-w-0 max-w-full flex-col items-center">
            {/* The avatar overlaps the cover; the name and email sit fully below it. */}
            <span className="relative z-10 -mt-12 shrink-0 rounded-full ring-4 ring-card sm:-mt-14 lg:-mt-[70px]">
              <Avatar name={shownName} size={desktop ? AVATAR_DESKTOP : AVATAR} src={savedPhoto} />
              <button type="button" onClick={() => picker.current?.click()} disabled={photo.busy}
                aria-label={savedPhoto ? 'Change profile picture' : 'Add profile picture'}
                className="absolute bottom-0 right-0 grid h-8 w-8 place-items-center rounded-full border-2 border-card bg-accent text-white shadow-sm transition-colors duration-150 ease-calm hover:bg-accent-hover disabled:opacity-60 lg:bottom-1 lg:right-1">
                {photo.busy ? <LoaderCircle size={14} strokeWidth={2} aria-hidden="true" className="animate-spin" /> : <Camera size={14} strokeWidth={1.75} aria-hidden="true" />}
              </button>
            </span>
            <div className="mt-3 min-w-0 max-w-full">
              <h1 className="break-words text-[20px] font-semibold leading-7">{shownName}</h1>
              {settings.username && <p className="inline-flex items-center gap-1 text-[13px] text-ink2"><AtSign size={13} strokeWidth={1.5} aria-hidden="true" />{settings.username}</p>}
              {settings.bio && <p className="mx-auto mt-1.5 max-w-md break-words text-[14px] leading-5 text-ink2">{settings.bio}</p>}
              <p className="mt-1.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[13px] text-ink2">
                <span className="inline-flex min-w-0 items-center gap-1.5"><Mail size={14} strokeWidth={1.5} aria-hidden="true" className="shrink-0" /><span className="truncate">{user?.email}</span></span>
                {settings.phone && <span className="inline-flex items-center gap-1.5"><Phone size={14} strokeWidth={1.5} aria-hidden="true" />{formatPhone(settings.phone)}</span>}
                {since && <span className="inline-flex items-center gap-1.5"><CalendarDays size={14} strokeWidth={1.5} aria-hidden="true" />Member since {since}</span>}
              </p>
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={() => { setName(savedName); setUsername(settings.username ?? ''); setBio(settings.bio ?? ''); const parts = phoneParts(settings.phone); setCountry(parts.country); setNumber(parts.number); setPhoneEdited(false); setErrors({}); save.clear(); photo.clear(); setEmailNote(null); setPhoneNote(null); setEditing(true) }} className="mt-4">
            <Pencil size={14} strokeWidth={1.5} aria-hidden="true" />Edit profile
          </Button>
        </div>
        <input ref={picker} type="file" accept={AVATAR_ACCEPT} onChange={(e) => void onPick(e)} className="hidden" aria-label="Choose a profile picture" tabIndex={-1} />
        {photo.error && <div className="mt-3"><Notice tone="error">{photo.error}</Notice></div>}
        {flash && <p role="status" className="mt-3 text-[13px] text-accent">{flash}</p>}
        {emailNote && <p role="status" className="mt-3 text-[13px] text-accent">{emailNote}</p>}
        {phoneNote && <p role="status" className="mt-3 text-[13px] text-accent">{phoneNote}</p>}
      </div>

      {choosingCover && <CoverPicker onClose={closeCover} />}

      {confirming && (
        <ConfirmPhoneDialog phone={confirming} onClose={() => setConfirming(null)}
          onDone={() => { setConfirming(null); setPhoneNote('Phone number confirmed and saved') }} />
      )}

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
            footer={<><Button variant="secondary" onClick={closeEditing}>Cancel</Button><Button type="submit" disabled={save.busy}>Save</Button></>}>
            <div className="space-y-4">
              <Field label="Full name" data-autofocus value={name} maxLength={NAME_MAX} placeholder={user?.email.split('@')[0]}
                onChange={(e) => setName(e.target.value)} />
              <Field label="Username" value={username} maxLength={20} error={errors.username} placeholder="Choose one"
                onChange={(e) => setUsername(e.target.value)} hint="Letters, numbers and underscores, 3 to 20. Each username belongs to one account." />
              <div className="space-y-1.5">
                <label htmlFor="pf-bio" className="label block">Bio</label>
                <textarea id="pf-bio" rows={3} value={bio} maxLength={BIO_MAX} onChange={(e) => setBio(e.target.value)} aria-invalid={!!errors.bio}
                  className="w-full resize-none rounded-control border border-line bg-card px-3 py-2 text-[14px] text-ink transition-colors duration-150 ease-calm hover:border-ink/25" />
                {errors.bio && <p role="alert" className="text-[13px] text-danger">{errors.bio}</p>}
              </div>
              <div>
                <Field label="Email address" value={user?.email ?? ''} readOnly className="text-ink2"
                  hint={outside ? `You sign in with ${outside}, so ${outside} holds your email address.` : undefined} />
                {!outside && <Button variant="secondary" size="sm" className="mt-2" onClick={() => { setEditing(false); setChangingEmail(true) }}>Change email</Button>}
              </div>
              <PhoneField country={country} number={number} error={errors.phone}
                onChange={(c, n) => { setCountry(c); setNumber(n); setPhoneEdited(true) }} />
              {save.error && <Notice tone="error">{save.error}</Notice>}
            </div>
          </Dialog>
        </form>
      )}
    </section>
  )
}
