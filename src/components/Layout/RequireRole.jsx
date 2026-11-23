import { Outlet } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import DashboardRedirect from './DashboardRedirect'

// Route guard: renders children only if the user has access to `feature`,
// otherwise redirects to the user's dashboard.
export default function RequireRole({ feature }) {
  const { hasAccess } = useAuth()
  if (!hasAccess(feature)) return <DashboardRedirect />
  return <Outlet />
}
