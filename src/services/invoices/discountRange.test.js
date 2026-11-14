import {
  ordinalOf, eligibleMonths, validateDiscountRange, hasLooseDiscount, continuesDiscountRun, discountRunAround
} from './discountRange'

const inv = (year, month, opts = {}) => ({
  year, month,
  paymentStatus: opts.paid ? 'paid' : 'pending',
  invoiceStatus: opts.invoiced ? 'invoiced' : 'pending'
})

describe('ordinalOf', () => {
  test('combines year and 0-indexed month', () => {
    expect(ordinalOf(2026, 0)).toBe(2026 * 12)
    expect(ordinalOf(2026, 11)).toBe(2026 * 12 + 11)
  })
})

describe('eligibleMonths', () => {
  test('keeps only pending/pending, sorted by ordinal', () => {
    const invoices = [
      inv(2026, 5),
      inv(2026, 3, { paid: true }),
      inv(2026, 4, { invoiced: true }),
      inv(2026, 2)
    ]
    expect(eligibleMonths(invoices).map(m => m.month)).toEqual([2, 5])
  })
})

describe('validateDiscountRange', () => {
  const invoices = [inv(2026, 2), inv(2026, 3), inv(2026, 4), inv(2026, 6)]

  test('valid consecutive eligible range of 2+ months', () => {
    const r = validateDiscountRange(invoices, { startYear: 2026, startMonth: 2, endYear: 2026, endMonth: 4, percent: 20 })
    expect(r.valid).toBe(true)
    expect(r.months.map(m => m.month)).toEqual([2, 3, 4])
  })

  test('accepts a single-month range', () => {
    const r = validateDiscountRange(invoices, { startYear: 2026, startMonth: 2, endYear: 2026, endMonth: 2, percent: 20 })
    expect(r.valid).toBe(true)
    expect(r.months.map(m => m.month)).toEqual([2])
  })

  test('rejects a single month that is not eligible', () => {
    const withPaid = [inv(2026, 2, { paid: true })]
    const r = validateDiscountRange(withPaid, { startYear: 2026, startMonth: 2, endYear: 2026, endMonth: 2, percent: 20 })
    expect(r.valid).toBe(false)
  })

  test('rejects end before start', () => {
    const r = validateDiscountRange(invoices, { startYear: 2026, startMonth: 4, endYear: 2026, endMonth: 2, percent: 20 })
    expect(r.valid).toBe(false)
  })

  test('rejects range with a gap (missing month row)', () => {
    const r = validateDiscountRange(invoices, { startYear: 2026, startMonth: 4, endYear: 2026, endMonth: 6, percent: 20 })
    expect(r.valid).toBe(false)
    expect(r.error).toMatch(/consecut|no disponible|elegible/i)
  })

  test('rejects range containing a paid/invoiced month', () => {
    const withPaid = [inv(2026, 2), inv(2026, 3, { paid: true }), inv(2026, 4)]
    const r = validateDiscountRange(withPaid, { startYear: 2026, startMonth: 2, endYear: 2026, endMonth: 4, percent: 20 })
    expect(r.valid).toBe(false)
  })

  test.each([0, -5, 101, NaN])('rejects invalid percent %p', pct => {
    const r = validateDiscountRange(invoices, { startYear: 2026, startMonth: 2, endYear: 2026, endMonth: 4, percent: pct })
    expect(r.valid).toBe(false)
    expect(r.error).toMatch(/porcentaje/i)
  })
})

// Un mes con descuento suelto (o sin descuento con percent 0), como lo devuelve
// getClientInvoices.
const disc = (year, month, discountPercent, over = {}) => ({
  clientId: 'c1', year, month, discountPercent, promoId: null, discountReason: null, ...over
})

describe('hasLooseDiscount', () => {
  test('descuento > 0 sin promo', () => {
    expect(hasLooseDiscount(disc(2026, 5, 10))).toBe(true)
    expect(hasLooseDiscount(disc(2026, 5, 0))).toBe(false)
    expect(hasLooseDiscount(disc(2026, 5, 10, { promoId: 'p1' }))).toBe(false)
    expect(hasLooseDiscount(undefined)).toBe(false)
  })
})

describe('continuesDiscountRun', () => {
  test('el mes siguiente con el mismo % y el mismo motivo sigue la corrida', () => {
    expect(continuesDiscountRun(disc(2026, 5, 10), disc(2026, 6, 10))).toBe(true)
    expect(continuesDiscountRun(disc(2026, 11, 10), disc(2027, 0, 10))).toBe(true)
  })

  test('null y vacío son el mismo motivo', () => {
    expect(continuesDiscountRun(disc(2026, 5, 10, { discountReason: '' }), disc(2026, 6, 10))).toBe(true)
  })

  test('la cortan un hueco, otro %, otro motivo, una promo u otro cliente', () => {
    expect(continuesDiscountRun(disc(2026, 5, 10), disc(2026, 7, 10))).toBe(false)
    expect(continuesDiscountRun(disc(2026, 5, 10), disc(2026, 6, 15))).toBe(false)
    expect(continuesDiscountRun(disc(2026, 5, 10, { discountReason: 'Convenio' }), disc(2026, 6, 10))).toBe(false)
    expect(continuesDiscountRun(disc(2026, 5, 10), disc(2026, 6, 10, { promoId: 'p1' }))).toBe(false)
    expect(continuesDiscountRun(disc(2026, 5, 10), disc(2026, 6, 10, { clientId: 'c2' }))).toBe(false)
  })
})

describe('discountRunAround', () => {
  const range = r => r && [r.startYear, r.startMonth, r.endYear, r.endMonth, r.months]

  test('devuelve el tramo entero desde cualquiera de sus meses, con su % y su motivo', () => {
    const invoices = [
      disc(2026, 4, 0),
      disc(2026, 5, 10, { discountReason: 'Convenio' }),
      disc(2026, 6, 10, { discountReason: 'Convenio' }),
      disc(2026, 7, 10, { discountReason: 'Convenio' }),
      disc(2026, 8, 0)
    ]
    for (const m of [5, 6, 7]) {
      expect(range(discountRunAround(invoices, 2026, m))).toEqual([2026, 5, 2026, 7, 3])
    }
    expect(discountRunAround(invoices, 2026, 6)).toMatchObject({ percent: 10, reason: 'Convenio' })
  })

  test('un mes sin descuento no tiene tramo', () => {
    const invoices = [disc(2026, 4, 0), disc(2026, 5, 10)]
    expect(discountRunAround(invoices, 2026, 4)).toBeNull()
    expect(discountRunAround(invoices, 2026, 9)).toBeNull()
    expect(discountRunAround([], 2026, 4)).toBeNull()
  })

  test('un mes de promo no es descuento suelto', () => {
    const invoices = [disc(2026, 5, 10, { promoId: 'p1' }), disc(2026, 6, 10)]
    expect(discountRunAround(invoices, 2026, 5)).toBeNull()
    expect(range(discountRunAround(invoices, 2026, 6))).toEqual([2026, 6, 2026, 6, 1])
  })

  test('un mes que falta es un hueco', () => {
    const invoices = [disc(2026, 5, 10), disc(2026, 7, 10)]
    expect(range(discountRunAround(invoices, 2026, 5))).toEqual([2026, 5, 2026, 5, 1])
    expect(range(discountRunAround(invoices, 2026, 7))).toEqual([2026, 7, 2026, 7, 1])
  })

  test('un cambio de % corta el tramo', () => {
    const invoices = [disc(2026, 5, 25), disc(2026, 6, 20), disc(2026, 7, 20)]
    expect(range(discountRunAround(invoices, 2026, 5))).toEqual([2026, 5, 2026, 5, 1])
    expect(range(discountRunAround(invoices, 2026, 7))).toEqual([2026, 6, 2026, 7, 2])
  })

  test('un cambio de motivo corta el tramo; sin motivo es null aunque venga vacío', () => {
    const invoices = [
      disc(2026, 5, 10, { discountReason: 'Convenio' }),
      disc(2026, 6, 10, { discountReason: 'Reclamo' }),
      disc(2026, 7, 10, { discountReason: '' }),
      disc(2026, 8, 10)
    ]
    expect(range(discountRunAround(invoices, 2026, 5))).toEqual([2026, 5, 2026, 5, 1])
    expect(range(discountRunAround(invoices, 2026, 6))).toEqual([2026, 6, 2026, 6, 1])
    expect(discountRunAround(invoices, 2026, 8)).toMatchObject({ startMonth: 7, endMonth: 8, months: 2, reason: null })
  })

  test('un tramo puede cruzar el año', () => {
    const invoices = [disc(2026, 10, 15), disc(2026, 11, 15), disc(2027, 0, 15), disc(2027, 1, 0)]
    expect(range(discountRunAround(invoices, 2027, 0))).toEqual([2026, 10, 2027, 0, 3])
  })
})
