import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import { useAuth } from '../../app/AuthProvider'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { checkPassword } from '../../lib/validation'

/** Email, password and sign out. */
export function AccountSecurity() {
  const { user, logout, changePassword } = useAuth()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [errors, setErrors] = useState<{ current?: string; next?: string; again?: string }>({})
  const [saved, setSaved] = useState(false)
  const password = useAction()
  const signOut = useAction()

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

  const leave = async () => {
    const ok = await signOut.run(async () => { await logout(); return true })
    if (ok) nav('/login', { replace: true })
  }

  return (
    <section aria-label="Account and security" className="card p-5 sm:p-6">
      <h2 className="text-[15px] font-semibold">Account and security</h2>

      <div className="mt-4 flex items-center justify-between gap-3 border-b border-line pb-4">
        <div className="min-w-0">
          <p className="text-[14px]">Email</p>
          <p className="meta truncate">{user?.email}</p>
        </div>
      </div>

      <div className="border-b border-line py-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[14px]">Password</p>
            {saved && !open ? <p role="status" className="text-[12px] text-accent">Password updated</p> : !open ? <p className="meta">Use at least 8 characters</p> : null}
          </div>
          {!open && <Button variant="secondary" size="sm" onClick={() => { setSaved(false); setOpen(true) }}>Change</Button>}
        </div>
        {open && (
          <form onSubmit={submit} noValidate className="mt-4 space-y-3">
            <Field label="Current password" type="password" autoComplete="current-password" data-autofocus value={current} error={errors.current} onChange={(e) => setCurrent(e.target.value)} />
            <Field label="New password" type="password" autoComplete="new-password" value={next} error={errors.next} onChange={(e) => setNext(e.target.value)} />
            <Field label="Repeat new password" type="password" autoComplete="new-password" value={again} error={errors.again} onChange={(e) => setAgain(e.target.value)} />
            {password.error && <Notice tone="error">{password.error}</Notice>}
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={password.busy}>Update password</Button>
              <Button variant="ghost" size="sm" onClick={close}>Cancel</Button>
            </div>
          </form>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 pt-4">
        <div>
          <p className="text-[14px]">Sign out</p>
          <p className="meta">Ends your session on this device</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void leave()} disabled={signOut.busy}><LogOut size={14} strokeWidth={1.5} aria-hidden="true" />Log out</Button>
      </div>
      {signOut.error && <div className="mt-3"><Notice tone="error">{signOut.error}</Notice></div>}
    </section>
  )
}
