import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { backend } from '../services'
import type { User } from '../types'
import type { SocialProvider } from '../services/types'

interface AuthState {
  user: User | null
  loading: boolean
  mode: 'supabase' | 'demo'
  login(email: string, password: string): Promise<void>
  register(email: string, password: string): Promise<void>
  logout(): Promise<void>
  signInWithProvider(provider: SocialProvider): Promise<void>
  changePassword(currentPassword: string, newPassword: string): Promise<void>
}

const Ctx = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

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
    async login(email, password) { setUser(await backend.auth.login(email, password)) },
    async register(email, password) { setUser(await backend.auth.register(email, password)) },
    async logout() { await backend.auth.logout(); setUser(null) },
    signInWithProvider: (provider) => backend.auth.signInWithProvider(provider),
    changePassword: (current, next) => backend.auth.changePassword(current, next),
  }), [user, loading])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthState {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth must be used inside AuthProvider')
  return v
}
