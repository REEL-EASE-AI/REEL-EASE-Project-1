import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../app/AuthProvider'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { checkPassword } from '../../lib/validation'
import { Line, Lines, SettingsCard } from './ui'

const PROVIDER_NAMES: Record<string, string> = { google: 'Google', github: 'GitHub', discord: 'Discord' }
/** Password, logging out, and deleting the account. */
export function AccountCard() {
  const { user, logout } = useAuth()
  const nav = useNavigate()
  const out = useAction()
  const outside = user?.provider && user.provider !== 'email' ? (PROVIDER_NAMES[user.provider] ?? user.provider) : null

  return (
    <SettingsCard title="Account settings">
      <Lines>
        {outside ? <Line label="Password" hint={`You sign in with ${outside}, so there is no password here to change.`} /> : <ChangePassword />}

        <Line label="Log out" note={out.error ?? undefined}>
          <Button variant="secondary" size="sm" disabled={out.busy} onClick={() => void out.run(async () => { await logout(); nav('/', { replace: true }) })}>Log out</Button>
        </Line>

        <DeleteAccount />
      </Lines>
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
      <Line label="Password" note={saved && !open ? 'Password updated' : undefined}>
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

/**
 * Deleting the account: a button, then a short warning and the password (someone who signs in with Google, GitHub or Discord has none, so
 * for them the confirmation is the button). Nothing is deleted until that, and if it cannot be done the reason is shown and the account stays.
 */
function DeleteAccount() {
  const { user, deleteAccount } = useAuth()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [missing, setMissing] = useState<string | undefined>()
  const removal = useAction()
  const needsPassword = !user?.provider || user.provider === 'email'

  const close = () => { setOpen(false); setPassword(''); setMissing(undefined); removal.clear() }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (needsPassword && !password) { setMissing('Enter your password'); return }
    setMissing(undefined)
    const ok = await removal.run(async () => { await deleteAccount(password); return true })
    if (ok) nav('/', { replace: true })
  }

  return (
    <>
      <Line label="Delete account">
        {!open && <Button variant="danger" size="sm" onClick={() => setOpen(true)}>Delete</Button>}
      </Line>
      {open && (
        <li className="pb-4">
          <form onSubmit={(e) => void submit(e)} noValidate className="space-y-3">
            <p className="text-[13px] leading-5 text-ink2">This permanently deletes your account and everything in it: your lists, tasks, schedule, reminders and Taskflo AI (ORA) history. It cannot be undone.</p>
            {needsPassword && <Field label="Password" type="password" autoComplete="current-password" data-autofocus value={password} error={missing} onChange={(e) => setPassword(e.target.value)} />}
            {removal.error && <Notice tone="error">{removal.error}</Notice>}
            <div className="flex gap-2">
              <Button type="submit" variant="danger" size="sm" disabled={removal.busy}>Delete account</Button>
              <Button variant="ghost" size="sm" onClick={close}>Cancel</Button>
            </div>
          </form>
        </li>
      )}
    </>
  )
}
