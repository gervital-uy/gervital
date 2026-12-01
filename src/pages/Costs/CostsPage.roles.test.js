import { render, screen, fireEvent } from '@testing-library/react'
import CostsPage from './CostsPage'

// Qué ve y qué puede tocar cada rol en Costos. Los datos son mínimos: alcanza con
// un gasto de cada tipo y un empleado para que aparezca cada bloque.
// date-fns/locale es ESM y jest (CRA) no lo transforma; el idioma de las fechas no es
// lo que se prueba acá.
jest.mock('date-fns/locale', () => ({ es: undefined }))
jest.mock('../../components/ui/MonthNavigator', () => () => null)
let mockRole = 'admin'
jest.mock('../../context/AuthContext', () => {
  const { roleHasAccess } = jest.requireActual('../../context/AuthContext')
  return { useAuth: () => ({ hasAccess: f => roleHasAccess(mockRole, f) }) }
})
jest.mock('../../services/api', () => ({
  ...jest.requireActual('../../services/api'),
  getSuppliers: jest.fn(),
  getExpensesByMonth: jest.fn(),
  getFixedExpenses: jest.fn(),
  getCategories: jest.fn(),
  getExtraordinaryByMonth: jest.fn(),
  getSetting: jest.fn(),
  getEmployees: jest.fn(),
  getStandaloneExtraCosts: jest.fn(),
  ensureDirectorContributions: jest.fn()
}))
jest.mock('../../services/salaries/serviceProviderService', () => ({
  getServiceProviders: jest.fn(),
  createServiceProvider: jest.fn(),
  updateServiceProvider: jest.fn(),
  deleteServiceProvider: jest.fn()
}))
const api = jest.requireMock('../../services/api')
const { getServiceProviders } = jest.requireMock('../../services/salaries/serviceProviderService')

const today = new Date()
const year = today.getFullYear()
const month = today.getMonth()
const EMPLOYEE = {
  id: 'e1', name: 'Ana Pérez', role: 'Coordinadora', active: true, hasIrpf: false, semesterAdjustmentPct: 0,
  adjustments: [{ id: 'a1', liquido: 40000, effectiveDate: `${year - 1}-01-01`, notes: '' }],
  extraCosts: [{ id: 'x1', type: 'otro', concept: 'Bono', amount: 1000, date: `${year}-${String(month + 1).padStart(2, '0')}-05` }]
}

beforeAll(() => {
  // jsdom no trae IntersectionObserver (lo usa el encabezado pegajoso)
  global.IntersectionObserver = class { observe() {} disconnect() {} }
})

beforeEach(() => {
  api.getSuppliers.mockReset().mockResolvedValue([{ id: 's1', name: 'Verdulería', categoryId: null, categoryName: null }])
  api.getExpensesByMonth.mockReset().mockResolvedValue([{ id: 'v1', description: 'Frutas y verduras', amount: 15000, categoryId: null, categoryName: null, year, month }])
  api.getFixedExpenses.mockReset().mockResolvedValue([{ id: 'f1', description: 'Alquiler', amount: 50000, periodMonths: 1, startYear: year - 1, startMonth: 0, categoryId: null, categoryName: null }])
  api.getCategories.mockReset().mockResolvedValue([])
  api.getExtraordinaryByMonth.mockReset().mockResolvedValue([])
  api.getSetting.mockReset().mockResolvedValue('10')
  api.getEmployees.mockReset().mockResolvedValue([EMPLOYEE])
  api.getStandaloneExtraCosts.mockReset().mockResolvedValue([])
  api.ensureDirectorContributions.mockReset().mockResolvedValue()
  getServiceProviders.mockReset().mockResolvedValue([{ id: 'p1', name: 'Contador externo', role: 'Contador', monthlyAmount: 8000, active: true }])
})

const renderAs = async role => {
  mockRole = role
  render(<CostsPage />)
  // El encabezado de la sección (no la tarjeta del mismo nombre) sale cuando terminó la carga
  await screen.findByRole('heading', { name: /^Gastos variables/ })
}

describe('Costos por rol', () => {
  test('admin: carga variables y proveedores, sin la estructura de costos', async () => {
    await renderAs('admin')
    expect(screen.getByRole('button', { name: /Gasto variable/ })).toBeInTheDocument()
    expect(screen.getByText(/Proveedores \(directorio\)/)).toBeInTheDocument()
    expect(screen.queryByText('Total del mes (caja)')).not.toBeInTheDocument()
    expect(screen.queryByText('Fondo de contingencia')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /^Gastos fijos/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Gasto fijo/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Categorías' })).not.toBeInTheDocument()
    expect(screen.queryByText('Sueldos')).not.toBeInTheDocument()
    // Ni siquiera se pide: la RLS igual devolvería 0 filas
    expect(api.getFixedExpenses).not.toHaveBeenCalled()
    expect(api.getExtraordinaryByMonth).not.toHaveBeenCalled()
    expect(api.getEmployees).not.toHaveBeenCalled()
  })

  test('contador: ve toda la estructura y los sueldos, sin editar sueldos ni configuración', async () => {
    await renderAs('contador')
    expect(screen.getByText('Total del mes (caja)')).toBeInTheDocument()
    expect(screen.getByText('Fondo de contingencia')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /^Gastos fijos/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Gasto fijo/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Categorías' })).not.toBeInTheDocument()

    expect(await screen.findByText('Sueldos')).toBeInTheDocument()
    expect(screen.getByText('Contador externo')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Empleado/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Prestador/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Dar de baja' })).not.toBeInTheDocument()
    // El aporte de directores escribe: el contador no lo dispara
    expect(api.ensureDirectorContributions).not.toHaveBeenCalled()

    // La ficha (el modal no tiene role=dialog: se reconoce por su contenido)
    fireEvent.click(screen.getByText('Ana Pérez'))
    expect(screen.getByText('Sueldo (historia)')).toBeInTheDocument()
    expect(screen.getByText('· Bono', { exact: false })).toBeInTheDocument()
    expect(screen.queryByText('+ Registrar ajuste')).not.toBeInTheDocument()
    expect(screen.queryByText('+ Agregar')).not.toBeInTheDocument()
    expect(screen.queryByText('Editar')).not.toBeInTheDocument()
    expect(screen.queryByText('Eliminar empleado')).not.toBeInTheDocument()
    expect(screen.queryByTitle('Editar líquido y mes de vigencia')).not.toBeInTheDocument()
  })

  test('superadmin: ve y edita todo, como antes', async () => {
    await renderAs('superadmin')
    expect(screen.getByText('Total del mes (caja)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Categorías' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Gasto fijo/ })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: /Empleado/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Prestador/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dar de baja' })).toBeInTheDocument()
    expect(api.ensureDirectorContributions).toHaveBeenCalled()

    fireEvent.click(screen.getByText('Ana Pérez'))
    expect(screen.getByText('+ Registrar ajuste')).toBeInTheDocument()
    expect(screen.getByText('Eliminar empleado')).toBeInTheDocument()
  })
})
