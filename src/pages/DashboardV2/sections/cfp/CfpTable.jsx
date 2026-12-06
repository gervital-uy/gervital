import { useState } from 'react'
import { Link } from 'react-router-dom'
import { OpenNewWindow } from 'iconoir-react'
import Card from '../../../../components/ui/Card'
import { openInvoicePdf } from '../../../../services/biller/billerService'
import Avatar from '../../ui/Avatar'
import Chip from '../../ui/Chip'
import { DASH, formatShortDate, money, plural } from '../../format'
import { isBrokenPackage, paymentOffset, rowAmount } from '../../../../services/dashboardV2/padron'
import {
  benefitOf, collectionChips, collectionDetail, conceptOf, holderOf, invoiceChips, invoiceDetail, isStruck
} from './cfpText'
import PaymentDateCell from './PaymentDateCell'

const COLUMNS = {
  collection: [
    { label: 'Cliente', width: '25%', cls: 'px-4' },
    { label: 'Estado', width: '12%', cls: 'px-2' },
    { label: 'Detalle de transferencia', width: '30%', cls: 'px-2' },
    { label: 'Monto', width: '12%', cls: 'px-3 text-right tracking-normal' },
    { label: 'Fecha de pago', width: '140px', cls: 'px-2 text-center' },
    // El botón más ancho ("Marcar cobrado") necesita su ancho fijo.
    { label: 'Acción', width: '140px', cls: 'px-3 text-center tracking-normal' }
  ],
  invoicing: [
    { label: 'Cliente', width: '27%', cls: 'px-4' },
    { label: 'Estado', width: '21%', cls: 'px-2' },
    { label: 'Comprobante', width: '37%', cls: 'px-2' },
    { label: 'Monto', width: '15%', cls: 'px-3 text-right tracking-normal' },
    { label: 'Acción', width: '120px', cls: 'px-3 text-center tracking-normal' }
  ]
}

const OFFSET_CLS = { anticipado: 'text-blue-600', atrasado: 'text-amber-600' }

function PaymentDate({ row, year, month, actions }) {
  if (row.paymentStatus === 'paid') {
    const offset = paymentOffset(row.paidDate, year, month)
    return (
      <>
        <span className="block text-[12px] text-gray-600 tabular-nums">{formatShortDate(row.paidDate)}</span>
        {offset && <span className={`text-[10px] font-medium ${OFFSET_CLS[offset]}`}>{offset}</span>}
      </>
    )
  }
  if (row.paymentStatus === 'prepaid' && row.promoPaidDate) {
    return (
      <>
        <span className="block text-[12px] text-gray-600 tabular-nums">{formatShortDate(row.promoPaidDate)}</span>
        <span className="text-[10px] text-blue-600">pago del paquete</span>
      </>
    )
  }
  if (actions?.canCollect(row)) {
    const value = actions.dates[row.id] || ''
    const invalid = !!value && !!actions.dateError(row)
    const offset = paymentOffset(value, year, month)
    return (
      <>
        <PaymentDateCell
          value={value}
          min={actions.dateWindow.min}
          max={actions.dateWindow.max}
          disabled={actions.busy}
          invalid={invalid}
          onChange={v => actions.onDate(row.id, v)}
          label={`Fecha de pago de ${row.firstName} ${row.lastName}`}
        />
        {invalid
          ? <span className="block mt-0.5 text-[10px] font-medium text-rose-600">fuera de rango</span>
          : offset && <span className={`block mt-0.5 text-[10px] font-medium ${OFFSET_CLS[offset]}`}>pago {offset}</span>}
      </>
    )
  }
  return <span className="text-[12px] text-gray-300">{DASH}</span>
}

// El comprobante emitido abre el PDF de Biller en otra pestaña, como "Ver PDF" en la
// ficha del cliente.
function InvoicePdfLink({ row, year, month }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const text = invoiceDetail(row)

  const open = async e => {
    e.stopPropagation()
    setLoading(true)
    setError(null)
    try {
      await openInvoicePdf(row.id, year, month)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={open}
        disabled={loading}
        title={text}
        className="group/pdf flex items-center gap-1.5 max-w-full min-w-0 text-left text-[13px] text-gray-700 hover:text-emerald-700 focus-visible:text-emerald-700 focus:outline-none transition-colors disabled:cursor-wait disabled:text-gray-400"
      >
        <span className="truncate group-hover/pdf:underline group-focus-visible/pdf:underline">{text}</span>
        <OpenNewWindow
          aria-hidden="true"
          className={`w-3.5 h-3.5 shrink-0 transition-opacity ${loading ? 'opacity-100 animate-pulse' : 'opacity-0 group-hover/pdf:opacity-100 group-focus-visible/pdf:opacity-100'}`}
        />
      </button>
      {error && <span className="block text-[10px] font-medium text-rose-600" title={error}>no se pudo abrir el PDF</span>}
    </>
  )
}

// Facturación: emitir lo cobrado y listo; lo demás dice por qué no (y dónde se
// resuelve) en el título.
function IssueAction({ row, actions }) {
  if (row.invoiceStatus === 'invoiced') {
    return <span className="text-[11.5px] text-gray-400" title="Una factura emitida no se borra: se anula desde la ficha del cliente, con una nota de crédito">emitida</span>
  }
  if (actions.canIssue(row)) {
    const failure = actions.failures[row.id]
    return (
      <>
        <button
          type="button"
          onClick={e => { e.stopPropagation(); actions.onIssueRow(row) }}
          disabled={actions.busy}
          className="text-[12px] font-semibold text-emerald-700 hover:text-emerald-800 rounded-lg border border-emerald-200 px-2.5 py-1 hover:bg-emerald-50 transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
        >
          {row.emitError ? 'Reintentar' : 'Emitir'}
        </button>
        {failure && <span className="block mt-0.5 text-[10px] font-medium text-rose-600" title={failure}>no se emitió</span>}
      </>
    )
  }
  if (row.billable > 0 && !row.isCollected) {
    return <span className="text-[11.5px] text-gray-400" title="Sin cobro no hay factura: primero se registra el cobro en Cobranza">falta cobrar</span>
  }
  if (row.block) return <span className="text-[12px] text-gray-300" title={row.block.detail}>{DASH}</span>
  return <span className="text-[12px] text-gray-300">{DASH}</span>
}

function RowAction({ row, actions }) {
  if (actions.canCollect(row)) {
    const dateError = actions.dateError(row)
    const failure = actions.failures[row.id]
    return (
      <>
        <button
          type="button"
          onClick={e => { e.stopPropagation(); actions.onPayRow(row) }}
          disabled={actions.busy || !!dateError}
          title={dateError || undefined}
          className="text-[12px] font-semibold text-emerald-700 hover:text-emerald-800 rounded-lg border border-emerald-200 px-2.5 py-1 hover:bg-emerald-50 transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
        >
          {row.promoIndex === 1 ? 'Cobrar paquete' : 'Marcar cobrado'}
        </button>
        {failure && <span className="block mt-0.5 text-[10px] font-medium text-rose-600" title={failure}>no se registró</span>}
      </>
    )
  }
  const broken = isBrokenPackage(row)
  if (row.paymentStatus === 'paid' || broken) {
    const block = actions.revertBlock(row)
    if (block && row.invoiceStatus === 'invoiced') return <span className="text-[11.5px] text-gray-400" title={block}>facturada</span>
    if (block) return <span className="text-[12px] text-gray-300" title={block}>{DASH}</span>
    return (
      <button
        type="button"
        onClick={e => { e.stopPropagation(); actions.onRevert(row) }}
        disabled={actions.busy}
        className={`text-[12px] transition-colors disabled:opacity-40 ${broken ? 'font-semibold text-rose-600 hover:text-rose-700' : 'text-gray-400 hover:text-rose-600'}`}
      >
        {broken ? 'Deshacer paquete' : 'Revertir'}
      </button>
    )
  }
  if (row.paymentStatus === 'pending' && row.invoiceStatus === 'invoiced') {
    return <span className="text-[12px] text-gray-300" title="Tiene factura emitida sin cobro registrado: registrar el cobro desde acá pisaría el monto facturado">{DASH}</span>
  }
  return <span className="text-[12px] text-gray-300">{DASH}</span>
}

// El padrón del mes. Con `actions` se trabaja desde acá: en Cobranza, fecha por
// fila, selección y revertir; en Facturación, emitir una o varias. El nombre lleva a
// la ficha del cliente.
export default function CfpTable({ domain, rows, year, month, actions }) {
  const isCollection = domain === 'collection'
  const columns = COLUMNS[domain].filter(c => actions || c.label !== 'Acción')
  const selectedRows = actions ? rows.filter(r => actions.selected.has(r.id) && actions.canSelect(r)) : []
  const selectedTotal = selectedRows.reduce((s, r) => s + (isCollection ? r.due : r.billable), 0)
  const ready = (isCollection && actions?.ready) || []

  return (
    // overflow-clip y no overflow-hidden: recorta las esquinas sin volverse el
    // contenedor de scroll, así la barra de selección queda pegada al pie de la ventana.
    <Card className="rounded-2xl border-gray-100 shadow-[0_1px_2px_rgba(16,24,40,0.04)] overflow-clip">
      {/* Cobros preparados: cada fila se registra con la fecha que se le cargó, así
          que no hace falta seleccionar nada. */}
      {isCollection && ready.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-emerald-100 bg-emerald-50/60 px-5 py-2.5">
          <span className="text-[12.5px] text-emerald-900">
            <span className="font-semibold tabular-nums">{ready.length}</span>
            {ready.length === 1 ? ' cobro con fecha cargada' : ' cobros con fecha cargada'}
            <span className="text-emerald-700"> · </span>
            <span className="font-semibold tabular-nums">{money(ready.reduce((s, r) => s + r.due, 0))}</span>
            {actions.hiddenReady > 0 && <span className="text-emerald-700"> · {actions.hiddenReady} fuera de este filtro</span>}
            {actions.outOfRange > 0 && <span className="text-rose-600"> · {plural(actions.outOfRange, 'fecha fuera de rango', 'fechas fuera de rango')}</span>}
          </span>
          <button
            type="button"
            onClick={actions.onClearDates}
            disabled={actions.busy}
            className="text-[11.5px] text-emerald-800/70 hover:text-emerald-900 underline decoration-emerald-300 disabled:opacity-40"
          >
            Vaciar fechas
          </button>
          <button
            type="button"
            onClick={actions.onPayReady}
            disabled={actions.busy}
            className="ml-auto rounded-xl bg-emerald-600 px-4 py-2 text-[12.5px] font-semibold text-white shadow-sm hover:bg-emerald-700 transition-colors disabled:opacity-60"
          >
            {actions.writing ? 'Registrando…' : `Marcar cobrados (${ready.length})`}
          </button>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className={`w-full text-left table-fixed ${isCollection ? 'min-w-[900px]' : actions ? 'min-w-[760px]' : 'min-w-[640px]'}`}>
          <colgroup>
            {columns.map(c => <col key={c.label} style={{ width: c.width }} />)}
          </colgroup>
          <thead>
            <tr className="bg-gray-50/70 text-[11px] uppercase tracking-wide text-gray-400">
              {columns.map(c => <th key={c.label} scope="col" className={`${c.cls} py-2.5 font-semibold`}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {rows.length === 0 && (
              <tr><td colSpan={columns.length} className="px-4 py-10 text-center text-sm text-gray-400">No hay clientes en este filtro</td></tr>
            )}
            {rows.map(r => {
              const chips = isCollection ? collectionChips(r) : invoiceChips(r)
              const benefit = isCollection ? null : benefitOf(r)
              const struck = isStruck(r, domain)
              const selectable = !!actions?.canSelect(r)
              const isSelected = selectable && actions.selected.has(r.id)
              const name = `${r.firstName} ${r.lastName}`
              return (
                <tr
                  key={r.id}
                  onClick={selectable && !actions.busy ? () => actions.onToggle(r.id) : undefined}
                  className={`text-[13px] transition-colors ${selectable ? 'cursor-pointer' : ''} ${
                    isSelected ? 'bg-emerald-50/70 shadow-[inset_3px_0_0_0_#059669]' : 'hover:bg-gray-50/70'
                  }`}
                >
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {selectable && (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          disabled={actions.busy}
                          onClick={e => e.stopPropagation()}
                          onChange={() => actions.onToggle(r.id)}
                          aria-label={`Seleccionar a ${name}`}
                          className="w-3.5 h-3.5 shrink-0 accent-emerald-600 cursor-pointer"
                        />
                      )}
                      <Avatar firstName={r.firstName} lastName={r.lastName} avatarUrl={r.avatarUrl} />
                      <Link
                        to={`/clientes/${r.id}`}
                        onClick={e => e.stopPropagation()}
                        className="font-medium text-gray-800 truncate hover:text-emerald-700 hover:underline"
                      >
                        {name}
                      </Link>
                    </div>
                  </td>
                  <td className="px-2 py-2.5">
                    <div className="flex flex-wrap items-center gap-1">
                      {chips.map(m => <Chip key={m.label} meta={m} />)}
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-[12px] text-gray-500">
                    {isCollection ? (
                      <>
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="truncate min-w-[6rem] text-[13px] text-gray-900 font-medium" title={holderOf(r)}>{holderOf(r)}</span>
                          <span className="min-w-0 truncate"><Chip meta={conceptOf(r)} /></span>
                        </div>
                        <span className="block truncate mt-0.5 text-[11px] text-gray-400" title={collectionDetail(r)}>{collectionDetail(r)}</span>
                      </>
                    ) : (
                      <>
                        {r.invoiceStatus === 'invoiced' && r.billerId
                          ? <InvoicePdfLink row={r} year={year} month={month} />
                          : <span className="block truncate text-[13px] text-gray-700" title={invoiceDetail(r)}>{invoiceDetail(r)}</span>}
                        {benefit && (
                          <span className="flex items-center gap-1.5 mt-0.5 min-w-0">
                            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: benefit.color }} />
                            <span className="truncate text-[11px] text-gray-400">{benefit.label}</span>
                          </span>
                        )}
                      </>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-gray-900">
                    {struck
                      ? <span className="text-gray-400 line-through font-normal">{money(r.amount)}</span>
                      : money(rowAmount(r, domain))}
                  </td>
                  {isCollection && (
                    <td className="px-2 py-2.5 text-center">
                      <PaymentDate row={r} year={year} month={month} actions={actions} />
                    </td>
                  )}
                  {actions && (
                    <td className="px-3 py-2.5 text-center">
                      {isCollection ? <RowAction row={r} actions={actions} /> : <IssueAction row={r} actions={actions} />}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Barra de la selección: en Cobranza registra todo con una misma fecha; en
          Facturación abre el lote con esas facturas. */}
      {selectedRows.length > 0 && (
        <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-gray-100 bg-gray-50/90 px-5 py-3 backdrop-blur">
          <span className="text-[13px] text-gray-600">
            {plural(selectedRows.length, 'cliente', 'clientes')} ·{' '}
            <span className="font-semibold tabular-nums text-gray-900">{money(selectedTotal)}</span>
          </span>
          <button type="button" onClick={actions.onClearSelection} disabled={actions.busy} className="text-[12px] text-gray-500 hover:text-gray-700 disabled:opacity-40">
            Limpiar
          </button>
          <button
            type="button"
            onClick={() => (isCollection ? actions.onPaySelected(selectedRows) : actions.onIssueSelected(selectedRows))}
            disabled={actions.busy}
            className="ml-auto rounded-xl bg-emerald-600 px-4 py-2 text-[13px] font-semibold text-white hover:bg-emerald-700 transition-colors disabled:opacity-60"
          >
            {isCollection ? `Registrar cobro (${selectedRows.length})` : `Emitir facturas (${selectedRows.length})`}
          </button>
        </div>
      )}
    </Card>
  )
}
