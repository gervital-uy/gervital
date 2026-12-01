import { roleHasAccess } from './AuthContext'

describe('roleHasAccess — attendance_edit', () => {
  test('el operador no edita asistencia: registrar una falta mueve plata', () => {
    expect(roleHasAccess('operador', 'attendance_edit')).toBe(false)
  })

  test('admin y superadmin sí', () => {
    expect(roleHasAccess('admin', 'attendance_edit')).toBe(true)
    expect(roleHasAccess('superadmin', 'attendance_edit')).toBe(true)
  })

  test('el operador conserva clientes (ve el calendario)', () => {
    expect(roleHasAccess('operador', 'clients')).toBe(true)
  })

  test('rol desconocido o vacío no accede', () => {
    expect(roleHasAccess('otro', 'attendance_edit')).toBe(false)
    expect(roleHasAccess(undefined, 'attendance_edit')).toBe(false)
  })

  test('feature inexistente no accede', () => {
    expect(roleHasAccess('superadmin', 'no_existe')).toBe(false)
  })
})

describe('roleHasAccess — dashboard_v2', () => {
  test('arranca solo para superadmin', () => {
    expect(roleHasAccess('superadmin', 'dashboard_v2')).toBe(true)
    expect(roleHasAccess('admin', 'dashboard_v2')).toBe(false)
    expect(roleHasAccess('operador', 'dashboard_v2')).toBe(false)
  })

  test('el dashboard legacy sigue visible para todos los roles', () => {
    expect(roleHasAccess('operador', 'clients')).toBe(true)
    expect(roleHasAccess('admin', 'clients')).toBe(true)
  })
})

describe('roleHasAccess — contador y costos por rol', () => {
  const roles = ['operador', 'admin', 'contador', 'superadmin']
  const who = feature => roles.filter(role => roleHasAccess(role, feature))

  test('el contador hace todo lo del admin', () => {
    const adminFeatures = ['clients', 'attendance_edit', 'billing', 'statistics', 'costs']
    for (const feature of adminFeatures) expect(roleHasAccess('contador', feature)).toBe(true)
  })

  test('la estructura de costos y los sueldos (en lectura): contador y superadmin', () => {
    expect(who('costs_overview')).toEqual(['contador', 'superadmin'])
    expect(who('salaries')).toEqual(['contador', 'superadmin'])
  })

  test('editar sueldos y la configuración de gastos: sólo superadmin', () => {
    expect(who('salaries_edit')).toEqual(['superadmin'])
    expect(who('expense_settings')).toEqual(['superadmin'])
  })

  test('el admin entra a costos pero no ve su estructura', () => {
    expect(who('costs')).toEqual(['admin', 'contador', 'superadmin'])
    expect(roleHasAccess('admin', 'costs_overview')).toBe(false)
  })

  test('sin dashboard financiero, promociones ni usuarios para el contador', () => {
    for (const feature of ['dashboard_financials', 'dashboard_v2', 'promotions', 'users']) {
      expect(who(feature)).toEqual(['superadmin'])
    }
  })
})
