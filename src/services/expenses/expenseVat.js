// IVA de un gasto. El monto cargado es el total con IVA; el tipo dice cuánto
// de ese total es IVA. La base lo recalcula con el trigger expense_vat_sync
// (migración 097): esto replica el cálculo sólo para mostrar el desglose.

export const VAT_TYPE_OPTIONS = [
  { value: 'none', label: 'Sin IVA' },
  { value: 'vat_10', label: '10%' },
  { value: 'vat_22', label: '22%' },
  { value: 'custom', label: 'Libre' }
]

const RATES = { vat_10: 0.10, vat_22: 0.22 }

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100

const toNumber = (v) => {
  const n = typeof v === 'number' ? v : parseFloat(v)
  return Number.isFinite(n) ? n : 0
}

// IVA incluido en `amount` según el tipo. Para 'custom' es el monto escrito.
export function vatAmountFor(amount, vatType, customVat) {
  const total = toNumber(amount)
  if (vatType === 'custom') return round2(toNumber(customVat))
  const rate = RATES[vatType]
  if (!rate) return 0
  return round2(total - total / (1 + rate))
}

// Error de validación del IVA libre, o null si está bien.
export function vatError(amount, vatType, customVat) {
  if (vatType !== 'custom') return null
  const vat = toNumber(customVat)
  if (vat < 0) return 'El IVA no puede ser negativo'
  if (vat > toNumber(amount)) return 'El IVA no puede superar el monto total'
  return null
}

// Etiqueta corta para las cards: "IVA 22%", "IVA libre", o null si no tiene.
export function vatTypeLabel(vatType) {
  if (vatType === 'vat_10') return 'IVA 10%'
  if (vatType === 'vat_22') return 'IVA 22%'
  if (vatType === 'custom') return 'IVA libre'
  return null
}
