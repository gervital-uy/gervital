import {
  REASON_NONE, REASON_OTHER, absenceReason, attendanceRate, buildAttendanceModel, turnsOf
} from './attendanceView'

// Octubre 2026 (el 1 es jueves) con hoy en el 4 de noviembre:
//   a 2× tarde mar/jue desde el lanzamiento: falta justificada (enfermo/a), falta sin
//     justificar y sin nota, una licencia (justificada no cobrable), un recupero un
//     sábado y una falta en un viernes, que no tenía contratado
//   b día completo 5×: período de inactividad del 5 al 7 (dos días hábiles afuera),
//     falta de un día completo el 2 y se va el 15 (la falta del 20 ya no cuenta)
//   c 1× miércoles: prueba desde el 7, ingresa el 12 y se queda
//   d 2× mar/jue que el 15 pasa a 3× lun/mié/vie: octubre factura el plan del 1;
//     en noviembre una falta un martes (ya no contratado) y otra futura
//   e día completo 1× viernes desde octubre: tres faltas (Invierno), adherencia baja
//   t prueba de septiembre que no se queda (deterioro de salud); p prueba en curso
const client = (id, over = {}) => ({
  id, firstName: id, lastName: 'X', clientType: 'regular', startDate: '2026-06-01', birthDate: '1940-01-01',
  cognitiveLevel: 'B', distanceRange: null, ...over
})
const plan = (clientId, over = {}) => ({
  clientId, effectiveFrom: '2026-06-01', frequency: 2, schedule: 'afternoon', hasTransport: false,
  assignedDays: ['tuesday', 'thursday'], ...over
})
const absent = (clientId, date, isJustified, notes = null, isChargeable = true) => ({ clientId, date, status: 'absent', isJustified, isChargeable, notes })
const recovery = (clientId, date) => ({ clientId, date, status: 'recovery', isJustified: null, isChargeable: true, notes: null })

const SOURCES = {
  clients: [
    client('a', { distanceRange: '2_to_5km' }),
    client('b', { cognitiveLevel: 'D', deactivationDate: '2026-10-15' }),
    client('c', { startDate: '2026-10-12', trialStartedAt: '2026-10-07', trialConvertedAt: '2026-10-10', cognitiveLevel: 'A' }),
    client('d', { cognitiveLevel: 'C' }),
    client('e', { startDate: '2026-10-01' }),
    client('t', { clientType: 'trial', startDate: '2026-09-20', trialStartedAt: '2026-09-20', deactivationDate: '2026-09-30', deactivationReason: 'health_decline' }),
    client('p', { clientType: 'trial', startDate: '2026-10-20', trialStartedAt: '2026-10-20' })
  ],
  periods: [
    { clientId: 'b', fromDate: '2026-10-05', toDate: '2026-10-07', reason: 'other' },
    { clientId: 'b', fromDate: '2026-10-15', toDate: null, reason: 'health_decline' },
    { clientId: 't', fromDate: '2026-09-30', toDate: null, reason: 'health_decline' }
  ],
  plans: [
    plan('a', { hasTransport: true }),
    plan('b', { frequency: 5, schedule: 'full_day', assignedDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'] }),
    plan('c', { effectiveFrom: '2026-10-07', frequency: 1, schedule: 'morning', assignedDays: ['wednesday'] }),
    plan('d'),
    plan('d', { effectiveFrom: '2026-10-15', frequency: 3, assignedDays: ['monday', 'wednesday', 'friday'] }),
    plan('e', { effectiveFrom: '2026-10-01', frequency: 1, schedule: 'full_day', assignedDays: ['friday'] })
  ],
  records: [
    absent('a', '2026-10-06', true, 'enfermo/a'),
    absent('a', '2026-10-08', false),
    absent('a', '2026-10-13', true, 'Vacaciones', false),
    absent('a', '2026-10-09', true, 'Cita médica'),
    recovery('a', '2026-10-10'),
    absent('b', '2026-10-02', true, 'Cita médica'),
    absent('b', '2026-10-20', true, 'Cita médica'),
    absent('e', '2026-10-09', true, 'Invierno'),
    absent('e', '2026-10-16', true, 'Invierno'),
    absent('e', '2026-10-23', true, 'se quedó en casa'),
    absent('d', '2026-11-03', true, 'Cita médica'),
    absent('d', '2026-11-06', true, 'Vacaciones')
  ],
  reports: [
    { clientId: 'a', reportDate: '2026-08-01', motivation: 'alta' },
    { clientId: 'a', reportDate: '2026-10-10', motivation: 'media' },
    { clientId: 'b', reportDate: '2026-09-01', motivation: 'baja' },
    { clientId: 'd', reportDate: '2026-09-20', motivation: 'alta' }
  ],
  reasons: [{ key: 'health_decline', label: 'Deterioro de salud', color: '#dc2626' }]
}

const model = buildAttendanceModel(SOURCES, { today: '2026-11-04' })
const october = model.month(model.indexOf(2026, 9))
const person = (m, id) => m.people.find(p => p.clientId === id)

describe('motivo de una falta', () => {
  test('los motivos rápidos del modal se reconocen sin importar mayúsculas ni tildes', () => {
    expect(absenceReason('  cita MEDICA ')).toEqual({ key: 'Cita médica', text: null })
    expect(absenceReason('enfermo/a')).toEqual({ key: 'Enfermo/a', text: null })
  })

  test('cualquier otro texto es otro motivo, con su texto; sin nota, no cargado', () => {
    expect(absenceReason('se quedó en casa')).toEqual({ key: REASON_OTHER, text: 'se quedó en casa' })
    expect(absenceReason('   ')).toEqual({ key: REASON_NONE, text: null })
    expect(absenceReason(null)).toEqual({ key: REASON_NONE, text: null })
  })
})

describe('turnos contratados, faltas y recuperos', () => {
  test('un día completo son dos turnos por fecha', () => {
    expect(turnsOf('full_day')).toBe(2)
    expect(turnsOf('morning')).toBe(1)
    expect(turnsOf('afternoon')).toBe(1)
  })

  test('la licencia sale de lo contratado y una falta en un día sin contratar no cuenta', () => {
    // a: 4 martes + 5 jueves, menos el martes de licencia
    expect(person(october, 'a')).toMatchObject({ contracted: 8, suspended: 1, absences: 2, justified: 1, unjustified: 1, recoveries: 1 })
  })

  test('los períodos de inactividad y la baja cortan lo contratado; lo de después no cuenta', () => {
    // b: 10 fechas hábiles hasta el 14, menos el 5 y el 6, a dos turnos cada una
    expect(person(october, 'b')).toMatchObject({ contracted: 16, absences: 2, suspended: 0 })
  })

  test('quien está a prueba viene desde el inicio de su prueba', () => {
    expect(person(october, 'c')).toMatchObject({ contracted: 4, absences: 0 })
  })

  test('el mes usa el plan vigente al 1, como la facturación', () => {
    expect(person(october, 'd')).toMatchObject({ contracted: 9 })
    // noviembre ya usa el nuevo: lunes 2 y miércoles 4; la falta del martes y la futura no cuentan
    const november = model.month(model.indexOf(2026, 10))
    expect(person(november, 'd')).toMatchObject({ contracted: 2, absences: 0 })
    expect(november).toMatchObject({ partial: true, cut: '2026-11-04', contracted: 4, absences: 0 })
  })

  test('los totales del mes, la tasa con recuperos arriba y abajo y la recuperación', () => {
    expect(october).toMatchObject({ contracted: 47, suspended: 1, absences: 10, justified: 9, unjustified: 1, recoveries: 1, attended: 37 })
    expect(october.rate).toBeCloseTo(38 / 48)
    expect(october.recoveryRate).toBeCloseTo(10)
    expect(attendanceRate({ contracted: 0, absences: 0, recoveries: 0 })).toBeNull()
  })

  test('por día de semana: fechas del mes, contratadas y faltas; el recupero de un sábado no cae en ningún día', () => {
    expect(october.days.map(d => d.dates)).toEqual([4, 4, 4, 5, 5])
    expect(october.days.map(d => d.contracted)).toEqual([2, 9, 8, 14, 14])
    expect(october.days.map(d => d.absences)).toEqual([0, 1, 0, 1, 8])
    expect(october.days.reduce((s, d) => s + d.recoveries, 0)).toBe(0)
    expect(october.days[4].actualPerDate).toBeCloseTo(6 / 5)
  })
})

describe('segmentos', () => {
  test('cada corte reparte el mes entero', () => {
    for (const rows of Object.values(october.segments)) {
      expect(rows.reduce((s, r) => s + r.contracted, 0)).toBe(october.contracted)
      expect(rows.reduce((s, r) => s + r.absences, 0)).toBe(october.absences)
      expect(rows.reduce((s, r) => s + r.recoveries, 0)).toBe(october.recoveries)
    }
  })

  test('por plan, en orden y con el desvío contra el centro', () => {
    const rows = october.segments.frequency
    expect(rows.map(r => [r.label, r.contracted, r.absences])).toEqual([['1× semana', 14, 6], ['2× semana', 17, 2], ['5× semana', 16, 2]])
    expect(rows[0].rate).toBeCloseTo(8 / 14 * 100)
    expect(rows[0].deviation).toBeCloseTo(8 / 14 * 100 - (38 / 48) * 100)
  })

  test('el detalle de un segmento suma su columna de faltas, con los motivos de cada uno', () => {
    const detail = october.absencesOf('frequency', 1)
    expect(detail).toMatchObject({ total: 6, people: 1, justified: 6, unjustified: 0 })
    expect(detail.rows[0].reasons).toEqual([
      { key: 'Invierno', text: null, turns: 4 },
      { key: REASON_OTHER, text: 'se quedó en casa', turns: 2 }
    ])
    expect(october.absencesOf('frequency', 2).summary).toEqual([
      { key: 'Enfermo/a', turns: 1 },
      { key: REASON_NONE, turns: 1 }
    ])
  })
})

describe('adherencia al plan', () => {
  const ad = october.adherence

  test('cada uno contra su base: a cayó más de 20 puntos y e está bajo el piso', () => {
    expect(ad.alerts.map(f => [f.clientId, f.signals])).toEqual([['a', ['drop']], ['e', ['floor']]])
    const a = ad.list.find(f => f.clientId === 'a')
    expect(a.pct).toBeCloseTo(700 / 9)
    expect(a.base).toBeCloseTo(100)
    expect(a.band).toBe('2_to_5km')
  })

  test('menos de seis turnos no se mide; la adherencia del centro es la tasa del mes', () => {
    expect(ad.list.find(f => f.clientId === 'c').pct).toBeNull()
    expect(ad.measurable).toBe(4)
    expect(ad.withBase).toBe(3)
    expect(ad.center).toBeCloseTo((38 / 48) * 100)
    expect(ad.baseMonths).toEqual([{ year: 2026, month: 6 }, { year: 2026, month: 7 }, { year: 2026, month: 8 }])
    expect(ad.shown.slice(0, 2).map(f => f.clientId)).toEqual(['a', 'e'])
  })

  test('por banda de transporte, con el resto sin traslado', () => {
    expect(ad.bands.map(b => [b.key, b.people])).toEqual([['2_to_5km', 1], ['none', 3]])
  })
})

describe('motivación', () => {
  const mot = october.motivation

  test('el nivel es el del último informe hasta el cierre; sin informe, sin dato', () => {
    expect(mot.byLevel).toEqual({ alta: 1, media: 1, baja: 1, unknown: 2 })
    expect(mot.total).toBe(5)
  })

  test('solo se comparan los que tenían nivel el mes anterior', () => {
    expect(mot).toMatchObject({ up: 0, down: 1, comparable: 3 })
  })

  test('la asistencia de cada nivel y el nivel de las bajas de la cartera', () => {
    expect(mot.attendance.baja).toBeCloseTo(14 / 16)
    // b se fue dos veces en octubre (la pausa del 5 al 7 y la baja del 15), las dos en nivel bajo
    expect(mot).toMatchObject({ exitsYear: 2, exitsByLevel: { alta: 0, media: 0, baja: 2, unknown: 0 } })
  })

  test('el reparto por tier suma la cartera', () => {
    expect(mot.byDimension.cognitiveLevel.reduce((s, r) => s + r.n, 0)).toBe(5)
  })
})

describe('período de prueba', () => {
  test('por cohorte de inicio, con el desenlace de hoy y el motivo de la baja', () => {
    expect(october.trial).toMatchObject({ months: 5, started: 3, converted: 1, churned: 1, resolved: 2, conversionRate: 50 })
    expect(october.trial.reasons).toEqual([{ key: 'health_decline', label: 'Deterioro de salud', color: '#dc2626', value: 1 }])
  })

  test('una ventana que todavía no tuvo pruebas no se rompe', () => {
    const june = model.month(model.indexOf(2026, 5))
    expect(june.trial).toMatchObject({ months: 1, started: 0, conversionRate: null, reasons: [] })
  })
})

describe('el modelo', () => {
  test('va del lanzamiento al mes de hoy y no arma meses fuera de la ventana', () => {
    expect(model.rows.map(r => r.month)).toEqual([5, 6, 7, 8, 9, 10])
    expect(model.month(-1)).toBeNull()
    expect(model.month(99)).toBeNull()
    expect(model.month(4)).toBe(october)
  })

  test('la tendencia es la ventana de hasta doce meses que cierra en el mes', () => {
    expect(october.trend.map(r => r.month)).toEqual([5, 6, 7, 8, 9])
  })
})
