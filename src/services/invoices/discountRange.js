// Pure helpers for plan-discount month-range selection/validation.
// A month is identified by its ordinal: year * 12 + month (month is 0-indexed).
// Removal of a discount goes straight through the RPC (percent 0); this validator
// only covers applying a real discount, so percent must be between 1 and 100.

export function ordinalOf(year, month) {
  return year * 12 + month
}

// Invoice is eligible for a discount only while it is neither paid nor invoiced.
export function isEligible(invoice) {
  return invoice?.paymentStatus === 'pending' && invoice?.invoiceStatus === 'pending'
}

export function eligibleMonths(invoices) {
  return (invoices || [])
    .filter(isEligible)
    .slice()
    .sort((a, b) => ordinalOf(a.year, a.month) - ordinalOf(b.year, b.month))
}

// Validate a discount application range. Returns { valid, months } or { valid: false, error }.
export function validateDiscountRange(invoices, { startYear, startMonth, endYear, endMonth, percent }) {
  const pct = Number(percent)
  if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
    return { valid: false, error: 'El porcentaje debe estar entre 1 y 100' }
  }

  const startOrd = ordinalOf(startYear, startMonth)
  const endOrd = ordinalOf(endYear, endMonth)
  if (endOrd < startOrd) {
    return { valid: false, error: 'El mes de fin debe ser posterior o igual al de inicio' }
  }

  const byOrdinal = new Map((invoices || []).map(inv => [ordinalOf(inv.year, inv.month), inv]))
  const months = []
  for (let ord = startOrd; ord <= endOrd; ord++) {
    const inv = byOrdinal.get(ord)
    if (!inv || !isEligible(inv)) {
      return { valid: false, error: 'El rango debe ser consecutivo y todos los meses deben estar sin cobrar ni facturar' }
    }
    months.push(inv)
  }

  return { valid: true, months }
}

// ── Corridas de descuento suelto ────────────────────────────────────────────
// Un descuento suelto no es una entidad: es el discount_percent de cada mes sin
// promo. Se agrupa en corridas (tramos, acuerdos): meses seguidos del mismo cliente
// con el mismo % y el mismo motivo. Es la regla del dashboard v2
// (benefitsView.discountRuns) y la que usa la ficha para editar el motivo del tramo
// entero (set_discount_reason exige que todos los meses tengan descuento suelto).

const reasonKey = reason => reason || null

// El mes tiene un descuento suelto: discount_percent > 0 y no es de una promo.
export function hasLooseDiscount(row) {
  return !!row && !row.promoId && Number(row.discountPercent) > 0
}

// ¿El mes b sigue la corrida cuyo último mes es a? Mismo cliente, el mes siguiente
// (un mes que falta es un hueco), los dos con descuento suelto, el mismo % y el mismo
// motivo (null y '' son lo mismo: sin motivo).
export function continuesDiscountRun(a, b) {
  return hasLooseDiscount(a) && hasLooseDiscount(b)
    && (a.clientId ?? null) === (b.clientId ?? null)
    && ordinalOf(b.year, b.month) === ordinalOf(a.year, a.month) + 1
    && Number(a.discountPercent) === Number(b.discountPercent)
    && reasonKey(a.discountReason) === reasonKey(b.discountReason)
}

// La corrida de descuento suelto que contiene el mes (invoices de un cliente), o null
// si ese mes no tiene descuento suelto.
export function discountRunAround(invoices, year, month) {
  const byOrdinal = new Map((invoices || []).map(inv => [ordinalOf(inv.year, inv.month), inv]))
  const ord = ordinalOf(year, month)
  const here = byOrdinal.get(ord)
  if (!hasLooseDiscount(here)) return null

  let startOrd = ord
  let endOrd = ord
  while (continuesDiscountRun(byOrdinal.get(startOrd - 1), byOrdinal.get(startOrd))) startOrd--
  while (continuesDiscountRun(byOrdinal.get(endOrd), byOrdinal.get(endOrd + 1))) endOrd++

  return {
    startYear: Math.floor(startOrd / 12),
    startMonth: startOrd % 12,
    endYear: Math.floor(endOrd / 12),
    endMonth: endOrd % 12,
    months: endOrd - startOrd + 1,
    percent: Number(here.discountPercent),
    reason: reasonKey(here.discountReason)
  }
}
