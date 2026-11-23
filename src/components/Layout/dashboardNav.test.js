import { dashboardHome, dashboardNavLink } from './dashboardNav'

describe('dashboardHome', () => {
  test('v2 para quien lo ve, legacy para el resto', () => {
    expect(dashboardHome(true)).toBe('/dashboard-v2')
    expect(dashboardHome(false)).toBe('/dashboard')
  })
})

describe('dashboardNavLink', () => {
  test('con v2: desde cualquier pantalla lleva al v2', () => {
    expect(dashboardNavLink('/clientes', true)).toEqual({ to: '/dashboard-v2', active: false, title: undefined })
    expect(dashboardNavLink('/dashboard', true)).toEqual({ to: '/dashboard-v2', active: true, title: undefined })
  })

  test('con v2: estando en el v2 lleva al legacy, resaltado', () => {
    expect(dashboardNavLink('/dashboard-v2', true)).toEqual({ to: '/dashboard', active: true, title: 'Ir al dashboard anterior' })
    expect(dashboardNavLink('/dashboard-v2/', true).to).toBe('/dashboard')
  })

  test('sin v2: siempre el legacy', () => {
    expect(dashboardNavLink('/clientes', false)).toEqual({ to: '/dashboard', active: false, title: undefined })
    expect(dashboardNavLink('/dashboard', false)).toEqual({ to: '/dashboard', active: true, title: undefined })
  })
})
