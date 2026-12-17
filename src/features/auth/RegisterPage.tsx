import { useCallback, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../app/AuthProvider'
import { Button } from '../../components/ui/Button'
import { Checkbox } from '../../components/ui/Checkbox'
import { Field } from '../../components/ui/Field'
import { Notice } from '../../components/ui/Notice'
import { useTermsAgreed } from '../../lib/termsConsent'
import { checkEmail, checkPassword } from '../../lib/validation'
import { AuthLayout } from './AuthLayout'
import { ConfirmEmailDialog } from './ConfirmEmailDialog'

export function RegisterPage() {
  const { register } = useAuth()
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({})
  const [formError, setFormError] = useState<string | null>(null)
  // The same tick as the one at the end of the Terms page, which opens in another tab.
  const [agreed, setAgreed] = useTermsAgreed()
  const [confirming, setConfirming] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const closeConfirm = useCallback(() => setConfirming(null), [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const em = checkEmail(email)
    const pw = checkPassword(password, true)
    setErrors({ email: em.error, password: pw.error })
    setFormError(null)
    if (!em.ok || !pw.ok) return
    if (!agreed) { setFormError('Accept the Terms of Service to create your account'); return }
    setBusy(true)
    try {
      // This creates the account and emails a code. Nobody is signed in until the code and the robot check are done.
      await register(em.value, pw.value, agreed)
      setConfirming(em.value)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not create the account')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Create your account" sub="Your lists and schedule, saved and ready on any device"
      footer={<>Already have an account? <Link to="/login" className="font-medium text-accent hover:underline">Log in</Link></>}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {formError && <Notice tone="error">{formError}</Notice>}
        <Field label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
        <Field label="Password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} hint="At least 8 characters" />
        <div className="flex items-center justify-center gap-1">
          <Checkbox checked={agreed} onChange={setAgreed} label="I agree to the Terms of Service" />
          <p className="text-[14px] leading-6 text-ink2">
            I agree to the{' '}
            <Link to="/terms" target="_blank" rel="noreferrer" className="font-medium text-accent hover:underline">Terms of Service<span className="sr-only"> (opens in a new tab)</span></Link>
          </p>
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={busy || !agreed}>{busy ? 'Creating account' : 'Create account'}</Button>
      </form>
      {confirming && <ConfirmEmailDialog email={confirming} onClose={closeConfirm} onDone={() => { setAgreed(false); nav('/app', { replace: true }) }} />}
    </AuthLayout>
  )
}
