import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './AuthProvider'
import { Spinner } from '../components/ui/Spinner'
import { AcceptTerms } from '../features/legal/AcceptTerms'

/** Signed-out visitors are sent to login. Real enforcement is RLS; this is only the UX layer. */
export function ProtectedRoute() {
  const { user, loading, needsTerms } = useAuth()
  const loc = useLocation()
  if (loading) return <div className="grid min-h-screen place-items-center"><Spinner /></div>
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />
  // Nothing of the app is shown until the current Terms of Service have been agreed to.
  if (needsTerms) return <AcceptTerms />
  return <Outlet />
}

export function PublicOnlyRoute() {
  const { user, loading, holding } = useAuth()
  if (loading) return <div className="grid min-h-screen place-items-center"><Spinner /></div>
  // Held back while the sign-up panel finishes its animation, then it sends the person on itself.
  if (user && !holding) return <Navigate to="/app" replace />
  return <Outlet />
}
