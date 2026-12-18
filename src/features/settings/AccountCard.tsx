import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../app/AuthProvider'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { Field } from '../../components/ui/Field'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { checkPassword } from '../../lib/validation'
import { Line, Lines, SettingsCard } from './ui'

const PROVIDER_NAMES: Record<string, string> = { google: 'Google', github: 'GitHub', discord: 'Discord' }
/** What has to be typed to delete an account: not something a stray click or key can do. */
export const DELETE_WORD = 'DELETE'

/** Password, what kind of account it is, logging out, and deleting it. */
export function AccountCard() {
  const { user, mode, logout } = useAuth()
  const nav = useNavigate()
  const [deleting, setDeleting] = useState(false)
  const out = useAction()
  const outside = user?.provider && user.provider !== 'email' ? (PROVIDER_NAMES[user.provider] ?? user.provider) : null

  return (
    <SettingsCard title="Account settings">
      <Lines>
        {outside ? <Line label="Password" hint={`You sign in with ${outside}, so there is no password here to change.`} /> : <ChangePassword />}

        <Line label="Account type" hint={outside ? `Signed in with ${outside}.` : 'Signed in with email and password.'}>
          <span title={mode === 'demo' ? 'Demo mode: this account lives in this browser only' : undefined}>Personal</span>
        </Line>

        <Line label="Log out" hint="Ends your session on this device." note={out.error ?? undefined}>
          <Button variant="secondary" size="sm" disabled={out.busy} onClick={() => void out.run(async () => { await logout(); nav('/', { replace: true }) })}>Log out</Button>
        </Line>

        <Line label="Delete account" hint="Deletes your account and everything in it. This cannot be undone.">
          <Button variant="danger" size="sm" onClick={() => setDeleting(true)}>Delete account</Button>
        </Line>
      </Lines>

      {deleting && <DeleteAccount needsPassword={!outside} onClose={() => setDeleting(false)} />}
    </SettingsCard>
  )
}

function ChangePassword() {
  const { changePassword } = useAuth()
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [errors, setErrors] = useState<{ current?: string; next?: string; again?: string }>({})
  const [saved, setSaved] = useState(false)
  const password = useAction()

  const close = () => { setOpen(false); setCurrent(''); setNext(''); setAgain(''); setErrors({}); password.clear() }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setSaved(false)
    const found: typeof errors = {}
    if (!current) found.current = 'Enter your current password'
    const n = checkPassword(next, true)
    if (!n.ok) found.next = n.error
    else if (next === current) found.next = 'Choose a password that is different from the current one'
    if (again !== next) found.again = 'The two passwords do not match'
    setErrors(found)
    if (Object.keys(found).length) return
    const ok = await password.run(async () => { await changePassword(current, next); return true })
    if (ok) { close(); setSaved(true) }
  }

  return (
    <>
      <Line label="Password" hint="Use at least 8 characters." note={saved && !open ? 'Password updated' : undefined}>
        {!open && <Button variant="secondary" size="sm" onClick={() => { setSaved(false); setOpen(true) }}>Change</Button>}
      </Line>
      {open && (
        <li className="pb-4">
          <form onSubmit={(e) => void submit(e)} noValidate className="space-y-3">
            <Field label="Current password" type="password" autoComplete="current-password" data-autofocus value={current} error={errors.current} onChange={(e) => setCurrent(e.target.value)} />
            <Field label="New password" type="password" autoComplete="new-password" value={next} error={errors.next} onChange={(e) => setNext(e.target.value)} />
            <Field label="Repeat new password" type="password" autoComplete="new-password" value={again} error={errors.again} onChange={(e) => setAgain(e.target.value)} />
            {password.error && <Notice tone="error">{password.error}</Notice>}
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={password.busy}>Update password</Button>
              <Button variant="ghost" size="sm" onClick={close}>Cancel</Button>
            </div>
          </form>
        </li>
      )}
    </>
  )
}

function DeleteAccount({ needsPassword, onClose }: { needsPassword: boolean; onClose: () => void }) {
  const { deleteAccount } = useAuth()
  const nav = useNavigate()
  const [password, setPassword] = useState('')
  const [typed, setTyped] = useState('')
  const action = useAction()
  const ready = typed === DELETE_WORD && (!needsPassword || password.length > 0)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!ready) return
    const ok = await action.run(async () => { await deleteAccount(password); return true })
    if (ok) nav('/', { replace: true })
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate>
      <Dialog title="Delete your account?" onClose={onClose}
        footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="danger" disabled={!ready || action.busy}>Delete my account</Button></>}>
        <div className="space-y-4">
          <p className="text-ink2">This permanently deletes your account and everything in it: your lists, tasks, schedule and reminders, and everything ORA has kept for you. It cannot be undone, and nobody can bring it back.</p>
          {needsPassword && <Field label="Your password" type="password" autoComplete="current-password" data-autofocus value={password} onChange={(e) => setPassword(e.target.value)} />}
          <Field label={`Type ${DELETE_WORD} to confirm`} autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} data-autofocus={needsPassword ? undefined : true} />
          {action.error && <Notice tone="error">{action.error}</Notice>}
        </div>
      </Dialog>
    </form>
  )
}
