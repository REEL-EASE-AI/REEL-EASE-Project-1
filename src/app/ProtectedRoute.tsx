import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './AuthProvider'
import { Spinner } from '../components/ui/Spinner'

/** Signed-out visitors are sent to login. Real enforcement is RLS; this is only the UX layer. */
export function ProtectedRoute() {
  const { user, loading } = useAuth()
  const loc = useLocation()
  if (loading) return <div className="grid min-h-screen place-items-center"><Spinner /></div>
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />
  return <Outlet />
}

export function PublicOnlyRoute() {
  const { user, loading, holding } = useAuth()
  const loc = useLocation()
  if (loading) return <div className="grid min-h-screen place-items-center"><Spinner /></div>
  // Held back while the sign-up panel finishes its animation, then it sends the person on itself. Someone who signs in lands on
  // the home page, where "Dashboard" takes them into the app, unless they were sent to log in from a page they asked for.
  const asked = (loc.state as { from?: string } | null)?.from
  if (user && !holding) return <Navigate to={asked ?? '/'} replace />
  return <Outlet />
}
