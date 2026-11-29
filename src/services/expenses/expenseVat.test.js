import { VAT_TYPE_OPTIONS, vatAmountFor, vatError, vatTypeLabel } from './expenseVat'

describe('VAT_TYPE_OPTIONS', () => {
  test('default first, then 10%, 22% and libre', () => {
    expect(VAT_TYPE_OPTIONS.map(o => o.value)).toEqual(['none', 'vat_10', 'vat_22', 'custom'])
  })
})

describe('vatAmountFor', () => {
  test('sin IVA is always 0', () => {
    expect(vatAmountFor(1000, 'none')).toBe(0)
    expect(vatAmountFor(1000, 'none', 50)).toBe(0)
  })
  test('10% is the VAT included in the total', () => {
    expect(vatAmountFor(1100, 'vat_10')).toBe(100)
  })
  test('22% is the VAT included in the total, rounded like the trigger', () => {
    // 1000 - 1000 / 1.22 = 180.327… → 180.33 (same as the DB trigger)
    expect(vatAmountFor(1000, 'vat_22')).toBe(180.33)
    expect(vatAmountFor(1220, 'vat_22')).toBe(220)
  })
  test('accepts form strings', () => {
    expect(vatAmountFor('1100', 'vat_10')).toBe(100)
    expect(vatAmountFor('', 'vat_22')).toBe(0)
  })
  test('libre is the typed amount', () => {
    expect(vatAmountFor(1000, 'custom', '150.5')).toBe(150.5)
    expect(vatAmountFor(1000, 'custom', '')).toBe(0)
  })
  test('unknown type is treated as sin IVA', () => {
    expect(vatAmountFor(1000, undefined)).toBe(0)
  })
})

describe('vatError', () => {
  test('only libre can be invalid', () => {
    expect(vatError(1000, 'vat_22')).toBeNull()
    expect(vatError(1000, 'custom', 200)).toBeNull()
    expect(vatError(1000, 'custom', 1000)).toBeNull()
  })
  test('libre above the total or negative is an error', () => {
    expect(vatError(1000, 'custom', 1001)).toMatch(/superar/)
    expect(vatError(1000, 'custom', -1)).toMatch(/negativo/)
  })
})

describe('vatTypeLabel', () => {
  test('labels', () => {
    expect(vatTypeLabel('none')).toBeNull()
    expect(vatTypeLabel('vat_10')).toBe('IVA 10%')
    expect(vatTypeLabel('vat_22')).toBe('IVA 22%')
    expect(vatTypeLabel('custom')).toBe('IVA libre')
  })
})
