import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import AttendanceSection from './AttendanceSection'
import { MonthDataProvider } from '../../useMonthData'
import { buildAttendanceModel } from '../../../../services/dashboardV2/attendanceView'

jest.mock('../../../../services/dashboardV2/attendanceQueries', () => ({ loadAttendance: jest.fn() }))
const { loadAttendance } = jest.requireMock('../../../../services/dashboardV2/attendanceQueries')

// El día que ve la pantalla, fijo: el modelo de cada test se arma con el mismo día.
let mockToday = '2026-11-04'
jest.mock('../../useToday', () => ({ useToday: () => mockToday }))

// Octubre 2026 (hoy, 4 de noviembre):
//   Ana: 2× tarde con transporte; una falta justificada (Enfermo/a), una sin
//     justificar, una licencia y un recupero; su motivación baja de alta a media
//   Beto: día completo 5×; una falta de dos turnos y se va el 15 por salud
//   Carla: 1× miércoles, a prueba desde el 7 y se queda
//   Eva: día completo los viernes desde octubre; tres faltas
//   Tomás: prueba de septiembre que no se queda
const client = (id, firstName, over = {}) => ({
  id, firstName, lastName: 'Test', clientType: 'regular', startDate: '2026-06-01', birthDate: '1940-05-10',
  cognitiveLevel: 'B', distanceRange: null, ...over
})
const plan = (clientId, over = {}) => ({
  clientId, effectiveFrom: '2026-06-01', frequency: 2, schedule: 'afternoon', hasTransport: false,
  assignedDays: ['tuesday', 'thursday'], ...over
})
const absent = (clientId, date, isJustified, notes = null, isChargeable = true) => ({ clientId, date, status: 'absent', isJustified, isChargeable, notes })
const SOURCES = {
  clients: [
    client('a', 'Ana', { distanceRange: '2_to_5km' }),
    client('b', 'Beto', { cognitiveLevel: 'D', deactivationDate: '2026-10-15' }),
    client('c', 'Carla', { startDate: '2026-10-12', trialStartedAt: '2026-10-07', trialConvertedAt: '2026-10-10', cognitiveLevel: 'A' }),
    client('e', 'Eva', { startDate: '2026-10-01' }),
    client('t', 'Tomás', { clientType: 'trial', startDate: '2026-09-20', trialStartedAt: '2026-09-20', deactivationDate: '2026-09-30', deactivationReason: 'health_decline' })
  ],
  periods: [
    { clientId: 'b', fromDate: '2026-10-15', toDate: null, reason: 'health_decline' },
    { clientId: 't', fromDate: '2026-09-30', toDate: null, reason: 'health_decline' }
  ],
  plans: [
    plan('a', { hasTransport: true }),
    plan('b', { frequency: 5, schedule: 'full_day', assignedDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'] }),
    plan('c', { effectiveFrom: '2026-10-07', frequency: 1, schedule: 'morning', assignedDays: ['wednesday'] }),
    plan('e', { effectiveFrom: '2026-10-01', frequency: 1, schedule: 'full_day', assignedDays: ['friday'] })
  ],
  records: [
    absent('a', '2026-10-06', true, 'Enfermo/a'),
    absent('a', '2026-10-08', false),
    absent('a', '2026-10-13', true, 'Vacaciones', false),
    { clientId: 'a', date: '2026-10-09', status: 'recovery', isJustified: null, isChargeable: true, notes: null },
    absent('b', '2026-10-02', true, 'Cita médica'),
    absent('e', '2026-10-09', true, 'Invierno'),
    absent('e', '2026-10-16', true, 'Invierno'),
    absent('e', '2026-10-23', true, 'se quedó en casa')
  ],
  reports: [
    { clientId: 'a', reportDate: '2026-08-01', motivation: 'alta' },
    { clientId: 'a', reportDate: '2026-10-10', motivation: 'media' },
    { clientId: 'b', reportDate: '2026-09-01', motivation: 'baja' }
  ],
  reasons: [{ key: 'health_decline', label: 'Deterioro de salud', color: '#dc2626' }]
}
const model = (today = '2026-11-04') => buildAttendanceModel(SOURCES, { today })

const renderSection = (selected = { year: 2026, month: 9 }) => render(
  <MonthDataProvider>
    <AttendanceSection selected={selected} />
  </MonthDataProvider>
)
const cardOf = name => screen.getByRole('group', { name })

describe('Asistencia', () => {
  beforeEach(() => {
    mockToday = '2026-11-04'
    loadAttendance.mockReset().mockResolvedValue(model())
  })

  test('muestra el mes con la unidad, los cuatro KPIs y todas las tarjetas', async () => {
    renderSection()
    // Ana 8 + Beto 20 (10 fechas hasta el 14, a dos turnos) + Carla 4 + Eva 10
    expect(await screen.findByText('Asistencias-turno, no personas · 42 turnos contratados en el mes')).toBeInTheDocument()
    expect(screen.getByText('1 turnos suspendidos por acuerdo quedan fuera de lo contratado')).toBeInTheDocument()
    // (42 − 10 + 1) ÷ (42 + 1)
    expect(screen.getByText('asistidos + recuperados ÷ contratados + recuperados').parentElement).toHaveTextContent('77%')
    expect(screen.getByText('23,8% de lo contratado')).toBeInTheDocument()
    expect(screen.getByText('10% de las faltas · cupo y viaje perdidos')).toBeInTheDocument()
    expect(screen.getByText('1 de 10 faltas repuestas en otro día')).toBeInTheDocument()
    for (const name of ['Tasa de asistencia por segmento', 'Tendencia mensual', 'Asistencia real vs. contratada', 'Adherencia al plan', 'Motivación con Gervital', 'Período de prueba']) {
      expect(cardOf(name)).toBeInTheDocument()
    }
    expect(screen.queryByText(/próximamente/i)).not.toBeInTheDocument()
  })

  test('el detalle de un segmento muestra quién faltó y con qué motivo, y se cierra', async () => {
    renderSection()
    const card = await screen.findByRole('group', { name: 'Tasa de asistencia por segmento' })
    fireEvent.click(within(card).getByRole('button', { name: 'Ver las faltas de 1× semana' }))
    expect(within(card).getByText('Faltas de 1× semana')).toBeInTheDocument()
    const eva = within(card).getByText('Eva Test').closest('tr')
    expect(within(eva).getByText('Invierno')).toBeInTheDocument()
    expect(within(eva).getByText('×4')).toBeInTheDocument()
    // el texto libre va como otro motivo, con su texto
    expect(within(eva).getByText('se quedó en casa')).toBeInTheDocument()
    expect(within(card).getByText('Otro motivo')).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: 'Cerrar' }))
    expect(within(card).queryByText('Faltas de 1× semana')).not.toBeInTheDocument()
  })

  test('cambiar el corte cambia las filas y cierra el detalle abierto', async () => {
    renderSection()
    const card = await screen.findByRole('group', { name: 'Tasa de asistencia por segmento' })
    fireEvent.click(within(card).getByRole('button', { name: 'Ver las faltas de 2× semana' }))
    fireEvent.click(within(card).getByRole('button', { name: 'Por tier' }))
    expect(within(card).getByText('Tier D')).toBeInTheDocument()
    expect(within(card).queryByText(/Faltas de/)).not.toBeInTheDocument()
  })

  test('adherencia: quién amerita una llamada y por qué', async () => {
    renderSection()
    const card = await screen.findByRole('group', { name: 'Adherencia al plan' })
    const ana = within(card).getByText('Ana Test').closest('tr')
    expect(within(ana).getByText('cayó')).toBeInTheDocument()
    expect(within(ana).getByText('2 a 5 km')).toBeInTheDocument()
    expect(within(within(card).getByText('Eva Test').closest('tr')).getByText('bajo')).toBeInTheDocument()
    expect(within(card).getByText('Para llamar').nextSibling).toHaveTextContent('2')
  })

  test('motivación: los niveles con sin dato aparte y las revisiones del mes', async () => {
    renderSection()
    const card = await screen.findByRole('group', { name: 'Motivación con Gervital' })
    expect(within(card).getByText('Sin dato')).toBeInTheDocument()
    expect(within(card).getByText(/Revisiones del mes/)).toHaveTextContent('Revisiones del mes: 0 subieron de nivel y 1 bajaron.')
    expect(within(card).getByText(/del último año/)).toHaveTextContent('De las 1 baja del último año, 1 estaban en nivel bajo al irse.')
  })

  test('período de prueba: iniciadas, conversión y por qué no se quedaron', async () => {
    renderSection()
    const card = await screen.findByRole('group', { name: 'Período de prueba' })
    expect(within(card).getByText('Pruebas iniciadas').closest('div').parentElement).toHaveTextContent('2')
    expect(within(card).getByText('50%')).toBeInTheDocument()
    expect(within(card).getByText('Deterioro de salud')).toBeInTheDocument()
    expect(within(card).getByText('sobre 2 pruebas cerradas')).toBeInTheDocument()
  })

  test('el mes en curso avisa hasta qué día cuenta', async () => {
    renderSection({ year: 2026, month: 10 })
    expect(await screen.findByText('Mes en curso: los números van hasta hoy, 4 nov 2026.')).toBeInTheDocument()
  })

  test('la "i" de la tasa abre su explicación', async () => {
    renderSection()
    await screen.findByText(/turnos contratados en el mes/)
    fireEvent.click(screen.getAllByRole('button', { name: 'Cómo se calcula' })[0])
    expect(await screen.findByRole('dialog')).toHaveTextContent('Qué proporción de los turnos previstos se terminó usando')
  })

  test('si la carga falla, avisa y deja reintentar', async () => {
    loadAttendance.mockReset().mockRejectedValueOnce(new Error('sin conexión')).mockResolvedValue(model())
    renderSection()
    expect(await screen.findByText('sin conexión')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(loadAttendance).toHaveBeenCalledTimes(2))
    expect(await screen.findByText(/turnos contratados en el mes/)).toBeInTheDocument()
  })

  test('el modelo de un día anterior se rehace', async () => {
    loadAttendance.mockReset().mockResolvedValueOnce(model('2026-11-03')).mockResolvedValue(model())
    renderSection()
    await waitFor(() => expect(loadAttendance).toHaveBeenCalledTimes(2))
  })
})
