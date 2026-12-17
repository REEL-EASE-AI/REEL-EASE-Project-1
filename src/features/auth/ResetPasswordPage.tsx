import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../app/AuthProvider'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { Notice } from '../../components/ui/Notice'
import { Spinner } from '../../components/ui/Spinner'
import { checkPassword } from '../../lib/validation'
import { AuthLayout } from './AuthLayout'

type View = 'checking' | 'ready' | 'invalid' | 'done'

/**
 * Where the link in the "reset your password" email lands. A good link lets the person choose a new password, once.
 * Anything else (an old link, a used link, someone typing the address) gets "this link has expired": being signed in
 * is not enough to change a password here, only the emailed link is.
 */
export function ResetPasswordPage() {
  const { loading, checkResetLink, resetPassword, holdRedirect } = useAuth()
  const [params] = useSearchParams()
  const token = params.get('token')
  const [view, setView] = useState<View>('checking')
  const [password, setPassword] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const checked = useRef(false)

  // Opening the link can sign the person in for a moment (that is how the link proves the email is theirs). While this
  // page is open they are not "in the app", so the app's own chrome (the assistant button) stays away.
  useEffect(() => {
    holdRedirect(true)
    return () => holdRedirect(false)
  }, [holdRedirect])

  useEffect(() => {
    if (loading || checked.current) return
    checked.current = true
    void checkResetLink(token).then((ok) => setView(ok ? 'ready' : 'invalid'), () => setView('invalid'))
  }, [loading, token, checkResetLink])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const pw = checkPassword(password, true)
    setFieldError(pw.error ?? null)
    setError(null)
    if (!pw.ok) return
    setBusy(true)
    try {
      await resetPassword(pw.value, token)
      setView('done')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not set the new password')
    } finally {
      setBusy(false)
    }
  }

  const back = <Link to="/login" className="font-medium text-accent hover:underline">Back to log in</Link>

  if (view === 'checking') {
    return <AuthLayout title="Choose a new password" sub="One moment" footer={back}><div className="flex justify-center py-6"><Spinner label="Checking your link" /></div></AuthLayout>
  }

  if (view === 'invalid') {
    return (
      <AuthLayout title="This link has expired" sub="A reset link works once, and only for a short time." footer={back}>
        <p className="text-ink2">Go back to log in and choose Forgot password to get a new one.</p>
      </AuthLayout>
    )
  }

  if (view === 'done') {
    return (
      <AuthLayout title="Password updated" sub="Log in with your new password." footer={back}>
        <Link to="/login" replace className="inline-flex h-12 w-full items-center justify-center rounded-control bg-accent text-[15px] font-medium text-white transition-colors duration-150 ease-calm hover:bg-accent-hover">Log in</Link>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Choose a new password" sub="Pick one you have not used before" footer={back}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {error && <Notice tone="error">{error}</Notice>}
        <Field label="New password" type="password" autoComplete="new-password" autoFocus value={password} error={fieldError} hint="At least 8 characters"
          onChange={(e) => { setPassword(e.target.value); setFieldError(null) }} />
        <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? 'Saving' : 'Reset password'}</Button>
      </form>
    </AuthLayout>
  )
}
