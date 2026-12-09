import { supabase } from '../supabase/client'
import { getReasons } from '../churn/deactivationReasonService'
import { todayStr } from '../../utils/date'
import { buildAttendanceModel } from './attendanceView'
import { readAll } from './commercialQueries'
import { PLATFORM_START_ISO } from './platform'
import { unwrap } from './queries'

// Lecturas en bloque de la pestaña Asistencia. Todo sale de lo que ya existe en la
// base (la v2 no agrega funciones, vistas ni tablas) y se calcula en el navegador,
// como Comercial: una lectura de cada tabla alcanza para todos los meses.

const CLIENT_FIELDS = 'id, firstName, lastName, avatarUrl, birthDate, cognitiveLevel, startDate, clientType, deactivationDate, deactivationReason, trialStartedAt, trialConvertedAt, address'

export async function getAttendanceSources(today) {
  const [clients, periods, plans, records, reports, reasons] = await Promise.all([
    supabase.from('clients_full').select(CLIENT_FIELDS).then(unwrap),
    supabase.from('client_inactivity_periods').select('client_id, from_date, to_date, reason').then(unwrap),
    readAll(() => supabase
      .from('client_plans')
      .select('id, client_id, effective_from, frequency, schedule, has_transport, assigned_days')
      .order('id')),
    // Lo que todavía no pasó no cuenta: ni las faltas ni los recuperos agendados
    readAll(() => supabase
      .from('attendance_records')
      .select('id, client_id, date, status, is_justified, is_chargeable, notes')
      .gte('date', PLATFORM_START_ISO)
      .lte('date', today)
      .order('id')),
    readAll(() => supabase
      .from('client_followup_reports')
      .select('id, client_id, report_date, motivation')
      .not('motivation', 'is', null)
      .order('id')),
    getReasons({ includeInactive: true })
  ])

  return {
    clients: clients.map(({ address, ...c }) => ({ ...c, distanceRange: address?.distanceRange || null })),
    periods: periods.map(p => ({ clientId: p.client_id, fromDate: p.from_date, toDate: p.to_date, reason: p.reason })),
    plans: plans.map(p => ({
      clientId: p.client_id,
      effectiveFrom: p.effective_from,
      frequency: p.frequency,
      schedule: p.schedule,
      hasTransport: !!p.has_transport,
      assignedDays: p.assigned_days || []
    })),
    records: records.map(r => ({
      clientId: r.client_id,
      date: r.date,
      status: r.status,
      isJustified: r.is_justified,
      isChargeable: r.is_chargeable,
      notes: r.notes
    })),
    reports: reports.map(r => ({ clientId: r.client_id, reportDate: r.report_date, motivation: r.motivation })),
    reasons: reasons.map(r => ({ key: r.key, label: r.label, color: r.color, sortOrder: r.sortOrder }))
  }
}

// El modelo entero de la pestaña: una sola carga para todos los meses.
export async function loadAttendance() {
  const today = todayStr()
  const sources = await getAttendanceSources(today)
  return buildAttendanceModel(sources, { today })
}
