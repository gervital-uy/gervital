import { supabase } from '../supabase/client'
import { keepCorrectionNotes } from './billingCorrection'

/**
 * Ensure monthly_invoice rows exist from client.start_date → now+6mo
 * @param {string} clientId
 */
export async function ensureClientMonths(clientId) {
  const { error } = await supabase.rpc('ensure_client_months', { p_client_id: clientId })
  if (error) throw new Error(error.message)
}

/**
 * Delete pending, non-emitted, unpaid monthly invoices for a client.
 * Used when a client is marked as charity. Admin-only (enforced server-side).
 * @param {string} clientId
 * @returns {Promise<number>} count of deleted rows
 */
export async function voidPendingInvoices(clientId) {
  const { data, error } = await supabase.rpc('void_pending_invoices', { p_client_id: clientId })
  if (error) throw new Error(error.message)
  return data
}

/**
 * Get all invoices for a client
 * @param {string} clientId
 * @returns {Promise<Array>}
 */
export async function getClientInvoices(clientId) {
  const { data, error } = await supabase
    .from('invoices_view')
    .select('*')
    .eq('clientId', clientId)
    .order('year', { ascending: true })
    .order('month', { ascending: true })

  if (error) throw new Error(error.message)

  return data.map(inv => ({
    clientId: inv.clientId,
    year: inv.year,
    month: inv.month,
    plannedDays: inv.plannedDays || 0,
    chargeableDays: inv.chargeableDays || 0,
    discountPercent: Number(inv.discountPercent) || 0,
    // Motivo del descuento suelto del mes (mig 095); null sin motivo.
    discountReason: inv.discountReason || null,
    promoId: inv.promoId || null,
    chargeableAmount: Number(inv.chargeableAmount) || 0,
    monthlyRate: Number(inv.monthlyRate) || 0,

    attendanceMonthlyRateNet: Number(inv.attendanceMonthlyRateNet) || 0,
    attendanceMonthlyRateGross: Number(inv.attendanceMonthlyRateGross) || 0,
    attendanceChargeableNet: Number(inv.attendanceChargeableNet) || 0,
    attendanceChargeableGross: Number(inv.attendanceChargeableGross) || 0,

    transportMonthlyRateNet: Number(inv.transportMonthlyRateNet) || 0,
    transportMonthlyRateGross: Number(inv.transportMonthlyRateGross) || 0,
    transportChargeableNet: Number(inv.transportChargeableNet) || 0,
    transportChargeableGross: Number(inv.transportChargeableGross) || 0,

    isAmountOverridden: inv.isAmountOverridden || false,
    originalChargeableAmount: inv.originalChargeableAmount ? Number(inv.originalChargeableAmount) : null,
    invoiceStatus: inv.invoiceStatus,
    invoicedAt: inv.invoicedAt,
    invoiceNumber: inv.invoiceNumber,
    invoiceUrl: inv.invoiceUrl,
    billerId: inv.billerId,
    billerSerie: inv.billerSerie,
    billerNumero: inv.billerNumero,
    dgiStatus: inv.dgiStatus,
    dgiCheckedAt: inv.dgiCheckedAt,
    // A quién se emitió (mig 099): 101 e-Ticket, 111 e-Factura. null en lo anterior.
    cfeType: inv.cfeType ?? null,
    receptorDocument: inv.receptorDocument || null,
    receptorName: inv.receptorName || null,
    emitError: inv.emitError,
    paymentStatus: inv.paymentStatus,
    paidAt: inv.paidAt,
    paidDate: inv.paidDate,
    paidAmount: inv.paidAmount ? Number(inv.paidAmount) : null,
    paymentMethod: inv.paymentMethod,
    paymentNotes: inv.paymentNotes,
    correctionPending: !!inv.correctionPending
  }))
}

/**
 * Calculate billing for a month (live calculation, not snapshot)
 * @param {string} clientId
 * @param {number} year
 * @param {number} month - 0-indexed
 * @returns {Promise<object>}
 */
export async function calculateMonthBilling(clientId, year, month) {
  const { data, error } = await supabase.rpc('calculate_month_billing', {
    p_client_id: clientId,
    p_year: year,
    p_month: month
  })
  if (error) throw new Error(error.message)
  if (data?.error) throw new Error(data.error)

  return {
    fullMonthDays: data.fullMonthDays,
    plannedDays: data.plannedDays,
    vacationDays: data.vacationDays,
    recoveryDays: data.recoveryDays,
    chargeableDays: data.chargeableDays,
    // El mes pactado (4 × frecuencia): la cuota es chargeableDays / daysPerMonth de la tarifa.
    daysPerMonth: data.daysPerMonth,
    isProrated: data.isProrated,
    hasTransport: data.hasTransport,
    discountPercent: Number(data.discountPercent) || 0,

    attendanceMonthlyRateNet: Number(data.attendanceMonthlyRateNet) || 0,
    attendanceMonthlyRateGross: Number(data.attendanceMonthlyRateGross) || 0,
    attendanceChargeableNet: Number(data.attendanceChargeableNet) || 0,
    attendanceChargeableGross: Number(data.attendanceChargeableGross) || 0,

    transportMonthlyRateNet: Number(data.transportMonthlyRateNet) || 0,
    transportMonthlyRateGross: Number(data.transportMonthlyRateGross) || 0,
    transportChargeableNet: Number(data.transportChargeableNet) || 0,
    transportChargeableGross: Number(data.transportChargeableGross) || 0,

    totalChargeableGross: Number(data.totalChargeableGross) || 0,
    totalMonthlyRateGross: Number(data.totalMonthlyRateGross) || 0,

    monthlyRate: Number(data.monthlyRate) || 0,
    chargeableAmount: Number(data.chargeableAmount) || 0
  }
}

/**
 * Mark a month as paid (snapshots billing at time of payment)
 * @param {string} clientId
 * @param {number} year
 * @param {number} month - 0-indexed
 * @param {number} amount - amount paid (can differ from calculated)
 * @param {string} method - payment method (optional)
 * @param {string} notes - payment notes (optional)
 * @param {string} paidDate - YYYY-MM-DD date of payment (optional, defaults to today)
 */
export async function markMonthPaid(clientId, year, month, amount, method = null, notes = null, paidDate = null) {
  const { data, error } = await supabase.rpc('mark_month_paid', {
    p_client_id: clientId,
    p_year: year,
    p_month: month,
    p_amount: amount,
    p_method: method,
    p_notes: notes,
    p_paid_date: paidDate
  })
  if (error) throw new Error(error.message)
  if (!data.success) throw new Error(data.error || 'Error al marcar como pagado')
  return data
}

/**
 * Mark a month as invoiced (electronic invoice issued)
 * @param {string} clientId
 * @param {number} year
 * @param {number} month - 0-indexed
 * @param {string} invoiceNumber
 * @param {string} invoiceUrl - optional
 */
export async function markMonthInvoiced(clientId, year, month, invoiceNumber, invoiceUrl = null) {
  const { data, error } = await supabase.rpc('mark_month_invoiced', {
    p_client_id: clientId,
    p_year: year,
    p_month: month,
    p_invoice_number: invoiceNumber,
    p_invoice_url: invoiceUrl
  })
  if (error) throw new Error(error.message)
  if (!data.success) throw new Error(data.error || 'Error al marcar como facturado')
  return data
}

/**
 * Undo a payment (revert paid → pending)
 * @param {string} clientId
 * @param {number} year
 * @param {number} month - 0-indexed
 */
export async function unmarkMonthPaid(clientId, year, month) {
  // Las líneas de corrección son el único rastro de lo REALMENTE recibido (la
  // corrección pisa paid_amount a propósito). Borrar payment_notes entero las
  // perdería, así que se conservan y se descartan sólo las notas de cobro.
  const { data: current, error: readError } = await supabase
    .from('monthly_invoices')
    .select('payment_notes')
    .eq('client_id', clientId)
    .eq('year', year)
    .eq('month', month)
    .maybeSingle()
  if (readError) throw new Error(readError.message)

  const preservedNotes = keepCorrectionNotes(current?.payment_notes)

  const { error } = await supabase
    .from('monthly_invoices')
    .update({
      payment_status: 'pending',
      paid_at: null,
      paid_date: null,
      paid_amount: null,
      payment_method: null,
      payment_notes: preservedNotes,
      is_amount_overridden: false,
      original_chargeable_amount: null,
      // Sin monto cobrado no hay nada que corregir, y apply_month_billing_correction
      // rechaza el mes: dejarlo prendido sería un flag que nadie puede apagar.
      correction_pending: false,
      updated_at: new Date().toISOString()
    })
    .eq('client_id', clientId)
    .eq('year', year)
    .eq('month', month)

  if (error) throw new Error(error.message)
}

/**
 * Apply a plan discount to a consecutive range of uninvoiced/unpaid months.
 * percent === 0 removes the discount.
 * @param {string} clientId
 * @param {number} startYear
 * @param {number} startMonth - 0-indexed
 * @param {number} endYear
 * @param {number} endMonth - 0-indexed
 * @param {number} percent - 0..100
 * @param {string|null} reason - motivo opcional; vacío o 0% lo dejan en null
 */
export async function applyPlanDiscount(clientId, startYear, startMonth, endYear, endMonth, percent, reason = null) {
  const { data, error } = await supabase.rpc('apply_plan_discount', {
    p_client_id: clientId,
    p_start_year: startYear,
    p_start_month: startMonth,
    p_end_year: endYear,
    p_end_month: endMonth,
    p_percent: percent,
    p_reason: reason
  })
  if (error) throw new Error(error.message)
  if (!data.success) throw new Error(data.error || 'Error al aplicar el descuento')
  return data
}

/**
 * Remove a plan discount from a range (sets percent to 0).
 */
export async function removePlanDiscount(clientId, startYear, startMonth, endYear, endMonth) {
  return applyPlanDiscount(clientId, startYear, startMonth, endYear, endMonth, 0)
}

/**
 * Change the motivo of an existing loose discount (no promo) over a range. Every month
 * in the range must carry a loose discount; paid/invoiced months are fine, since the
 * reason does not move money. Admin+superadmin (validated server-side).
 * @param {string} clientId
 * @param {number} startYear
 * @param {number} startMonth - 0-indexed
 * @param {number} endYear
 * @param {number} endMonth - 0-indexed
 * @param {string|null} reason - vacío o null lo borra
 * @returns {Promise<{success: boolean, monthsUpdated: number}>}
 */
export async function setDiscountReason(clientId, startYear, startMonth, endYear, endMonth, reason) {
  const { data, error } = await supabase.rpc('set_discount_reason', {
    p_client_id: clientId,
    p_start_year: startYear,
    p_start_month: startMonth,
    p_end_year: endYear,
    p_end_month: endMonth,
    p_reason: reason
  })
  if (error) throw new Error(error.message)
  if (!data.success) throw new Error(data.error || 'Error al guardar el motivo')
  return data
}

/**
 * Reescribe el monto cobrado de un mes con lo que corresponde según la
 * asistencia actual. El monto lo recalcula el servidor, no se manda desde acá.
 * @param {string} clientId
 * @param {number} year
 * @param {number} month - 0-indexed
 * @param {string} userName
 * @returns {Promise<{success: boolean, previousAmount: number, newAmount: number}>}
 */
export async function applyMonthBillingCorrection(clientId, year, month, userName) {
  const { data, error } = await supabase.rpc('apply_month_billing_correction', {
    p_client_id: clientId,
    p_year: year,
    p_month: month,
    p_created_by: userName
  })
  if (error) throw new Error(error.message)
  if (!data.success) throw new Error(data.error || 'Error al corregir el cobro')
  return data
}

/**
 * Marca el mes como "requiere corrección" (el usuario canceló el modal).
 * @param {string} clientId
 * @param {number} year
 * @param {number} month - 0-indexed
 */
export async function flagMonthCorrectionPending(clientId, year, month) {
  const { data, error } = await supabase.rpc('flag_month_correction_pending', {
    p_client_id: clientId,
    p_year: year,
    p_month: month
  })
  if (error) throw new Error(error.message)
  if (!data.success) throw new Error(data.error || 'Error al marcar la corrección')
}
