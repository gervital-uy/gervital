import {
  PERIODICITY_OPTIONS,
  MAX_PERIOD_MONTHS,
  periodicityLabel,
  isPresetPeriod,
  isValidPeriod,
  monthlyAmount,
  isActive,
  hitsMonth,
  fixedCashForMonth,
  fixedMonthlyForMonth,
  nextPayment
} from './fixedExpenseCalc'

// Semestral $60000 starting Jan 2026 (month 0), no end.
const semestral = { amount: 60000, periodMonths: 6, startYear: 2026, startMonth: 0, endYear: null, endMonth: null }
// Monthly $1000 from Mar 2026 (month 2) to May 2026 (month 4).
const monthlyBounded = { amount: 1000, periodMonths: 1, startYear: 2026, startMonth: 2, endYear: 2026, endMonth: 4 }

describe('PERIODICITY_OPTIONS / periodicityLabel', () => {
  test('has the seven options', () => {
    expect(PERIODICITY_OPTIONS.map(o => o.months)).toEqual([1, 2, 3, 4, 6, 12, 24])
  })
  test('label lookup', () => {
    expect(periodicityLabel(6)).toBe('Semestral')
    expect(periodicityLabel(1)).toBe('Mensual')
    expect(periodicityLabel(24)).toBe('Bienal')
  })
  test('custom period label', () => {
    expect(periodicityLabel(18)).toBe('Cada 18 meses')
  })
})

describe('isPresetPeriod / isValidPeriod', () => {
  test('preset only for listed options', () => {
    expect(isPresetPeriod(24)).toBe(true)
    expect(isPresetPeriod(18)).toBe(false)
  })
  test('valid is a whole number of months from 1 to 60', () => {
    expect(MAX_PERIOD_MONTHS).toBe(60)
    expect(isValidPeriod(1)).toBe(true)
    expect(isValidPeriod(18)).toBe(true)
    expect(isValidPeriod(60)).toBe(true)
    expect(isValidPeriod(0)).toBe(false)
    expect(isValidPeriod(61)).toBe(false)
    expect(isValidPeriod(1.5)).toBe(false)
    expect(isValidPeriod(NaN)).toBe(false)
  })
})

// Every 18 months, $36000 from Jan 2026 (month 0), no end.
const every18 = { amount: 36000, periodMonths: 18, startYear: 2026, startMonth: 0, endYear: null, endMonth: null }

describe('custom and two-year periods', () => {
  test('bienal hits every 24 months', () => {
    const bienal = { ...every18, periodMonths: 24 }
    expect(hitsMonth(bienal, 2026, 0)).toBe(true)
    expect(hitsMonth(bienal, 2027, 0)).toBe(false)
    expect(hitsMonth(bienal, 2028, 0)).toBe(true)
    expect(monthlyAmount(bienal)).toBe(1500)
  })
  test('18 months hits Jan 2026 and Jul 2027', () => {
    expect(hitsMonth(every18, 2026, 0)).toBe(true)
    expect(hitsMonth(every18, 2027, 6)).toBe(true)
    expect(hitsMonth(every18, 2027, 0)).toBe(false)
    expect(fixedMonthlyForMonth([every18], 2026, 5)).toBe(2000)
    expect(nextPayment(every18, 2026, 1)).toEqual({ year: 2027, month: 6 })
  })
})

describe('isActive', () => {
  test('false before start', () => {
    expect(isActive(semestral, 2025, 11)).toBe(false)
  })
  test('true at/after start with no end', () => {
    expect(isActive(semestral, 2026, 0)).toBe(true)
    expect(isActive(semestral, 2030, 5)).toBe(true)
  })
  test('respects end', () => {
    expect(isActive(monthlyBounded, 2026, 4)).toBe(true)
    expect(isActive(monthlyBounded, 2026, 5)).toBe(false)
  })
})

describe('hitsMonth', () => {
  test('semestral hits Jan and Jul 2026, not Feb', () => {
    expect(hitsMonth(semestral, 2026, 0)).toBe(true)
    expect(hitsMonth(semestral, 2026, 6)).toBe(true)
    expect(hitsMonth(semestral, 2026, 1)).toBe(false)
  })
  test('does not hit before start even on phase', () => {
    expect(hitsMonth(semestral, 2025, 6)).toBe(false)
  })
})

describe('fixedCashForMonth', () => {
  test('full amount only on payment month', () => {
    expect(fixedCashForMonth([semestral], 2026, 0)).toBe(60000)
    expect(fixedCashForMonth([semestral], 2026, 1)).toBe(0)
  })
  test('sums multiple templates', () => {
    expect(fixedCashForMonth([semestral, monthlyBounded], 2026, 2)).toBe(1000)
  })
})

describe('fixedMonthlyForMonth', () => {
  test('monthlyizes active templates', () => {
    expect(fixedMonthlyForMonth([semestral], 2026, 1)).toBe(10000)
    expect(fixedMonthlyForMonth([semestral], 2025, 11)).toBe(0)
  })
  test('sums active templates, ignores inactive', () => {
    expect(fixedMonthlyForMonth([semestral, monthlyBounded], 2026, 3)).toBe(11000)
    expect(fixedMonthlyForMonth([semestral, monthlyBounded], 2026, 5)).toBe(10000)
  })
})

describe('nextPayment', () => {
  test('returns the next occurrence on/after the given month', () => {
    expect(nextPayment(semestral, 2026, 1)).toEqual({ year: 2026, month: 6 })
    expect(nextPayment(semestral, 2026, 6)).toEqual({ year: 2026, month: 6 })
  })
  test('null when past end', () => {
    expect(nextPayment(monthlyBounded, 2026, 5)).toBeNull()
  })
})
