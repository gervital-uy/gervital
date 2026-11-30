import { useId } from 'react'
import { todayStr } from '../../../../utils/date'

// Fecha con la que sale la factura (emisión y vencimiento). Arranca en el último día
// hábil del mes, pero se puede elegir cualquier otra: una fecha futura se avisa, no
// se bloquea.
export default function InvoiceDateField({ value, defaultDate, monthLabel, onChange, disabled, note }) {
  const id = useId()
  const future = value && value > todayStr()
  return (
    <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-3 py-2">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
          Fecha de emisión y vencimiento
        </label>
        <input
          id={id}
          type="date"
          value={value}
          onChange={e => onChange(e.target.value)}
          disabled={disabled}
          className="text-[13px] font-semibold text-gray-900 tabular-nums rounded-lg border border-emerald-200 bg-white px-2 py-1 cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 disabled:opacity-60 disabled:cursor-not-allowed"
        />
      </div>
      <p className="text-[11px] text-gray-500 mt-1.5 leading-relaxed">
        {value === defaultDate
          ? `Último día hábil de ${monthLabel}, la fecha por defecto.`
          : (
            <>
              Por defecto es el último día hábil de {monthLabel}.{' '}
              {!disabled && (
                <button type="button" onClick={() => onChange(defaultDate)} className="font-medium text-emerald-700 underline decoration-emerald-300 hover:text-emerald-800">
                  Volver a esa fecha
                </button>
              )}
            </>
          )}
        {note && ` ${note}`}
      </p>
      {!value && <p className="text-[11px] font-medium text-amber-700 mt-1">Elegí una fecha para emitir.</p>}
      {future && <p className="text-[11px] font-medium text-amber-700 mt-1">Es posterior a hoy: la factura sale con fecha futura.</p>}
    </div>
  )
}
