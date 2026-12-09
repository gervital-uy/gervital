import { useEffect, useMemo, useState } from 'react'
import Card from '../../../../components/ui/Card'
import InfoButton from '../../explain/InfoButton'
import { ExplainProvider } from '../../explain/ExplainContext'
import LoadState from '../../ui/LoadState'
import StatCard from '../../ui/StatCard'
import BreakdownBars from '../../ui/BreakdownBars'
import { useInvalidateMonthData, useMonthData } from '../../useMonthData'
import { useToday } from '../../useToday'
import { formatShortDate, monthLabelOf, plural } from '../../format'
import { loadAttendance } from '../../../../services/dashboardV2/attendanceQueries'
import { PLATFORM_START_ISO } from '../../../../services/dashboardV2/platform'
import { WINDOW_MONTHS } from '../../../../services/dashboardV2/attendanceView'
import SegmentAttendanceCard from './SegmentAttendanceCard'
import AttendanceTrendCard from './AttendanceTrendCard'
import AttendanceByDayCard from './AttendanceByDayCard'
import PlanAdherenceCard from './PlanAdherenceCard'
import MotivationCard from './MotivationCard'
import { CARD, comma, coverage, monthRangeLabel } from './attendanceText'

export const ATTENDANCE_KEY = 'attendance'
// Una sola carga trae todos los meses desde el lanzamiento: se identifica por el
// primero, así la clave no cambia al empezar un mes.
const ALL_MONTHS = { year: Number(PLATFORM_START_ISO.slice(0, 4)), month: Number(PLATFORM_START_ISO.slice(5, 7)) - 1 }
const NO_REASON_COLOR = '#94a3b8'

function AttendanceKpis({ month }) {
  const rate = month.rate
  const absencePct = month.contracted > 0 ? (month.absences / month.contracted) * 100 : null
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 -mt-3">
      <StatCard
        infoId="attendanceRate"
        label="Tasa de asistencia"
        value={rate == null ? null : `${Math.round(rate * 100)}%`}
        valueClass={rate == null ? 'text-gray-400' : rate >= 0.9 ? 'text-emerald-700' : rate >= 0.75 ? 'text-amber-600' : 'text-rose-600'}
        sub="asistidos + recuperados ÷ contratados + recuperados"
      />
      <StatCard
        infoId="absences"
        label="Faltas del mes"
        value={String(month.absences)}
        sub={`${absencePct == null ? '—' : comma(absencePct, 1)}% de lo contratado`}
      />
      <StatCard
        infoId="unnotified"
        label="Faltas sin aviso"
        value={String(month.unjustified)}
        valueClass={month.absences > 0 && month.unjustified / month.absences > 0.35 ? 'text-rose-600' : 'text-gray-900'}
        sub={`${month.absences > 0 ? comma((month.unjustified / month.absences) * 100, 0) : '—'}% de las faltas · cupo y viaje perdidos`}
      />
      <StatCard
        infoId="recovery"
        label="Recuperación"
        value={month.recoveryRate == null ? null : `${comma(month.recoveryRate, 0)}%`}
        valueClass={month.recoveryRate != null && month.recoveryRate >= 50 ? 'text-teal-700' : 'text-amber-600'}
        sub={`${month.recoveries} de ${month.absences} faltas repuestas en otro día`}
      />
    </div>
  )
}

// El período de prueba vive en Asistencia: la prueba es atención (la persona viene al
// centro y el equipo técnico decide si el perfil encaja).
function TrialCard({ trial }) {
  const pending = trial.started - trial.resolved
  const coverageNote = coverage(trial.months, WINDOW_MONTHS)
  return (
    <Card role="group" aria-label="Período de prueba" className={CARD}>
      <div className="px-5 pt-5 pb-4">
        <h3 className="text-[15px] font-semibold text-gray-900 flex items-center gap-1.5">
          Período de prueba
          <InfoButton id="trial" />
        </h3>
        <p className="text-xs text-gray-400 mt-0.5">
          Cuántos prueban y se quedan · últimos 12 meses
          <span className="capitalize"> · {monthRangeLabel(trial.window)}</span>
          {coverageNote && <> · {coverageNote}</>}
        </p>
      </div>
      <div className="px-5 pb-5 grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
          <StatCard label="Pruebas iniciadas" value={String(trial.started)} sub="clientes a prueba" />
          <StatCard label="Se quedaron" value={String(trial.converted)} valueClass="text-emerald-700" sub="pasaron a cliente" />
          <StatCard label="No se quedaron" value={String(trial.churned)} valueClass="text-rose-600" sub="baja durante la prueba" />
          <StatCard
            infoId="trial"
            label="Conversión"
            value={trial.conversionRate == null ? null : `${trial.conversionRate.toFixed(0)}%`}
            valueClass={trial.conversionRate == null ? 'text-gray-400' : trial.conversionRate >= 60 ? 'text-emerald-700' : 'text-amber-600'}
            sub={trial.resolved > 0 ? `sobre ${trial.resolved} pruebas cerradas` : 'sin pruebas cerradas aún'}
          />
        </div>
        <div>
          <p className="text-[11px] font-medium text-gray-400 uppercase tracking-wide mb-2">Por qué no se quedaron</p>
          {trial.reasons.length === 0
            ? <p className="text-sm text-gray-400 py-6 text-center">Sin bajas en período de prueba.</p>
            : <BreakdownBars rows={trial.reasons.map(r => ({ label: r.label, value: r.value, color: r.color || NO_REASON_COLOR }))} showPct />}
        </div>
      </div>
      {pending > 0 && (
        <p className="px-5 pb-5 -mt-1 text-[11.5px] text-gray-400 leading-relaxed">
          {plural(pending, 'prueba', 'pruebas')} en curso, sin resolver todavía: no entran en la
          conversión, porque contarlas como fracaso castigaría al mes por no haber terminado.
        </p>
      )}
    </Card>
  )
}

// Pestaña Asistencia: tasa, faltas y recuperos del mes, por segmento, por día de
// semana y mes a mes; adherencia de cada cliente a su plan, motivación y período de
// prueba. Una sola carga trae todos los meses (attendanceQueries.loadAttendance); el
// navegador de meses solo elige cuál se mira.
export default function AttendanceSection({ selected }) {
  const invalidate = useInvalidateMonthData()
  const today = useToday()
  const state = useMonthData(ATTENDANCE_KEY, loadAttendance, ALL_MONTHS)
  const model = state.status === 'ready' ? state.data : null
  // El modelo se rehace cuando es de un día anterior: el mes en curso se corta en el
  // día con que se armó (igual que Comercial)
  useEffect(() => {
    if (model && model.today < today) invalidate(ATTENDANCE_KEY)
  }, [model, today, invalidate])

  const index = model ? model.indexOf(selected.year, selected.month) : -1
  const month = index >= 0 ? model.month(index) : null
  const monthLabel = monthLabelOf(selected.year, selected.month)
  const [dimension, setDimension] = useState('frequency')

  const ctx = useMemo(() => (month
    ? {
        month,
        segments: { dimension, rows: month.segments[dimension] },
        adherence: month.adherence,
        motivation: month.motivation,
        trial: month.trial,
        monthLabel
      }
    : null), [month, dimension, monthLabel])

  return (
    <ExplainProvider ctx={ctx}>
      <LoadState
        state={state}
        loadingText="Cargando la asistencia…"
        emptyText={state.refreshing ? 'Cargando la asistencia…' : 'No hay datos de asistencia para este mes.'}
        isEmpty={data => data.indexOf(selected.year, selected.month) < 0}
      >
        {() => month && (
          <div className="flex flex-col gap-6">
            {(month.partial || state.refreshError) && (
              <div className="flex flex-col gap-1 -mb-2">
                {month.partial && (
                  <p className="text-[11.5px] text-gray-400">Mes en curso: los números van hasta hoy, {formatShortDate(month.cut)}.</p>
                )}
                {state.refreshError && (
                  <p role="alert" className="text-[11.5px] text-rose-600">
                    No se pudieron actualizar los datos: {state.refreshError.message}.{' '}
                    <button type="button" onClick={state.reload} className="font-semibold underline">Reintentar</button>
                  </p>
                )}
              </div>
            )}

            {/* El encabezado lleva la UNIDAD: son asistencias-turno, no personas (una
                jornada completa son dos turnos el mismo día) */}
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-1">
              <p className="text-[11px] text-gray-500">
                <span className="text-gray-400">Asistencias-turno, no personas · {month.contracted} turnos contratados en el mes</span>
              </p>
              {month.suspended > 0 && (
                <p className="text-[10.5px] text-gray-400">
                  {month.suspended} turnos suspendidos por acuerdo quedan fuera de lo contratado
                </p>
              )}
            </div>

            <AttendanceKpis month={month} />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <SegmentAttendanceCard month={month} dimension={dimension} onDimension={setDimension} monthLabel={monthLabel} />
              <AttendanceTrendCard rows={month.trend} />
            </div>

            <AttendanceByDayCard month={month} monthLabel={monthLabel} />

            <PlanAdherenceCard ad={month.adherence} monthLabel={monthLabel} />

            <MotivationCard m={month.motivation} monthLabel={monthLabel} />

            <TrialCard trial={month.trial} />
          </div>
        )}
      </LoadState>
    </ExplainProvider>
  )
}
