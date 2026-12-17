import { useCallback, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../app/AuthProvider'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { Notice } from '../../components/ui/Notice'
import { checkEmail, checkPassword } from '../../lib/validation'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../services/demoService'
import { AuthLayout } from './AuthLayout'
import { ConfirmEmailDialog } from './ConfirmEmailDialog'
import { ResetPasswordDialog } from './ResetPasswordDialog'
import { SocialButtons } from './SocialButtons'
import { ServiceError } from '../../services/types'

/** When a provider sends the person back without signing them in, it says why in the address. */
function providerErrorFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search)
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const text = params.get('error_description') ?? hash.get('error_description')
  const code = params.get('error') ?? hash.get('error')
  if (!text && !code) return null
  return /denied|cancel/i.test(`${code} ${text}`) ? 'The sign-in was cancelled, so you are not signed in' : 'The sign-in did not work. Try again, or use your email and password'
}

export function LoginPage() {
  const { login, resendCode, mode } = useAuth()
  const nav = useNavigate()
  const loc = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({})
  const [formError, setFormError] = useState<string | null>(providerErrorFromUrl)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState<string | null>(null)
  const closeConfirm = useCallback(() => setConfirming(null), [])
  const [resetting, setResetting] = useState(false)
  const closeReset = useCallback(() => setResetting(false), [])

  const go = (path?: string) => nav((loc.state as { from?: string } | null)?.from ?? path ?? '/app', { replace: true })

  const submit = async (e: FormEvent, creds?: { email: string; password: string }) => {
    e.preventDefault()
    const em = checkEmail(creds?.email ?? email)
    const pw = checkPassword(creds?.password ?? password, false)
    setErrors({ email: em.error, password: pw.error })
    setFormError(null)
    if (!em.ok || !pw.ok) return
    setBusy(true)
    try {
      await login(em.value, pw.value)
      go()
    } catch (err) {
      if (err instanceof ServiceError && err.code === 'email_not_confirmed') {
        // They signed up but never entered the code. Send a fresh one and ask for it now.
        try {
          await resendCode(em.value)
          setConfirming(em.value)
        } catch (again) {
          setFormError(again instanceof Error ? again.message : 'Could not send a new code')
        }
      } else {
        setFormError(err instanceof Error ? err.message : 'Could not sign in')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Log in" sub="Pick up where you left off"
      footer={<>New here? <Link to="/register" className="font-medium text-accent hover:underline">Create an account</Link></>}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {formError && <Notice tone="error">{formError}</Notice>}
        <Field label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
        <Field label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} />
        <div className="-mt-2">
          <button type="button" onClick={() => setResetting(true)} className="text-[13px] font-medium text-accent hover:underline">Forgot password?</button>
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? 'Signing in' : 'Log in'}</Button>
      </form>
      <SocialButtons disabled={busy} />
      {mode === 'demo' && (
        <div className="mt-6 border-t border-line pt-6">
          <p className="label">Demo mode test account</p>
          <p className="meta mt-1 break-all">{DEMO_EMAIL} / {DEMO_PASSWORD}</p>
          <Button variant="secondary" className="mt-3 w-full" disabled={busy}
            onClick={(e) => void submit(e as unknown as FormEvent, { email: DEMO_EMAIL, password: DEMO_PASSWORD })}>
            Use the demo account
          </Button>
        </div>
      )}
      {confirming && <ConfirmEmailDialog email={confirming} onClose={closeConfirm} onDone={() => go()} />}
      {resetting && <ResetPasswordDialog initialEmail={email} onClose={closeReset} />}
    </AuthLayout>
  )
}
