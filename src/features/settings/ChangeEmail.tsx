import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { Field } from '../../components/ui/Field'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { checkEmail } from '../../lib/validation'

/** Asks for a new email address. The password is asked for again, so nobody else at the keyboard can change where codes and links go. */
export function ChangeEmail({ current, change, onClose, onDone }: {
  current: string
  change: (password: string, email: string) => Promise<'pending' | 'done'>
  onClose: () => void
  onDone: (result: 'pending' | 'done', email: string) => void
}) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({})
  const action = useAction()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const em = checkEmail(email)
    const found = {
      email: em.error ?? (em.value.toLowerCase() === current.toLowerCase() ? 'That is already your email' : undefined),
      password: password ? undefined : 'Enter your password',
    }
    setErrors(found)
    if (found.email || found.password) return
    const result = await action.run(() => change(password, em.value))
    if (result) onDone(result, em.value)
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate>
      <Dialog title="Change your email" onClose={onClose}
        footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" disabled={action.busy}>Change email</Button></>}>
        <div className="space-y-4">
          <Field label="New email" type="email" autoComplete="email" data-autofocus value={email} error={errors.email} onChange={(e) => setEmail(e.target.value)} />
          <Field label="Your password" type="password" autoComplete="current-password" value={password} error={errors.password} onChange={(e) => setPassword(e.target.value)}
            hint="We ask so that nobody else at your keyboard can change it." />
          {action.error && <Notice tone="error">{action.error}</Notice>}
        </div>
      </Dialog>
    </form>
  )
}
