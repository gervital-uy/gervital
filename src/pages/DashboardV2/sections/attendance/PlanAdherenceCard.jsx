import Card from '../../../../components/ui/Card'
import InfoButton from '../../explain/InfoButton'
import Avatar from '../../ui/Avatar'
import { MINUS, plural } from '../../format'
import { ADHERENCE_DROP_PP } from '../../../../services/dashboardV2/attendanceView'
import { BAND_LABELS, CARD, MOTIVATION_META, SCHEDULE_SHORT, monthRangeLabel } from './attendanceText'

const signalPill = f => (f.signals.includes('drop')
  ? { text: 'cayó', className: 'bg-rose-50 text-rose-700' }
  : { text: 'bajo', className: 'bg-amber-50 text-amber-700' })

// Adherencia al plan: el titular es un CONTEO de personas, no una tasa. La tabla
// muestra siempre las adherencias más bajas, con las alertas arriba: al lado de cada
// una va la base de la propia persona. ad: attendanceView.adherence().
export default function PlanAdherenceCard({ ad, monthLabel }) {
  if (!ad) return null
  const n = ad.alerts.length

  return (
    <Card role="group" aria-label="Adherencia al plan" className={`${CARD} overflow-hidden`}>
      <div className="px-5 pt-5 pb-4 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-gray-900 flex items-center gap-1.5">
            Adherencia al plan
            <InfoButton id="adherence" />
          </h3>
          <p className="text-xs text-gray-400 mt-0.5 capitalize">
            {monthLabel}
            <span className="normal-case"> · {plural(ad.measurable, 'usuario medible', 'usuarios medibles')}</span>
            {ad.baseMonths.length
              ? <span className="normal-case"> · base <span className="capitalize">{monthRangeLabel(ad.baseMonths)}</span></span>
              : <span className="normal-case"> · sin meses previos para comparar</span>}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-[11px] text-gray-400">Para llamar</p>
          <p className={`text-2xl font-semibold tracking-tight tabular-nums ${n > 0 ? 'text-rose-600' : 'text-gray-900'}`}>{n}</p>
          <p className="text-[11px] text-gray-400 tabular-nums">centro {ad.center == null ? '—' : `${ad.center.toFixed(0)}%`}</p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[600px] table-fixed">
          <thead>
            <tr className="bg-gray-50/70 text-[11px] uppercase tracking-wide text-gray-400">
              <th scope="col" className="px-5 py-2.5 font-semibold text-left">Usuario</th>
              <th scope="col" className="px-2 py-2.5 font-semibold text-left w-[116px]">Plan</th>
              <th scope="col" className="px-2 py-2.5 font-semibold text-center w-[86px] tracking-normal">Adherencia</th>
              <th scope="col" className="px-2 py-2.5 font-semibold text-center w-[78px] tracking-normal">Su base</th>
              <th scope="col" className="px-2 py-2.5 font-semibold text-center w-[70px] tracking-normal">Faltas</th>
              <th scope="col" className="px-3 py-2.5 font-semibold text-center w-[92px]">Señal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {ad.shown.length === 0 && (
              <tr><td colSpan={6} className="px-5 py-10 text-center text-sm text-gray-400">
                Nadie con asistencia suficiente para medir este mes
              </td></tr>
            )}
            {ad.shown.map(f => {
              const pill = f.signals.length ? signalPill(f) : null
              return (
                <tr key={f.clientId} className={`text-[13px] transition-colors ${f.signals.length ? 'bg-rose-50/40 hover:bg-rose-50/70' : 'hover:bg-gray-50/70'}`}>
                  <td className="px-5 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar firstName={f.firstName} lastName={f.lastName} avatarUrl={f.avatarUrl} />
                      <div className="min-w-0">
                        <p className="font-medium text-gray-800 truncate">{f.firstName} {f.lastName}</p>
                        <p className="text-[11px] text-gray-400 truncate">
                          Tier {f.tier || '—'} · motivación {(MOTIVATION_META[f.level]?.label || '').toLowerCase()}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-2.5">
                    <span className="text-[12px] text-gray-600 leading-snug block">
                      {f.frequency}× {(SCHEDULE_SHORT[f.schedule] || '').toLowerCase()}
                    </span>
                    <span className="text-[10.5px] text-gray-400">
                      {f.band ? BAND_LABELS[f.band] : 'sin traslado'}
                    </span>
                  </td>
                  <td className="px-2 py-2.5 text-center">
                    <span className="text-[14px] font-semibold tabular-nums text-gray-900">{f.pct.toFixed(0)}%</span>
                  </td>
                  <td className="px-2 py-2.5 text-center">
                    {f.base == null
                      ? <span className="text-[12px] text-gray-300">—</span>
                      : (
                        <>
                          <span className="text-[12px] tabular-nums text-gray-500">{f.base.toFixed(0)}%</span>
                          <span className={`block text-[10.5px] font-medium tabular-nums ${f.drop >= ADHERENCE_DROP_PP ? 'text-rose-600' : f.drop > 0 ? 'text-gray-400' : 'text-teal-700'}`}>
                            {f.drop > 0 ? MINUS : '+'}{Math.abs(f.drop).toFixed(0)} pp
                          </span>
                        </>
                      )}
                  </td>
                  <td className="px-2 py-2.5 text-center">
                    <span className="text-[12px] tabular-nums text-gray-600">{f.absences}</span>
                    <span className="text-[10.5px] text-gray-400"> / {f.contracted}</span>
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    {pill
                      ? <span className={`text-[11px] font-semibold rounded-full px-2 py-0.5 ${pill.className}`}>{pill.text}</span>
                      : <span className="text-[11px] text-gray-300">estable</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* La accesibilidad es una barrera de uso documentada en centros de día. Va con el
          número de usuarios al lado: con dos personas en una banda el porcentaje es una anécdota */}
      <div className="px-5 py-3.5 bg-gray-50/70 border-t border-gray-100">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-2">
          Adherencia por banda de traslado
        </p>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {ad.bands.map(b => (
            <div key={b.key} className="flex items-baseline gap-1.5">
              <span className="text-[11px] text-gray-500">{b.band ? BAND_LABELS[b.band] : 'Sin traslado'}</span>
              <span className="text-[13px] font-semibold tabular-nums text-gray-900">{b.pct == null ? '—' : `${b.pct.toFixed(0)}%`}</span>
              <span className="text-[10.5px] text-gray-400 tabular-nums">({b.people})</span>
            </div>
          ))}
        </div>
      </div>
    </Card>
  )
}
