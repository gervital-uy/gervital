import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import Layout from './components/Layout/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard/Dashboard'
import ClientList from './pages/Clients/ClientList'
import ClientDetail from './pages/Clients/ClientDetail'
import AddClient from './pages/Clients/AddClient'
import Gerencia from './pages/Management/Gerencia'
import CostsPage from './pages/Costs/CostsPage'
import DailyGroups from './pages/Groups/DailyGroups'
import TransportScheduler from './pages/Transport/TransportScheduler'
import ChurnBoard from './pages/Churn/ChurnBoard'
import RequireRole from './components/Layout/RequireRole'
import DashboardRedirect from './components/Layout/DashboardRedirect'
import './App.css'

// Dashboard v2 (rediseño): se carga aparte para no sumar peso al bundle de quien no lo ve.
const DashboardV2 = lazy(() => import('./pages/DashboardV2/DashboardV2'))

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public routes */}
          <Route path="/login" element={<Login />} />

          {/* Protected routes */}
          <Route path="/" element={<Layout />}>
            <Route index element={<DashboardRedirect />} />
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="clientes" element={<ClientList />} />
            <Route path="clientes/nuevo" element={<AddClient />} />
            <Route path="clientes/:id" element={<ClientDetail />} />
            <Route path="clientes/:id/editar" element={<AddClient />} />
            <Route path="grupos" element={<DailyGroups />} />
            <Route path="transporte" element={<TransportScheduler />} />
            <Route path="bajas" element={<ChurnBoard />} />
            <Route element={<RequireRole feature="dashboard_v2" />}>
              <Route
                path="dashboard-v2"
                element={<Suspense fallback={null}><DashboardV2 /></Suspense>}
              />
            </Route>
            <Route element={<RequireRole feature="users" />}>
              <Route path="gerencia" element={<Gerencia />} />
            </Route>
            <Route element={<RequireRole feature="costs" />}>
              <Route path="costos" element={<CostsPage />} />
            </Route>
          </Route>

          {/* Catch all: pasa por el index, que espera el perfil y elige el dashboard */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
