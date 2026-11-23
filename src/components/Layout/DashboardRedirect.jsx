import { Navigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { dashboardHome } from './dashboardNav'

// Redirige al dashboard que le toca al usuario (v2 si lo ve, si no el legacy).
// Va dentro de Layout, que ya esperó a tener el perfil.
export default function DashboardRedirect() {
  const { hasAccess } = useAuth()
  return <Navigate to={dashboardHome(hasAccess('dashboard_v2'))} replace />
}
