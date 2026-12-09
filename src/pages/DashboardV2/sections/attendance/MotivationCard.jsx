import { useState } from 'react'
import Card from '../../../../components/ui/Card'
import InfoButton from '../../explain/InfoButton'
import MetricTabs from '../../ui/MetricTabs'
import { inkOn } from '../../ui/colors'
import { plural } from '../../format'
import { MOTIVATION_UNKNOWN } from '../../../../services/dashboardV2/attendanceView'
import { CARD, MOTIVATION_META, MOTIVATION_TABS, MOTIVATION_TILES, comma } from './attendanceText'

const share = (row, level) => (row.n > 0 ? (row[level] / row.n) * 100 : 0)

function Segment({ row, level, left, width, radius }) {
  if (width <= 0.4) return null
  const meta = MOTIVATION_META[level]
  return (
    <div className="absolute top-0 bottom-0 group" style={{ left: `${left}%`, width: `${width}%` }}>
      <div className="absolute inset-y-0 left-0 flex items-center justify-center overflow-hidden" style={{ right: 2, background: meta.color, borderRadius: radius }}>
        {width > 7 && (
          <span className="text-[10.5px] font-semibold tabular-nums" style={{ color: inkOn(meta.color) }}>{row[level]}</span>
        )}
      </div>
      <span className="pointer-events-none absolute left-1/2 bottom-full mb-1.5 -translate-x-1/2 z-30 hidden group-hover:block whitespace-nowrap rounded-md bg-gray-900 text-white text-[10.5px] px-2 py-1 shadow-lg">
        {meta.label} · {plural(row[level], 'usuario', 'usuarios')} · {Math.round(share(row, level))}%
      </span>
    </div>
  )
}

// Barra apilada divergente: el eje va en el borde entre Baja y el resto, porque la
// pregunta del centro es cuánta gente está baja. Quien no tiene ningún informe con
// nivel va en gris al final ("Sin dato"). m: attendanceView.motivation().
export default function MotivationCard({ m, monthLabel }) {
  const [dimension, setDimension] = useState('cognitiveLevel')
  if (!m || !m.total) return null

  const unknown = m.byLevel[MOTIVATION_UNKNOWN] || 0
  const tiles = unknown > 0 ? [...MOTIVATION_TILES, MOTIVATION_UNKNOWN] : MOTIVATION_TILES
  const rows = [
    { key: '__portfolio', label: 'Cartera', n: m.total, ...m.byLevel, strong: true },
    ...(m.byDimension[dimension] || [])
  ]
  const right = r => share(r, 'media') + share(r, 'alta') + share(r, MOTIVATION_UNKNOWN)
  const maxLeft = Math.max(1, ...rows.map(r => share(r, 'baja')))
  const maxRight = Math.max(1, ...rows.map(right))
  const k = 100 / (maxLeft + maxRight)
  const zero = maxLeft * k

  return (
    <Card role="group" aria-label="Motivación con Gervital" className={CARD}>
      <div className="px-5 pt-5 pb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-gray-900 flex items-center gap-1.5">
            Motivación con Gervital
            <InfoButton id="motivation" />
          </h3>
          <p className="text-xs text-gray-400 mt-0.5">
            <span className="capitalize">{monthLabel}</span> · {plural(m.total, 'usuario activo', 'usuarios activos')}
          </p>
        </div>
        <MetricTabs options={MOTIVATION_TABS} value={dimension} onChange={setDimension} label="Corte de la motivación" />
      </div>

      {/* Los niveles con su tamaño, y al lado el único dato que valida el campo contra la
          conducta: cuánto asiste cada nivel. En el orden de las barras */}
      <div className={`px-5 pb-4 grid gap-3 ${tiles.length > 3 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
        {tiles.map(level => {
          const meta = MOTIVATION_META[level]
          const count = m.byLevel[level] || 0
          const rate = m.attendance[level]
          return (
            <div key={level} className="rounded-xl border border-gray-100 px-3.5 py-3">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ background: meta.color }} />
                <span className="text-[11.5px] font-medium text-gray-600">{meta.label}</span>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-1.5 mt-1">
                <span className="text-[22px] font-semibold tracking-tight tabular-nums text-gray-900">{count}</span>
                <span className="text-[11px] text-gray-400 tabular-nums">{comma((count / m.total) * 100, 0)}% de la cartera</span>
              </div>
              <p className="text-[11px] text-gray-400 mt-2 pt-2 border-t border-gray-50 tabular-nums">
                asisten el {rate == null ? '—' : `${comma(rate * 100, 0)}%`} de lo pactado
              </p>
            </div>
          )
        })}
      </div>

      <div className="px-5 pb-1">
        {/* El eje, rotulado una vez */}
        <div className="grid grid-cols-[minmax(104px,auto)_minmax(0,1fr)] gap-x-4 items-end pb-1.5">
          <span />
          <div className="relative h-3 text-[9.5px] uppercase tracking-wide text-gray-400">
            <span className="absolute top-0 whitespace-nowrap" style={{ right: `${100 - zero}%`, paddingRight: 6 }}>baja</span>
            <span className="absolute top-0 whitespace-nowrap" style={{ left: `${zero}%`, paddingLeft: 6 }}>media y alta</span>
          </div>
        </div>

        {rows.map(r => (
          <div key={r.key} className={`grid grid-cols-[minmax(104px,auto)_minmax(0,1fr)] gap-x-4 items-center ${r.strong ? 'pb-3 mb-1 border-b border-gray-100' : 'py-[7px]'}`}>
            <div className="flex items-baseline gap-1.5 min-w-0">
              <span className={`text-[12.5px] truncate ${r.strong ? 'font-semibold text-gray-900' : 'text-gray-700'}`}>{r.label}</span>
              <span className="text-[11px] text-gray-400 tabular-nums shrink-0">{r.n}</span>
            </div>
            <div className="relative" style={{ height: r.strong ? 20 : 16 }}>
              <div className="absolute w-px bg-gray-200" style={{ left: `${zero}%`, top: -8, bottom: -8 }} />
              <Segment row={r} level="baja" left={zero - share(r, 'baja') * k} width={share(r, 'baja') * k} radius="4px 0 0 4px" />
              <Segment row={r} level="media" left={zero} width={share(r, 'media') * k} radius={share(r, 'alta') + share(r, MOTIVATION_UNKNOWN) === 0 ? '0 4px 4px 0' : 0} />
              <Segment row={r} level="alta" left={zero + share(r, 'media') * k} width={share(r, 'alta') * k} radius={share(r, MOTIVATION_UNKNOWN) === 0 ? '0 4px 4px 0' : 0} />
              <Segment row={r} level={MOTIVATION_UNKNOWN} left={zero + (share(r, 'media') + share(r, 'alta')) * k} width={share(r, MOTIVATION_UNKNOWN) * k} radius="0 4px 4px 0" />
            </div>
          </div>
        ))}
      </div>

      <div className="px-5 py-3 mt-2 border-t border-gray-100 flex flex-wrap gap-x-7 gap-y-1 text-[11.5px] text-gray-500">
        <span>
          Revisiones del mes: <span className="font-semibold text-teal-700 tabular-nums">{m.up} subieron</span> de nivel y
          {' '}<span className="font-semibold text-rose-600 tabular-nums">{m.down} bajaron</span>.
        </span>
        {m.exitsYear > 0 && (
          <span>
            De las {plural(m.exitsYear, 'baja', 'bajas')} del último año, <span className="font-semibold text-gray-700 tabular-nums">{m.exitsByLevel.baja}</span> estaban en nivel bajo al irse.
          </span>
        )}
      </div>
    </Card>
  )
}
