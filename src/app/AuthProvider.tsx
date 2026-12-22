import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { forgetPush } from '../lib/push'
import { backend } from '../services'
import type { User } from '../types'
import type { SocialProvider } from '../services/types'

interface AuthState {
  user: User | null
  loading: boolean
  mode: 'supabase' | 'demo'
  /** True while the sign-up panel is still playing its finishing animation: the person is signed in but not yet moved on. */
  holding: boolean
  holdRedirect(on: boolean): void
  login(email: string, password: string): Promise<void>
  /** Creates the account and emails a code. Nobody is signed in until confirmEmail succeeds. */
  register(email: string, password: string, acceptedTerms: boolean): Promise<void>
  confirmEmail(email: string, code: string, humanToken: string): Promise<void>
  requestPasswordReset(email: string): Promise<void>
  checkResetLink(token: string | null): Promise<boolean>
  resetPassword(newPassword: string, token: string | null): Promise<void>
  resendCode(email: string): Promise<void>
  logout(): Promise<void>
  signInWithProvider(provider: SocialProvider): Promise<void>
  changePassword(currentPassword: string, newPassword: string): Promise<void>
  changeEmail(password: string, newEmail: string): Promise<'pending' | 'done'>
  /** Deletes the account for good and signs out. */
  deleteAccount(password: string): Promise<void>
  /** Emails a code to the person's own address, to confirm the phone number they are adding. */
  sendPhoneCode(phone: string): Promise<void>
  confirmPhoneCode(phone: string, code: string): Promise<void>
}

const Ctx = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [holding, setHolding] = useState(false)

  useEffect(() => {
    let live = true
    backend.auth.getUser().then((u) => {
      if (live) {
        setUser(u)
        setLoading(false)
      }
    }).catch(() => live && setLoading(false))
    const off = backend.auth.onChange((u) => live && setUser(u))
    return () => {
      live = false
      off()
    }
  }, [])

  const value = useMemo<AuthState>(() => ({
    user,
    loading,
    mode: backend.mode,
    holding,
    holdRedirect: setHolding,
    async login(email, password) { setUser(await backend.auth.login(email, password)) },
    register: (email, password, acceptedTerms) => backend.auth.register(email, password, acceptedTerms),
    async confirmEmail(email, code, humanToken) { setUser(await backend.auth.confirmEmail(email, code, humanToken)) },
    resendCode: (email) => backend.auth.resendCode(email),
    requestPasswordReset: (email) => backend.auth.requestPasswordReset(email),
    checkResetLink: (token) => backend.auth.checkResetLink(token),
    resetPassword: (newPassword, token) => backend.auth.resetPassword(newPassword, token),
    // This browser stops being sent the person's reminders before they are signed out (the server only lets people remove their own).
    async logout() { await forgetPush(); await backend.auth.logout(); setUser(null) },
    signInWithProvider: (provider) => backend.auth.signInWithProvider(provider),
    changePassword: (current, next) => backend.auth.changePassword(current, next),
    changeEmail: (password, newEmail) => backend.auth.changeEmail(password, newEmail),
    async deleteAccount(password) { await backend.auth.deleteAccount(password); setUser(null) },
    sendPhoneCode: (phone) => backend.auth.sendPhoneCode(phone),
    confirmPhoneCode: (phone, code) => backend.auth.confirmPhoneCode(phone, code),
  }), [user, loading, holding])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthState {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth must be used inside AuthProvider')
  return v
}
