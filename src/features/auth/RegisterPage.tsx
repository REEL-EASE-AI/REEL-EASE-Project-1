import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../app/AuthProvider'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { Notice } from '../../components/ui/Notice'
import { checkEmail, checkPassword } from '../../lib/validation'
import { AuthLayout } from './AuthLayout'

export function RegisterPage() {
  const { register } = useAuth()
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const em = checkEmail(email)
    const pw = checkPassword(password, true)
    setErrors({ email: em.error, password: pw.error })
    setFormError(null)
    if (!em.ok || !pw.ok) return
    setBusy(true)
    try {
      await register(em.value, pw.value)
      nav('/app', { replace: true })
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
        <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? 'Creating account' : 'Create account'}</Button>
      </form>
    </AuthLayout>
  )
}
