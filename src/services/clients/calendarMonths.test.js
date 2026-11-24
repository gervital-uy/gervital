import { calendarMonths } from './calendarMonths'

const inv = (year, month) => ({ year, month, paymentStatus: 'paid' })
const keys = (months) => months.map(m => `${m.year}-${m.month}`)
const TODAY = new Date(2026, 10, 24) // 24 nov 2026

describe('calendarMonths', () => {
  test('regular client: months are exactly its invoices', () => {
    const invoices = [inv(2026, 9), inv(2026, 10)]
    const months = calendarMonths({ client: { isNonBillable: false, startDate: '2026-06-01' }, invoices, today: TODAY })
    expect(keys(months)).toEqual(['2026-9', '2026-10'])
    expect(months[0].invoice).toBe(invoices[0])
  })

  test('regular client without invoices yet: empty (page shows its loading fallback)', () => {
    expect(calendarMonths({ client: { isNonBillable: false, startDate: '2026-06-01' }, invoices: [], today: TODAY })).toEqual([])
  })

  test('charity with no invoices: start month → today + 6 months', () => {
    const months = calendarMonths({ client: { isNonBillable: true, startDate: '2026-07-01' }, invoices: [], today: TODAY })
    expect(keys(months)).toEqual([
      '2026-6', '2026-7', '2026-8', '2026-9', '2026-10', '2026-11',
      '2027-0', '2027-1', '2027-2', '2027-3', '2027-4'
    ])
    expect(months.every(m => m.invoice === null)).toBe(true)
  })

  test('ex-regular turned charity: keeps old invoices and fills the gap', () => {
    const invoices = [inv(2026, 5), inv(2026, 6), inv(2026, 7), inv(2026, 8), inv(2026, 9)]
    const months = calendarMonths({ client: { isNonBillable: true, startDate: '2026-06-25' }, invoices, today: TODAY })
    expect(keys(months).slice(0, 7)).toEqual(['2026-5', '2026-6', '2026-7', '2026-8', '2026-9', '2026-10', '2026-11'])
    expect(months[0].invoice).toBe(invoices[0])
    expect(months[5].invoice).toBeNull()
    expect(keys(months).at(-1)).toBe('2027-4')
  })

  test('invoices outside the generated range are kept, sorted', () => {
    const invoices = [inv(2026, 3)]
    const months = calendarMonths({ client: { isNonBillable: true, startDate: '2026-10-01' }, invoices, today: TODAY })
    expect(keys(months)[0]).toBe('2026-3')
    expect(keys(months)[1]).toBe('2026-9')
  })

  test('deactivated charity: range ends at the deactivation month', () => {
    const months = calendarMonths({
      client: { isNonBillable: true, startDate: '2026-07-01', deletedAt: '2026-07-29T17:18:36Z', deactivationDate: '2026-07-29' },
      invoices: [],
      today: TODAY
    })
    expect(keys(months)).toEqual(['2026-6'])
  })

  test('deactivated without deactivationDate falls back to deletedAt', () => {
    const months = calendarMonths({
      client: { isNonBillable: true, startDate: '2026-07-01', deletedAt: '2026-08-10T18:31:56Z', deactivationDate: null },
      invoices: [],
      today: TODAY
    })
    expect(keys(months)).toEqual(['2026-6', '2026-7'])
  })

  test('deactivated before starting (trial that never came): just the start month', () => {
    const months = calendarMonths({
      client: { isNonBillable: true, startDate: '2026-08-13', deletedAt: '2026-08-10T18:31:56Z', deactivationDate: '2026-08-10' },
      invoices: [],
      today: TODAY
    })
    expect(keys(months)).toEqual(['2026-7'])
  })

  test('charity without startDate: only its invoices', () => {
    const invoices = [inv(2026, 9)]
    expect(keys(calendarMonths({ client: { isNonBillable: true, startDate: null }, invoices, today: TODAY }))).toEqual(['2026-9'])
  })
})
