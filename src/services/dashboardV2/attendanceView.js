import { churnedDuringTrial, convertedFromTrial } from '../dashboard/commercialStats'
import { JUSTIFIED_ABSENCE_REASONS } from '../attendance/absenceModel'
import { buildTimeline, monthIndexOf } from './activityTimeline'
import { DIMENSIONS, UNKNOWN_SEGMENT } from './commercialView'
import { indexPlans, planForMonth } from './runRate'

// Pestaña Asistencia: arma todo lo de un mes a partir de las lecturas en bloque de
// attendanceQueries.js. Lógica pura. month es 0-indexed y las fechas son días
// 'YYYY-MM-DD' (se comparan como texto).
//
// El registro es POR EXCEPCIÓN: solo se cargan las faltas y los recuperos; un día
// del plan sin falta es un día asistido. Reglas:
//   · Lo contratado sale igual que en calculate_month_billing: el plan vigente al
//     1 del mes (planForMonth), sus días de semana, desde el ingreso (o el inicio
//     de la prueba, si fue antes: quien está a prueba también viene) y fuera de los
//     períodos de inactividad. No hay calendario de feriados.
//   · La unidad es el turno: un plan de día completo son dos turnos por fecha.
//   · Licencia (falta justificada no cobrable): un acuerdo de pausa, no una falta.
//     Sale de lo contratado (suspended) y no entra en ningún lado de la tasa.
//   · Falta: falta cobrable en un día contratado. "Con aviso" son las justificadas
//     y "sin aviso" las no justificadas. Una falta cargada en un día que no estaba
//     contratado (un plan que cambió, un día de baja) no cuenta.
//   · Recupero: un día con status 'recovery', en la fecha en que ocurre (no en la
//     de la falta que compensa), con los turnos del plan del mes.
//   · Lo que todavía no pasó no cuenta: el mes en curso se corta en hoy.
//   · Tasa = (contratados − faltas + recuperos) ÷ (contratados + recuperos).

export const WEEKDAY_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie']
export const WEEKDAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes']
const WEEKDAY_KEYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']

// Turnos contratados por debajo de los cuales la tasa de un segmento no se
// sostiene: con cuarenta, una falta mueve 2,5 puntos.
export const SEGMENT_MIN_TURNS = 40
// Adherencia al plan: caída contra la base propia y piso absoluto que piden una
// llamada; meses previos que forman la base; mínimo de turnos para medir a alguien
// (con tres turnos, una falta son 33 puntos); filas que muestra la tabla.
export const ADHERENCE_DROP_PP = 20
export const ADHERENCE_FLOOR = 60
export const ADHERENCE_BASE_MONTHS = 3
export const ADHERENCE_MIN_TURNS = 6
export const ADHERENCE_ROWS = 6
// Ventana del período de prueba y de las bajas por nivel de motivación.
export const WINDOW_MONTHS = 12

// Niveles de motivación, en el orden del dato (0 = alta): un nivel que pasa a un
// índice mayor bajó. Sin informe con nivel, el cliente queda en 'unknown'.
export const MOTIVATION_LEVELS = ['alta', 'media', 'baja']
export const MOTIVATION_UNKNOWN = 'unknown'
// Los cortes del reparto de motivación (el de edad es el de Comercial).
export const MOTIVATION_DIMENSIONS = ['cognitiveLevel', 'frequency', 'schedule', 'age']
// Los cortes de la tasa por segmento.
export const SEGMENT_DIMENSIONS = ['frequency', 'schedule', 'cognitiveLevel']

// Bandas de distancia del transporte, para la adherencia por banda.
export const DISTANCE_BANDS = ['0_to_2km', '2_to_5km', '5_to_10km']

// Motivo de una falta. Los motivos rápidos del modal se guardan en notes con su
// texto; cualquier otro texto es "otro motivo" y una falta sin texto, "no cargado".
export const REASON_OTHER = 'other'
export const REASON_NONE = 'none'
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()
const PRESET_BY_TEXT = new Map(JUSTIFIED_ABSENCE_REASONS.map(label => [fold(label), label]))

export function absenceReason(notes) {
  const text = String(notes || '').trim()
  if (!text) return { key: REASON_NONE, text: null }
  const preset = PRESET_BY_TEXT.get(fold(text))
  return preset ? { key: preset, text: null } : { key: REASON_OTHER, text }
}

const pad = n => String(n).padStart(2, '0')
const isoDay = v => (v ? String(v).slice(0, 10) : null)
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0)
export const turnsOf = schedule => (schedule === 'full_day' ? 2 : 1)

// Tasa con recuperos en el numerador y en el denominador (0..1, o null sin base).
export function attendanceRate({ contracted, absences, recoveries }) {
  const den = contracted + recoveries
  return den > 0 ? (contracted - absences + recoveries) / den : null
}

const groupBy = (list, key) => {
  const out = new Map()
  for (const x of list || []) {
    const k = x[key]
    if (!out.has(k)) out.set(k, [])
    out.get(k).push(x)
  }
  return out
}

const inPeriod = (day, p) => day >= isoDay(p.fromDate) && (p.toDate == null || day < isoDay(p.toDate))

// Desde qué día viene un cliente: su ingreso o el inicio de su prueba, lo primero.
const firstDayOf = client => [isoDay(client.startDate), isoDay(client.trialStartedAt)].filter(Boolean).sort()[0] || null

// El nivel de motivación de un cliente en un día: el del último informe con nivel
// hasta ese día (reports ordenados por fecha).
function levelOn(reports, day) {
  let level = MOTIVATION_UNKNOWN
  for (const r of reports || []) {
    if (r.date > day) break
    level = r.level
  }
  return level
}

// Un mes: los turnos de cada cliente y los totales, por día de semana.
function monthRow(m, { clients, plansBy, periodsBy, recordsBy, reportsBy }) {
  const { year, month, first, cut } = m
  const lastDay = Number(cut.slice(8, 10))
  // Fechas hábiles del mes hasta el corte, con su día de semana (0 = lunes)
  const dates = []
  for (let d = 1; d <= lastDay; d++) {
    const w = new Date(year, month, d).getDay()
    if (w >= 1 && w <= 5) dates.push({ day: `${year}-${pad(month + 1)}-${pad(d)}`, weekday: w - 1 })
  }
  const dateCount = WEEKDAY_KEYS.map((_, i) => dates.filter(x => x.weekday === i).length)
  const days = WEEKDAY_KEYS.map((_, i) => ({ index: i, dates: dateCount[i], contracted: 0, absences: 0, recoveries: 0 }))

  const people = []
  for (const client of clients) {
    const plan = planForMonth(plansBy.get(client.id), year, month)
    if (!plan) continue
    const turns = turnsOf(plan.schedule)
    const from = firstDayOf(client)
    const until = isoDay(client.deactivationDate)
    const periods = periodsBy.get(client.id) || []
    const records = recordsBy.get(client.id)
    const assigned = new Set(plan.assignedDays || [])
    const person = {
      clientId: client.id,
      client,
      plan,
      turns,
      contracted: 0,
      suspended: 0,
      absences: 0,
      justified: 0,
      unjustified: 0,
      recoveries: 0,
      list: []
    }

    for (const { day, weekday } of dates) {
      if (!assigned.has(WEEKDAY_KEYS[weekday])) continue
      if (!from || day < from || (until && day >= until)) continue
      if (periods.some(p => inPeriod(day, p))) continue
      const record = records?.get(day)
      if (record?.status === 'absent' && record.isChargeable === false) {
        person.suspended += turns
        continue
      }
      person.contracted += turns
      days[weekday].contracted += turns
      if (record?.status === 'absent') {
        person.absences += turns
        days[weekday].absences += turns
        if (record.isJustified) person.justified += turns
        else person.unjustified += turns
        person.list.push({ day, turns, justified: !!record.isJustified, reason: absenceReason(record.notes) })
      }
    }

    for (const [day, record] of records || []) {
      if (record.status !== 'recovery' || day < first || day > cut) continue
      person.recoveries += turns
      const w = new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))).getDay()
      if (w >= 1 && w <= 5) days[w - 1].recoveries += turns
    }

    if (person.contracted + person.suspended + person.recoveries === 0) continue
    person.rate = attendanceRate(person)
    person.level = levelOn(reportsBy.get(client.id), cut)
    people.push(person)
  }

  for (const d of days) {
    d.actual = d.contracted - d.absences + d.recoveries
    d.contractedPerDate = d.dates > 0 ? d.contracted / d.dates : 0
    d.actualPerDate = d.dates > 0 ? d.actual / d.dates : 0
    d.absencePct = d.contracted > 0 ? (d.absences / d.contracted) * 100 : 0
  }

  const totals = {
    contracted: sum(people, p => p.contracted),
    absences: sum(people, p => p.absences),
    justified: sum(people, p => p.justified),
    unjustified: sum(people, p => p.unjustified),
    recoveries: sum(people, p => p.recoveries),
    suspended: sum(people, p => p.suspended)
  }
  return {
    year,
    month,
    first,
    last: m.last,
    cut,
    partial: m.partial,
    days,
    people,
    ...totals,
    attended: totals.contracted - totals.absences,
    rate: attendanceRate(totals),
    recoveryRate: totals.absences > 0 ? (totals.recoveries / totals.absences) * 100 : null
  }
}

const segmentKeyOf = (dimension, person, day) => {
  const key = DIMENSIONS[dimension].keyOf({ plan: person.plan, client: person.client }, day)
  return key == null ? UNKNOWN_SEGMENT : key
}
const segmentLabelOf = (dimension, key) => (key === UNKNOWN_SEGMENT ? 'Sin dato' : DIMENSIONS[dimension].labelOf(key))
const orderOf = (dimension, key) => {
  const i = DIMENSIONS[dimension].order.indexOf(key)
  return i < 0 ? Infinity : i
}

// La tasa por segmento de un corte: la misma fórmula sobre los turnos de cada uno.
// Un cliente cae en un solo segmento, así que los segmentos suman el mes.
export function segmentRows(row, dimension) {
  const map = new Map()
  for (const p of row.people) {
    const key = segmentKeyOf(dimension, p, row.cut)
    if (!map.has(key)) map.set(key, { key, label: segmentLabelOf(dimension, key), contracted: 0, absences: 0, recoveries: 0 })
    const s = map.get(key)
    s.contracted += p.contracted
    s.absences += p.absences
    s.recoveries += p.recoveries
  }
  const center = row.rate == null ? null : row.rate * 100
  return [...map.values()]
    .filter(s => s.contracted > 0)
    .map(s => {
      const rate = attendanceRate(s)
      return { ...s, rate: rate == null ? null : rate * 100, deviation: rate == null || center == null ? null : rate * 100 - center }
    })
    .sort((a, b) => orderOf(dimension, a.key) - orderOf(dimension, b.key))
}

// Las faltas de un segmento: quién faltó, cuántos turnos y con qué motivo. La suma
// es la columna "faltas" de la fila del segmento.
export function segmentAbsences(row, dimension, key) {
  const rows = row.people
    .filter(p => p.absences > 0 && segmentKeyOf(dimension, p, row.cut) === key)
    .map(p => {
      const counts = new Map()
      for (const a of p.list) {
        const k = a.reason.key === REASON_OTHER ? `${REASON_OTHER}:${a.reason.text}` : a.reason.key
        const prev = counts.get(k) || { key: a.reason.key, text: a.reason.text, turns: 0 }
        prev.turns += a.turns
        counts.set(k, prev)
      }
      return {
        clientId: p.clientId,
        firstName: p.client.firstName,
        lastName: p.client.lastName,
        avatarUrl: p.client.avatarUrl || null,
        frequency: p.plan.frequency,
        schedule: p.plan.schedule,
        tier: p.client.cognitiveLevel || null,
        contracted: p.contracted,
        absences: p.absences,
        justified: p.justified,
        unjustified: p.unjustified,
        recoveries: p.recoveries,
        reasons: [...counts.values()].sort((a, b) => b.turns - a.turns)
      }
    })
    .sort((a, b) => b.absences - a.absences || b.unjustified - a.unjustified)

  const byReason = new Map()
  for (const r of rows) for (const x of r.reasons) byReason.set(x.key, (byReason.get(x.key) || 0) + x.turns)
  return {
    rows,
    summary: [...byReason.entries()].map(([k, turns]) => ({ key: k, turns })).sort((a, b) => b.turns - a.turns),
    total: sum(rows, r => r.absences),
    people: rows.length,
    justified: sum(rows, r => r.justified),
    unjustified: sum(rows, r => r.unjustified),
    recovered: sum(rows, r => r.recoveries)
  }
}

const measurable = p => p && p.contracted + p.recoveries >= ADHERENCE_MIN_TURNS

// Adherencia al plan del mes `index`: la tasa de cada cliente contra su propia base
// (los meses previos acumulados, no el promedio de sus porcentajes).
export function adherence(rows, index) {
  const row = rows[index]
  const previous = rows.slice(Math.max(0, index - ADHERENCE_BASE_MONTHS), index)
  const list = row.people.map(p => {
    const pct = measurable(p) ? p.rate * 100 : null
    let num = 0
    let den = 0
    let months = 0
    for (const r of previous) {
      const q = r.people.find(x => x.clientId === p.clientId)
      if (!measurable(q)) continue
      num += q.contracted - q.absences + q.recoveries
      den += q.contracted + q.recoveries
      months++
    }
    const base = den > 0 ? (num / den) * 100 : null
    const drop = base != null && pct != null ? base - pct : null
    const signals = []
    if (drop != null && drop >= ADHERENCE_DROP_PP) signals.push('drop')
    if (pct != null && pct <= ADHERENCE_FLOOR) signals.push('floor')
    return {
      clientId: p.clientId,
      firstName: p.client.firstName,
      lastName: p.client.lastName,
      avatarUrl: p.client.avatarUrl || null,
      frequency: p.plan.frequency,
      schedule: p.plan.schedule,
      tier: p.client.cognitiveLevel || null,
      band: p.plan.hasTransport ? p.client.distanceRange || null : null,
      level: p.level,
      contracted: p.contracted,
      absences: p.absences,
      recoveries: p.recoveries,
      pct,
      base,
      baseMonths: months,
      drop,
      signals
    }
  })

  const alerts = list.filter(f => f.signals.length).sort((a, b) => (b.drop || 0) - (a.drop || 0) || a.pct - b.pct)
  const rest = list.filter(f => !f.signals.length && f.pct != null).sort((a, b) => a.pct - b.pct)
  const bands = [...DISTANCE_BANDS, null].map(band => {
    const inside = list.filter(f => f.band === band && f.pct != null)
    const people = row.people.filter(p => inside.some(f => f.clientId === p.clientId))
    const rate = attendanceRate({ contracted: sum(people, p => p.contracted), absences: sum(people, p => p.absences), recoveries: sum(people, p => p.recoveries) })
    return { key: band || 'none', band, people: inside.length, pct: rate == null ? null : rate * 100 }
  }).filter(b => b.people > 0)

  return {
    year: row.year,
    month: row.month,
    list,
    alerts,
    shown: [...alerts, ...rest].slice(0, ADHERENCE_ROWS),
    measurable: list.filter(f => f.pct != null).length,
    withBase: list.filter(f => f.base != null).length,
    center: row.rate == null ? null : row.rate * 100,
    bands,
    baseMonths: previous.map(r => ({ year: r.year, month: r.month }))
  }
}

// Motivación del mes `index`: el reparto de los clientes del mes entre los niveles,
// por corte, quién subió o bajó contra el mes anterior, la asistencia de cada nivel
// y con qué nivel se fueron las bajas de los últimos doce meses.
export function motivation(rows, index, { timeline, reportsBy }) {
  const row = rows[index]
  const levels = [...MOTIVATION_LEVELS, MOTIVATION_UNKNOWN]
  const empty = () => Object.fromEntries(levels.map(l => [l, 0]))
  const byLevel = empty()
  for (const p of row.people) byLevel[p.level]++

  let up = 0
  let down = 0
  let comparable = 0
  const prev = index > 0 ? rows[index - 1] : null
  if (prev) {
    const before = new Map(prev.people.map(p => [p.clientId, p.level]))
    for (const p of row.people) {
      const was = before.get(p.clientId)
      if (was == null || was === MOTIVATION_UNKNOWN || p.level === MOTIVATION_UNKNOWN) continue
      comparable++
      const d = MOTIVATION_LEVELS.indexOf(p.level) - MOTIVATION_LEVELS.indexOf(was)
      if (d < 0) up++
      else if (d > 0) down++
    }
  }

  const attendanceByLevel = Object.fromEntries(levels.map(l => {
    const ps = row.people.filter(p => p.level === l)
    const rate = attendanceRate({ contracted: sum(ps, p => p.contracted), absences: sum(ps, p => p.absences), recoveries: sum(ps, p => p.recoveries) })
    return [l, rate]
  }))

  const byDimension = {}
  for (const dimension of MOTIVATION_DIMENSIONS) {
    const map = new Map()
    for (const p of row.people) {
      const key = segmentKeyOf(dimension, p, row.cut)
      if (!map.has(key)) map.set(key, { key, label: segmentLabelOf(dimension, key), n: 0, ...empty() })
      const r = map.get(key)
      r.n++
      r[p.level]++
    }
    byDimension[dimension] = [...map.values()].sort((a, b) => orderOf(dimension, a.key) - orderOf(dimension, b.key))
  }

  // Las bajas de la cartera en la ventana, con el nivel que tenían el día antes de irse
  const t = timeline ? monthIndexOf(timeline, row.year, row.month) : -1
  const exits = t < 0 ? [] : timeline.months.slice(Math.max(0, t - WINDOW_MONTHS + 1), t + 1).flatMap(m => m.exits)
  const exitsByLevel = empty()
  for (const { person, stretch } of exits) {
    const reports = reportsBy.get(person.id) || []
    const before = reports.filter(r => r.date < stretch.to)
    exitsByLevel[before.length ? before[before.length - 1].level : MOTIVATION_UNKNOWN]++
  }

  return {
    year: row.year,
    month: row.month,
    total: row.people.length,
    byLevel,
    byDimension,
    attendance: attendanceByLevel,
    up,
    down,
    comparable,
    exitsYear: exits.length,
    exitsByLevel
  }
}

// Período de prueba de la ventana de hasta doce meses que cierra en el mes `index`,
// por cohorte de inicio: cada prueba cuenta en el mes en que empezó, con su desenlace
// de hoy (la misma regla que /bajas: churnedDuringTrial y convertedFromTrial).
export function trialFunnel(rows, index, { clients, reasons = [] }) {
  const months = Math.min(WINDOW_MONTHS, index + 1)
  const from = rows[index - months + 1].first
  const to = rows[index].cut
  const started = (clients || []).filter(c => {
    const day = isoDay(c.trialStartedAt)
    return day && day >= from && day <= to
  })
  const converted = started.filter(convertedFromTrial)
  const churned = started.filter(churnedDuringTrial)
  const reasonBy = new Map(reasons.map(r => [r.key, r]))
  const byReason = new Map()
  for (const c of churned) {
    const key = c.deactivationReason || REASON_NONE
    const known = reasonBy.get(key)
    const prev = byReason.get(key) || { key, label: known?.label || (key === REASON_NONE ? 'Sin motivo cargado' : key), color: known?.color || null, value: 0 }
    prev.value++
    byReason.set(key, prev)
  }
  const resolved = converted.length + churned.length
  return {
    months,
    window: rows.slice(index - months + 1, index + 1).map(r => ({ year: r.year, month: r.month })),
    started: started.length,
    converted: converted.length,
    churned: churned.length,
    resolved,
    conversionRate: resolved > 0 ? (converted.length / resolved) * 100 : null,
    reasons: [...byReason.values()].sort((a, b) => b.value - a.value)
  }
}

// sources: lo que devuelve attendanceQueries.getAttendanceSources.
//   → { today, rows, indexOf(year, month), month(index) }
// month(index) devuelve todo lo del mes (memorizado); null fuera de la ventana.
export function buildAttendanceModel(sources, { today }) {
  const clients = (sources.clients || []).map(c => ({ ...c, distanceRange: c.distanceRange ?? c.address?.distanceRange ?? null }))
  const plansBy = indexPlans(sources.plans)
  const periodsBy = groupBy(sources.periods, 'clientId')
  const recordsBy = new Map()
  for (const r of sources.records || []) {
    const day = isoDay(r.date)
    if (!day || day > today) continue
    if (!recordsBy.has(r.clientId)) recordsBy.set(r.clientId, new Map())
    recordsBy.get(r.clientId).set(day, { ...r, date: day })
  }
  const reportsBy = new Map()
  for (const r of sources.reports || []) {
    if (!MOTIVATION_LEVELS.includes(r.motivation)) continue
    if (!reportsBy.has(r.clientId)) reportsBy.set(r.clientId, [])
    reportsBy.get(r.clientId).push({ date: isoDay(r.reportDate), level: r.motivation })
  }
  for (const list of reportsBy.values()) list.sort((a, b) => a.date.localeCompare(b.date))

  // La misma línea de tiempo que Comercial: los meses y las bajas de la cartera
  const timeline = buildTimeline({ clients, periods: sources.periods, followups: [] }, { today })
  const ctx = { clients, plansBy, periodsBy, recordsBy, reportsBy }
  const rows = timeline.months.map(m => monthRow(m, ctx))
  const reasons = sources.reasons || []
  const cache = new Map()

  const build = index => {
    const row = rows[index]
    return {
      ...row,
      segments: Object.fromEntries(SEGMENT_DIMENSIONS.map(d => [d, segmentRows(row, d)])),
      absencesOf: (dimension, key) => segmentAbsences(row, dimension, key),
      trend: rows.slice(Math.max(0, index - WINDOW_MONTHS + 1), index + 1),
      adherence: adherence(rows, index),
      motivation: motivation(rows, index, { timeline, reportsBy }),
      trial: trialFunnel(rows, index, { clients, reasons })
    }
  }

  return {
    today,
    rows,
    reasons,
    indexOf: (year, month) => rows.findIndex(r => r.year === year && r.month === month),
    month: index => {
      if (index < 0 || index >= rows.length) return null
      if (!cache.has(index)) cache.set(index, build(index))
      return cache.get(index)
    }
  }
}
