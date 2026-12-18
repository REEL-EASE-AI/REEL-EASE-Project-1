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
/** Password and logging out. */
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
