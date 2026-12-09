import Card from '../../../../components/ui/Card'
import InfoButton from '../../explain/InfoButton'
import { plural } from '../../format'
import { WEEKDAY_NAMES, WEEKDAY_SHORT } from '../../../../services/dashboardV2/attendanceView'
import { CARD, DAY_COLORS, comma } from './attendanceText'

const H = 150

function Bar({ value, color, title, top }) {
  const height = Math.max(2, (value / top) * (H - 20))
  return (
    <div className="flex flex-col items-center justify-end" style={{ height: H }} title={title}>
      <span className="text-[11px] font-semibold tabular-nums leading-none mb-1" style={{ color }}>
        {comma(value, 0)}
      </span>
      <div style={{ height, width: 26, background: color, borderRadius: '4px 4px 0 0' }} />
    </div>
  )
}

// Contratadas contra reales por día de semana, promediadas por fecha para que un mes
// con cinco lunes no parezca mejor que uno con cuatro. month: attendanceView.month(i).
export default function AttendanceByDayCard({ month, monthLabel }) {
  const days = month.days.filter(d => d.dates > 0)
  if (!days.length) return null
  const top = Math.max(1, ...days.map(d => Math.max(d.contractedPerDate, d.actualPerDate)))

  return (
    <Card role="group" aria-label="Asistencia real vs. contratada" className={CARD}>
      <div className="px-5 pt-5 pb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-gray-900 flex items-center gap-1.5">
            <span className="truncate">Asistencia real vs. contratada</span>
            <InfoButton id="attendanceByDay" />
          </h3>
          <p className="text-xs text-gray-400 mt-0.5 truncate">Semana promedio · asistencias-turno por día</p>
        </div>
        <span className="text-[11px] text-gray-400 text-right whitespace-nowrap shrink-0">
          <span className="capitalize">{monthLabel}</span> · {month.contracted} contratadas
        </span>
      </div>

      <div className="px-5 pb-3 flex flex-wrap items-baseline gap-x-5 gap-y-1">
        {[['contracted', 'Contratadas'], ['actual', 'Reales']].map(([k, label]) => (
          <span key={k} className="inline-flex items-baseline gap-1.5">
            <span className="w-2 h-2 rounded-sm shrink-0 translate-y-[-1px]" style={{ background: DAY_COLORS[k] }} />
            <span className="text-[11px] text-gray-500">{label}</span>
          </span>
        ))}
      </div>

      <div className="px-5 pb-5 overflow-x-auto">
        <div className="grid grid-cols-5 gap-x-2 items-end min-w-[340px]">
          {days.map(d => (
            <div key={d.index} className="flex flex-col items-center min-w-0">
              {/* La brecha, dicha en una cifra: qué parte de lo pactado no se consumió ese día */}
              <span className="text-[10.5px] font-semibold tabular-nums leading-none mb-1.5 text-rose-600">
                {d.absences > 0 ? `${comma(d.absencePct, 0)}%` : ''}
              </span>
              <div className="flex items-end gap-1.5">
                <Bar
                  value={d.contractedPerDate}
                  color={DAY_COLORS.contracted}
                  top={top}
                  title={`${WEEKDAY_NAMES[d.index]} · contratadas: ${comma(d.contractedPerDate, 1)} asistencias-turno por fecha (${plural(d.dates, 'fecha', 'fechas')} en el mes, ${d.contracted} en total)`}
                />
                <Bar
                  value={d.actualPerDate}
                  color={DAY_COLORS.actual}
                  top={top}
                  title={`${WEEKDAY_NAMES[d.index]} · reales: ${comma(d.actualPerDate, 1)} por fecha — contratadas ${d.contracted} − faltas ${d.absences} + recuperaciones ${d.recoveries}`}
                />
              </div>
              <span className="mt-2 pt-2 border-t border-gray-100 w-full text-center text-[11.5px] font-medium text-gray-600">
                {WEEKDAY_SHORT[d.index]}
              </span>
              <span className="text-[10.5px] text-gray-400 tabular-nums mt-0.5">
                {plural(d.dates, 'fecha', 'fechas')}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Lo que define si la brecha es pérdida o diferimiento: una falta recuperada no es
          ingreso perdido ni señal de riesgo; una que nunca se recupera, sí */}
      <div className="px-5 py-3.5 border-t border-gray-100 grid grid-cols-3 gap-3">
        {[
          { k: 'Faltas del mes', v: String(month.absences), s: `${month.unjustified} sin aviso` },
          { k: 'Recuperadas', v: String(month.recoveries), s: 'en otro día o turno' },
          { k: 'Tasa de recuperación', v: month.recoveryRate == null ? '—' : `${comma(month.recoveryRate, 0)}%`, s: 'del servicio no consumido' }
        ].map(x => (
          <div key={x.k}>
            <p className="text-[10.5px] font-medium text-gray-400 uppercase tracking-wide">{x.k}</p>
            <p className="text-[15px] font-semibold text-gray-900 tabular-nums mt-0.5">{x.v}</p>
            <p className="text-[11px] text-gray-400 mt-0.5">{x.s}</p>
          </div>
        ))}
      </div>
    </Card>
  )
}
