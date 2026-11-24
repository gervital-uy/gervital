// Meses que muestra el calendario de asistencia de la ficha del cliente.
//
// Un cliente regular tiene una fila de monthly_invoices por mes (ensure_client_months
// las crea desde el ingreso hasta hoy + 6 meses), y esas filas son sus meses.
// Beneficencia y a prueba no facturan: no tienen esas filas (o sólo las viejas, si
// antes eran regulares), pero la asistencia importa igual. Para ellos el rango sale
// del ingreso → hoy + 6 meses (o el mes de la baja), sumando las facturas que existan.

const MONTHS_AHEAD = 6

const ordinal = (year, month) => year * 12 + month
const fromOrdinal = (n) => ({ year: Math.floor(n / 12), month: n % 12 })
// 'YYYY-MM-DD' (o un timestamp ISO) → ordinal del mes, sin pasar por Date (zona horaria)
const ordinalOfDateStr = (str) => {
  const [y, m] = String(str).slice(0, 7).split('-').map(Number)
  return ordinal(y, m - 1)
}

/**
 * @param {{ client: object, invoices: Array, today?: Date }} params
 * @returns {Array<{ year: number, month: number, invoice: object|null }>} ordenado
 */
export function calendarMonths({ client, invoices, today = new Date() }) {
  const byOrdinal = new Map(invoices.map(inv => [ordinal(inv.year, inv.month), inv]))

  if (client?.isNonBillable && client.startDate) {
    const start = ordinalOfDateStr(client.startDate)
    const end = client.deletedAt
      ? ordinalOfDateStr(client.deactivationDate || client.deletedAt)
      : ordinal(today.getFullYear(), today.getMonth()) + MONTHS_AHEAD
    for (let n = start; n <= Math.max(start, end); n++) {
      if (!byOrdinal.has(n)) byOrdinal.set(n, null)
    }
  }

  return [...byOrdinal.entries()]
    .sort(([a], [b]) => a - b)
    .map(([n, invoice]) => ({ ...fromOrdinal(n), invoice }))
}
