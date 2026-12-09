import Card from '../../../../components/ui/Card'
import InfoButton from '../../explain/InfoButton'
import { MINUS, MONTH_FULL, MONTH_SHORT } from '../../format'
import { CARD, TREND_COLORS, comma, monthRangeLabel } from './attendanceText'

const ratio = (part, whole) => (whole > 0 ? (part / whole) * 100 : 0)

// Panel chico: barras por mes, el promedio del período punteado y los valores de los
// extremos rotulados. Sin eje y: con pocas barras y los números donde importan, un
// eje de ticks solo agrega tinta.
function MiniBars({ points, labels, color, suffix = '%', average, highlight, decimals = 0 }) {
  const n = points.length
  if (!n) return null
  const W = 300
  const H = 104
  const padL = 6
  const padR = 6
  const padT = 16
  const padB = 18
  const plotW = W - padL - padR
  const plotH = H - padT - padB
  const hi = Math.max(...points, average || 0) * 1.18 || 1
  const step = plotW / n
  const width = Math.min(26, step * 0.56)
  const y = v => padT + plotH - (v / hi) * plotH
  const cx = i => padL + step * (i + 0.5)
  const iMax = points.indexOf(Math.max(...points))
  const iMin = points.indexOf(Math.min(...points))

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" aria-hidden="true">
      {average != null && (
        <g>
          <line x1={padL} y1={y(average)} x2={W - padR} y2={y(average)} stroke="#9ca3af" strokeWidth="1" strokeDasharray="3 3" />
          <text x={W - padR} y={y(average) - 4} textAnchor="end" fontSize="8.5" fill="#9ca3af" className="tabular-nums">
            prom {comma(average, decimals)}{suffix}
          </text>
        </g>
      )}
      {points.map((v, i) => {
        const height = Math.max(1, padT + plotH - y(v))
        const strong = highlight === i
        return (
          <g key={i}>
            <rect x={cx(i) - width / 2} y={y(v)} width={width} height={height} rx="2.5" fill={color} fillOpacity={strong ? 1 : 0.42} />
            {(i === iMax || i === iMin || strong) && (
              <text x={cx(i)} y={y(v) - 4.5} textAnchor="middle" fontSize="9.5" fill={strong ? color : '#6b7280'} fontWeight={strong ? 700 : 600} className="tabular-nums">
                {comma(v, decimals)}{suffix}
              </text>
            )}
            <text x={cx(i)} y={H - 5} textAnchor="middle" fontSize="8.5" fill={strong ? '#4b5563' : '#9ca3af'} fontWeight={strong ? 600 : 400}>
              {labels[i]}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

// Las dos piezas que forman la tasa, separadas: cuánto de lo contratado se perdió y
// qué parte de eso se reprogramó. rows: los meses de la ventana (attendanceView.rows).
export default function AttendanceTrendCard({ rows }) {
  if (!rows?.length) return null
  const labels = rows.map(f => MONTH_SHORT[f.month])
  const absencePct = rows.map(f => ratio(f.absences, f.contracted))
  const recoveryPct = rows.map(f => ratio(f.recoveries, f.absences))
  const rates = rows.map(f => ratio(f.contracted - f.absences + f.recoveries, f.contracted + f.recoveries))
  const averageRate = rates.reduce((t, x) => t + x, 0) / rates.length
  // El promedio del período acumula numeradores y denominadores: un mes corto no pesa igual que uno completo
  const totalContracted = rows.reduce((t, f) => t + f.contracted, 0)
  const totalAbsences = rows.reduce((t, f) => t + f.absences, 0)
  const averageAbsences = totalContracted > 0 ? (totalAbsences / totalContracted) * 100 : null
  const averageRecovery = totalAbsences > 0 ? (rows.reduce((t, f) => t + f.recoveries, 0) / totalAbsences) * 100 : null
  const last = rows.length - 1
  const vsAverage = rates[last] - averageRate
  // El peor mes: el que más turnos perdió sin recuperar, en puntos de su propio contratado
  const netLoss = rows.map(f => ratio(f.absences - f.recoveries, f.contracted))
  const worst = netLoss.indexOf(Math.max(...netLoss))

  return (
    <Card role="group" aria-label="Tendencia mensual" className={CARD}>
      <div className="px-5 pt-5 pb-3 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-gray-900 flex items-center gap-1.5">
            Tendencia mensual
            <InfoButton id="attendanceTrend" />
          </h3>
          <p className="text-xs text-gray-400 mt-0.5">
            Las dos palancas de la tasa
            <span className="capitalize"> · {monthRangeLabel(rows)}</span>
            {rows.length > 1 && <> · {rows.length} meses</>}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-[11px] text-gray-400">Tasa del mes</p>
          <p className="text-xl font-semibold tracking-tight tabular-nums text-gray-900">{rates[last].toFixed(0)}%</p>
          {/* Con un solo mes en la ventana el promedio ES el mes: no es una comparación */}
          {rows.length > 1 ? (
            <p className={`text-[11px] tabular-nums ${Math.abs(vsAverage) < 0.5 ? 'text-gray-400' : vsAverage > 0 ? 'text-teal-700' : 'text-rose-600'}`}>
              {vsAverage >= 0 ? '+' : MINUS}{comma(Math.abs(vsAverage), 1)} pp vs promedio
            </p>
          ) : (
            <p className="text-[11px] text-gray-400">primer mes</p>
          )}
        </div>
      </div>

      <div className="px-5 pb-1 grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-sm shrink-0" style={{ background: TREND_COLORS.absences }} />
            Faltas sobre lo contratado
          </p>
          <p className="text-[10.5px] text-gray-400 mt-0.5 mb-1">la pérdida — se mira, no se controla</p>
          <MiniBars points={absencePct} labels={labels} color={TREND_COLORS.absences} average={averageAbsences} highlight={worst} decimals={1} />
        </div>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-sm shrink-0" style={{ background: TREND_COLORS.recovery }} />
            Recuperación de esas faltas
          </p>
          <p className="text-[10.5px] text-gray-400 mt-0.5 mb-1">la palanca del centro — reprogramar</p>
          <MiniBars points={recoveryPct} labels={labels} color={TREND_COLORS.recovery} average={averageRecovery} highlight={worst} />
        </div>
      </div>

      {/* Lo único con lo que se puede hacer algo: qué mes se perdió más y por qué */}
      <div className="px-5 py-3 mt-1 bg-gray-50/70 border-t border-gray-100">
        <p className="text-[11px] text-gray-500 leading-relaxed">
          <span className="font-semibold text-gray-700 capitalize">{MONTH_FULL[rows[worst].month]}</span> fue el mes de
          mayor pérdida neta: <span className="font-semibold text-gray-700 tabular-nums">{comma(netLoss[worst], 1)}%</span> de
          los turnos contratados quedaron sin asistir ni recuperar
          {' '}({comma(absencePct[worst], 1)}% de faltas y solo {comma(recoveryPct[worst], 0)}% recuperadas).
          {rows.length > 1 && averageRecovery != null && recoveryPct[last] > averageRecovery + 2 && ' Este mes la recuperación está por encima del promedio.'}
          {rows.length > 1 && averageRecovery != null && recoveryPct[last] < averageRecovery - 2 && ' Este mes la recuperación está por debajo del promedio.'}
        </p>
      </div>
    </Card>
  )
}
