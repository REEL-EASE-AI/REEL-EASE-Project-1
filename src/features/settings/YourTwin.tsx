import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { LoaderCircle, Pencil } from 'lucide-react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { Notice } from '../../components/ui/Notice'
import { Switch } from '../../components/ui/Switch'
import { useAction } from '../../hooks/useAction'
import { AVATAR_ACCEPT, fileToAvatar } from '../../lib/avatarImage'
import { MIN_WAKE_LENGTH } from '../../lib/wakeWord'
import { useWakeOn, useWakeStatus, wakeSupported } from '../ai-assistant/wake'
import { DEFAULT_TWIN_NAME, TWIN_NAME_MAX, TwinAvatar, useTwin } from '../ai-assistant/twin'

/** "Your Twin": what the user calls their assistant, and the picture it wears. Both are kept until the user changes them. */
export function YourTwin() {
  const { saveSettings } = useStore()
  const { user } = useAuth()
  const { name: shownName, custom, avatar } = useTwin()
  const savedName = custom ? shownName : ''
  const [name, setName] = useState(savedName)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const rename = useAction()
  const photo = useAction()
  const picker = useRef<HTMLInputElement>(null)
  useEffect(() => setName(savedName), [savedName])
  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(null), 4000)
    return () => clearTimeout(t)
  }, [note])

  const changed = name.trim() !== savedName

  // Answering to its name is a choice made on each device: it uses the microphone.
  const [wakeOn, setWake] = useWakeOn(user?.id)
  const wakeStatus = useWakeStatus()
  const canListen = wakeSupported()
  const tooShort = shownName.replace(/[^\p{L}\p{N}]/gu, '').length < MIN_WAKE_LENGTH
  const wakeNote = !canListen ? 'This browser cannot listen for speech. Chrome or Edge can.'
    : tooShort ? `Choose a name of at least ${MIN_WAKE_LENGTH} letters to use this.`
      : wakeStatus === 'blocked' && !wakeOn ? 'The microphone is blocked. Allow it for this site in your browser, then turn this on again.'
        : wakeStatus === 'trouble' && wakeOn ? 'Listening stopped after errors. Turn this off and on again.'
          : "Listens only while TaskFlow is open, using your browser's speech recognition. Saying the name only brings out its ring; the chat opens when you press the button."

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setNote(null)
    const next = name.trim()
    if (next.length > TWIN_NAME_MAX) return setError(`Use at most ${TWIN_NAME_MAX} characters`)
    if (/[\u0000-\u001f\u007f]/.test(next)) return setError('Use letters, numbers and punctuation only')
    setError(null)
    // An empty name (or the original one) goes back to the default and is stored as "not set".
    const ok = await rename.run(async () => { await saveSettings({ twin_name: next && next !== DEFAULT_TWIN_NAME ? next : null }); return true })
    if (ok) setNote(next && next !== DEFAULT_TWIN_NAME ? 'Name saved' : `Back to ${DEFAULT_TWIN_NAME}`)
  }

  const onPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // lets the same file be chosen again later
    if (!file) return
    setNote(null)
    const ok = await photo.run(async () => { await saveSettings({ twin_avatar_url: await fileToAvatar(file) }); return true })
    if (ok) setNote('Picture updated')
  }
  const removePhoto = async () => {
    setNote(null)
    const ok = await photo.run(async () => { await saveSettings({ twin_avatar_url: null }); return true })
    if (ok) setNote('Picture removed')
  }

  return (
    <section aria-label="Your Twin" className="card p-5 sm:p-6">
      <h2 className="text-[15px] font-semibold">Your Twin</h2>

      {/* Two halves: the picture on one, the name on the other. */}
      <div className="mt-4 grid items-center gap-6 sm:grid-cols-2 sm:gap-8">
        <div className="flex flex-col items-center gap-3">
          {/* The picture with a small round pencil on its edge: press it to choose a new one. */}
          <span className="relative shrink-0 rounded-full ring-[6px] ring-raised">
            <TwinAvatar size={200} />
            <button type="button" onClick={() => picker.current?.click()} disabled={photo.busy} aria-label={avatar ? 'Change picture' : 'Upload picture'} title={avatar ? 'Change picture' : 'Upload picture'}
              className="absolute bottom-[9px] right-[9px] grid h-10 w-10 place-items-center rounded-full border-[3px] border-card bg-[#1f3a5f] text-white shadow-sm transition-colors duration-150 ease-calm hover:bg-[#2a4d7e] disabled:opacity-70 dark:bg-[#2c4a78] dark:hover:bg-[#38609a]">
              {photo.busy ? <LoaderCircle size={18} strokeWidth={2} aria-hidden="true" className="animate-spin" /> : <Pencil size={17} strokeWidth={2} aria-hidden="true" />}
            </button>
          </span>
          {avatar && <Button variant="ghost" size="sm" onClick={() => void removePhoto()} disabled={photo.busy}>Remove picture</Button>}
          <input ref={picker} type="file" accept={AVATAR_ACCEPT} onChange={(e) => void onPick(e)} className="hidden" aria-label="Choose a picture for your twin" tabIndex={-1} />
        </div>

        {/* Nudged 40px left of the middle of the panel (200px was too close, 0.8 of that was given back); on narrower panels it shifts less so it never touches the circle. */}
        <form onSubmit={submit} noValidate className="min-w-0 sm:[transform:translateX(calc(max(0px,min(40px,50%_-_92px))*-1))]">
          <Field label="Name" value={name} maxLength={TWIN_NAME_MAX} placeholder={DEFAULT_TWIN_NAME} autoComplete="off" error={error}
            hint={`Up to ${TWIN_NAME_MAX} characters. Leave it empty to use ${DEFAULT_TWIN_NAME}.`}
            onChange={(e) => { setName(e.target.value); setError(null); setNote(null) }} />
          <div className="mt-3 flex items-center gap-3">
            <Button type="submit" size="sm" disabled={rename.busy || !changed}>Save</Button>
            {note && <span role="status" className="text-[13px] text-accent">{note}</span>}
          </div>
        </form>
      </div>

      <div className="mt-6 flex items-start justify-between gap-4 border-t border-line pt-5">
        <div className="min-w-0">
          <p className="text-[14px]">Respond when I say its name</p>
          <p className="meta mt-0.5">{wakeNote}</p>
        </div>
        <Switch label={`Respond when I say ${shownName}`} checked={wakeOn} disabled={!canListen || tooShort} onChange={setWake} />
      </div>

      {(rename.error || photo.error) && <div className="mt-4"><Notice tone="error">{rename.error ?? photo.error}</Notice></div>}
    </section>
  )
}
