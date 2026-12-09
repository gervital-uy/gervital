import { useEffect, useState } from 'react'
import { NavArrowDown } from 'iconoir-react'
import Card from '../../../../components/ui/Card'
import InfoButton from '../../explain/InfoButton'
import MetricTabs from '../../ui/MetricTabs'
import Avatar from '../../ui/Avatar'
import { segmentColor } from '../../ui/colors'
import { MINUS, plural } from '../../format'
import { REASON_OTHER, SEGMENT_MIN_TURNS } from '../../../../services/dashboardV2/attendanceView'
import { CARD, SCHEDULE_SHORT, SEGMENT_COLORS, SEGMENT_TABS, comma, reasonMeta } from './attendanceText'

// El rótulo de un motivo en la fila de un cliente: el "otro motivo" va con su texto.
const chipLabel = r => (r.key === REASON_OTHER && r.text ? r.text : reasonMeta(r.key).label)

// Detalle de las faltas de un segmento. Va DEBAJO de la tabla y no en un modal: deja
// ver la fila que uno abrió al mismo tiempo que el detalle. Un segmento abierto a la vez.
function SegmentAbsencesPanel({ detail, title, monthLabel, onClose }) {
  if (!detail) return null
  if (!detail.rows.length) {
    return (
      <div className="mx-5 mb-5 rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-6 text-center">
        <p className="text-sm text-gray-400">Sin faltas en {title} este mes</p>
      </div>
    )
  }
  return (
    <div className="mx-5 mb-5 rounded-xl border border-gray-200 overflow-hidden">
      <div className="px-4 py-3 bg-gray-50/80 border-b border-gray-200 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12.5px] font-semibold text-gray-800">
            Faltas de {title}
            <span className="font-normal text-gray-400 capitalize"> · {monthLabel}</span>
          </p>
          <p className="text-[11px] text-gray-500 mt-0.5 tabular-nums">
            {plural(detail.total, 'falta', 'faltas')} · {plural(detail.people, 'usuario', 'usuarios')} ·{' '}
            <span className="text-gray-600">{detail.justified} con aviso</span> ·{' '}
            <span className="text-rose-600">{detail.unjustified} sin aviso</span> ·{' '}
            {detail.recovered} recuperadas
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 text-[11px] font-medium text-gray-400 hover:text-gray-700 hover:bg-white rounded-lg px-2 py-1 transition-colors"
        >
          Cerrar
        </button>
      </div>

      {/* El resumen por motivo va primero: es la lectura que decide */}
      <div className="px-4 py-3 border-b border-gray-100">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-2">Por motivo</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          {detail.summary.map(m => (
            <span key={m.key} className="inline-flex items-baseline gap-1.5 text-[11.5px]">
              <span className="w-2 h-2 rounded-sm shrink-0 self-center" style={{ background: reasonMeta(m.key).color }} />
              <span className="font-semibold tabular-nums text-gray-800">{m.turns}</span>
              <span className="text-gray-600">{reasonMeta(m.key).label}</span>
            </span>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] table-fixed">
          <thead>
            <tr className="bg-white text-[10.5px] uppercase tracking-wide text-gray-400 border-b border-gray-100">
              <th scope="col" className="px-4 py-2 font-semibold text-left">Usuario</th>
              <th scope="col" className="px-2 py-2 font-semibold text-right w-[56px] tracking-normal">Faltas</th>
              <th scope="col" className="px-2 py-2 font-semibold text-right w-[62px] tracking-normal">Sin aviso</th>
              <th scope="col" className="px-2 py-2 font-semibold text-right w-[60px] tracking-normal">Recup.</th>
              <th scope="col" className="px-4 py-2 font-semibold text-left">Motivos cargados en su ficha</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {detail.rows.map(f => (
              <tr key={f.clientId} className="text-[12.5px] hover:bg-gray-50/70 transition-colors align-top">
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar firstName={f.firstName} lastName={f.lastName} avatarUrl={f.avatarUrl} />
                    <div className="min-w-0">
                      <p className="font-medium text-gray-800 truncate">{f.firstName} {f.lastName}</p>
                      <p className="text-[10.5px] text-gray-400 truncate">
                        {f.frequency}× {(SCHEDULE_SHORT[f.schedule] || '').toLowerCase()} · tier {f.tier || '—'}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-2 py-2.5 text-right tabular-nums font-semibold text-gray-900">{f.absences}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">
                  <span className={f.unjustified > 0 ? 'text-rose-600 font-semibold' : 'text-gray-300'}>{f.unjustified}</span>
                </td>
                <td className="px-2 py-2.5 text-right tabular-nums text-gray-500">{f.recoveries || '—'}</td>
                <td className="px-4 py-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {f.reasons.map(r => (
                      <span key={`${r.key}:${r.text || ''}`} className="inline-flex items-baseline gap-1 rounded-md bg-gray-50 border border-gray-100 px-1.5 py-0.5 text-[11px] max-w-full">
                        <span className="w-1.5 h-1.5 rounded-full shrink-0 self-center" style={{ background: reasonMeta(r.key).color }} />
                        <span className="text-gray-600 break-words">{chipLabel(r)}</span>
                        {r.turns > 1 && <span className="font-semibold tabular-nums text-gray-800">×{r.turns}</span>}
                      </span>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// La tasa de asistencia abierta por plan, horario o tier. La barra codifica el DESVÍO
// contra la tasa del centro, no la tasa: todos los segmentos caen en pocos puntos.
// month: attendanceView.month(i); dimension y onDimension viven en la sección.
export default function SegmentAttendanceCard({ month, dimension, onDimension, monthLabel }) {
  const [open, setOpen] = useState(null)
  // Se cierra solo al cambiar de corte o de mes: la clave de un corte no significa nada en otro
  useEffect(() => { setOpen(null) }, [dimension, month])
  const rows = month.segments[dimension] || []
  const center = month.rate == null ? null : month.rate * 100
  const openRow = rows.find(r => r.key === open)
  const detail = open == null ? null : month.absencesOf(dimension, open)

  if (!rows.length) return null
  // La escala del desvío es simétrica alrededor de cero
  const top = Math.max(2, ...rows.map(r => Math.abs(r.deviation || 0))) * 1.15
  const rates = rows.map(r => r.rate).filter(r => r != null)
  const W = 88
  const half = W / 2

  return (
    <Card role="group" aria-label="Tasa de asistencia por segmento" className={`${CARD} overflow-hidden`}>
      <div className="px-5 pt-5 pb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-gray-900 flex items-center gap-1.5">
            Tasa de asistencia por segmento
            <InfoButton id="attendanceBySegment" />
          </h3>
          <p className="text-xs text-gray-400 mt-0.5">
            Turnos asistidos sobre contratados · centro {center == null ? '—' : `${center.toFixed(0)}%`}
          </p>
        </div>
        <MetricTabs options={SEGMENT_TABS} value={dimension} onChange={onDimension} label="Corte de la tasa de asistencia" />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[540px] table-fixed">
          <thead>
            <tr className="bg-gray-50/70 text-[11px] uppercase tracking-wide text-gray-400">
              <th scope="col" className="px-5 py-2.5 font-semibold text-left">Segmento</th>
              <th scope="col" className="px-2 py-2.5 font-semibold text-right w-[62px] tracking-normal">Turnos</th>
              <th scope="col" className="px-2 py-2.5 font-semibold text-right w-[58px] tracking-normal">Faltas</th>
              <th scope="col" className="px-2 py-2.5 font-semibold text-right w-[54px] tracking-normal">Tasa</th>
              <th scope="col" className="px-3 py-2.5 font-semibold text-center">vs centro</th>
              <th scope="col" className="px-2 py-2.5 font-semibold text-right w-[46px]"><span className="sr-only">Detalle</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {rows.map(f => {
              const thin = f.contracted < SEGMENT_MIN_TURNS
              const deviation = f.deviation || 0
              const length = (Math.abs(deviation) / top) * half
              const positive = deviation >= 0
              return (
                <tr key={f.key} className="text-[13px] hover:bg-gray-50/70 transition-colors">
                  <td className="px-5 py-2.5">
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-[3px] shrink-0" style={{ background: segmentColor(dimension, f.key) }} />
                      <span className="font-medium text-gray-800 truncate">{f.label}</span>
                    </span>
                    {thin && (
                      <span className="block text-[10.5px] text-amber-600 mt-0.5" title={`Con ${f.contracted} turnos, una sola falta mueve ${comma(100 / f.contracted, 1)} puntos`}>
                        pocos datos
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-gray-600">{f.contracted}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-gray-500">{f.absences}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums font-semibold text-gray-900">{f.rate == null ? '—' : `${f.rate.toFixed(0)}%`}</td>
                  <td className="px-2 py-2.5">
                    <div className="flex items-center gap-1.5 justify-center">
                      <svg viewBox={`0 0 ${W} 14`} width={W} height="14" className="shrink-0" aria-hidden="true">
                        <line x1={half} y1="1" x2={half} y2="13" stroke="#d1d5db" strokeWidth="1" />
                        <rect
                          x={positive ? half : half - length} y="3.5"
                          width={Math.max(1.5, length)} height="7" rx="1.5"
                          fill={positive ? SEGMENT_COLORS.positive : SEGMENT_COLORS.negative} fillOpacity={thin ? 0.3 : 0.85}
                        />
                      </svg>
                      <span className={`text-[11.5px] font-semibold tabular-nums whitespace-nowrap min-w-[46px] text-left ${thin ? 'text-gray-400' : positive ? 'text-teal-700' : 'text-rose-600'}`}>
                        {positive ? '+' : MINUS}{comma(Math.abs(deviation), 1)} pp
                      </span>
                    </div>
                  </td>
                  {/* Sin faltas no hay nada que abrir, y entonces no hay botón */}
                  <td className="px-2 py-2.5 text-right">
                    {f.absences > 0 ? (
                      <button
                        type="button"
                        onClick={() => setOpen(a => (a === f.key ? null : f.key))}
                        title={`Ver los usuarios y motivos de las ${f.absences} faltas de ${f.label}`}
                        aria-label={`Ver las faltas de ${f.label}`}
                        aria-expanded={open === f.key}
                        className={`inline-flex items-center justify-center w-7 h-7 rounded-lg border transition-colors ${
                          open === f.key
                            ? 'border-gray-900 bg-gray-900 text-white'
                            : 'border-gray-200 text-gray-400 hover:border-gray-300 hover:text-gray-700 hover:bg-gray-50'
                        }`}
                      >
                        <NavArrowDown className={`w-3.5 h-3.5 transition-transform ${open === f.key ? 'rotate-180' : ''}`} />
                      </button>
                    ) : (
                      <span className="text-[11px] text-gray-300">—</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {open != null && (
        <div className="pt-4">
          <SegmentAbsencesPanel detail={detail} title={openRow ? openRow.label : ''} monthLabel={monthLabel} onClose={() => setOpen(null)} />
        </div>
      )}

      <div className="px-5 py-2.5 bg-gray-50/70 border-t border-gray-100">
        <p className="text-[10.5px] text-gray-400 leading-snug">
          La barra mide la distancia a la tasa del centro, no la tasa: con todos los segmentos entre{' '}
          {rates.length ? `${Math.min(...rates).toFixed(0)}% y ${Math.max(...rates).toFixed(0)}%` : '—'},
          una barra de 0 a 100 los dibujaría a todos iguales. El botón de cada fila abre qué usuarios fueron
          esas faltas y con qué motivo quedaron cargadas en su ficha.
        </p>
      </div>
    </Card>
  )
}
