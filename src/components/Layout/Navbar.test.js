import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import Navbar from './Navbar'
import RequireRole from './RequireRole'
import DashboardRedirect from './DashboardRedirect'

// react-router-dom 7 solo publica `exports`, que el resolver de jest de CRA no lee.
// react-router (su main sí resuelve) exporta lo mismo que se usa acá: router real.
// Necesita TextEncoder, que el jsdom de CRA no trae.
jest.mock('react-router-dom', () => {
  const { TextEncoder, TextDecoder } = require('util')
  Object.assign(global, { TextEncoder, TextDecoder })
  return jest.requireActual('react-router')
}, { virtual: true })

let mockRole = 'superadmin'
jest.mock('../../context/AuthContext', () => {
  const actual = jest.requireActual('../../context/AuthContext')
  return {
    ...actual,
    useAuth: () => ({
      user: { name: 'Test User', role: mockRole },
      logout: jest.fn(),
      hasAccess: f => actual.roleHasAccess(mockRole, f)
    })
  }
})
jest.mock('./ChangePasswordModal', () => () => null)

function renderNavbarAt(path) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Navbar />
    </MemoryRouter>
  )
  return within(screen.getByRole('navigation'))
}

const dashboardLink = nav => nav.getByRole('link', { name: /dashboard/i })

describe('Navbar: botón Dashboard', () => {
  beforeEach(() => { mockRole = 'superadmin' })

  test('superadmin fuera del dashboard: lleva al v2 y no hay otra entrada al legacy', () => {
    const nav = renderNavbarAt('/clientes')
    expect(dashboardLink(nav)).toHaveAttribute('href', '/dashboard-v2')
    expect(nav.queryByRole('link', { name: /v2/i })).toBeNull()
    expect(nav.getAllByRole('link').filter(a => a.getAttribute('href') === '/dashboard')).toHaveLength(0)
  })

  test('superadmin en el v2: el mismo botón lleva al legacy y queda resaltado', () => {
    const nav = renderNavbarAt('/dashboard-v2')
    const link = dashboardLink(nav)
    expect(link).toHaveAttribute('href', '/dashboard')
    expect(link).toHaveAttribute('title', 'Ir al dashboard anterior')
    expect(link.className).toMatch(/bg-indigo-50/)
  })

  test('superadmin en el legacy: vuelve al v2, resaltado', () => {
    const link = dashboardLink(renderNavbarAt('/dashboard'))
    expect(link).toHaveAttribute('href', '/dashboard-v2')
    expect(link.className).toMatch(/bg-indigo-50/)
  })

  test.each(['operador', 'admin'])('%s (sin v2): sigue yendo al legacy', role => {
    mockRole = role
    const link = dashboardLink(renderNavbarAt('/clientes'))
    expect(link).toHaveAttribute('href', '/dashboard')
    expect(link.className).not.toMatch(/bg-indigo-50/)
  })
})

describe('redirects al dashboard', () => {
  function Where() {
    return <p data-testid="where">{useLocation().pathname}</p>
  }

  function renderRoutesAt(path) {
    render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/">
            <Route index element={<DashboardRedirect />} />
            <Route path="dashboard" element={<Where />} />
            <Route path="clientes" element={<Where />} />
            <Route element={<RequireRole feature="dashboard_v2" />}>
              <Route path="dashboard-v2" element={<Where />} />
            </Route>
            <Route element={<RequireRole feature="users" />}>
              <Route path="gerencia" element={<Where />} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    )
    return screen.getByTestId('where').textContent
  }

  test('index: superadmin al v2', () => {
    mockRole = 'superadmin'
    expect(renderRoutesAt('/')).toBe('/dashboard-v2')
  })

  test.each(['admin', 'operador'])('index: %s al legacy', role => {
    mockRole = role
    expect(renderRoutesAt('/')).toBe('/dashboard')
  })

  test('sin permiso: RequireRole manda al dashboard del usuario', () => {
    mockRole = 'admin'
    expect(renderRoutesAt('/gerencia')).toBe('/dashboard')
  })

  test('operador que entra al v2 por URL cae en el legacy', () => {
    mockRole = 'operador'
    expect(renderRoutesAt('/dashboard-v2')).toBe('/dashboard')
  })
})
