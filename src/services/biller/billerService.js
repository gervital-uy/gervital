import { supabase } from '../supabase/client'
import { toBillingRut } from '../billing/billingRutService'

// Invoke the biller edge function, surfacing the server error message. The thrown
// Error carries `detail` (Biller's raw response body, when the edge function got one)
// and `status` (HTTP status of the edge function) so the UI can show what Biller said.
async function invokeBiller(body) {
  const { data, error } = await supabase.functions.invoke('biller', { body })
  if (error) {
    let message = error.message
    let detail = null
    try {
      const ctx = await error.context?.json?.()
      if (ctx?.error) message = ctx.error
      if (ctx?.detail) detail = ctx.detail
    } catch (_) { /* ignore parse errors */ }
    const err = new Error(message)
    err.detail = detail
    err.status = error.context?.status ?? null
    throw err
  }
  if (data?.error) throw new Error(data.error)
  return data
}

/**
 * Emit a monthly e-Ticket for a client (month is 0-indexed).
 * @param {object} [override] - Optional edited values from the confirmation modal:
 *   attendanceConcepto, attendanceAmount, transportConcepto, transportAmount, adenda, fechaEmision, fechaVencimiento
 */
export async function emitInvoice(clientId, year, month, override = {}) {
  return invokeBiller({ action: 'emit_invoice', clientId, year, month, ...override })
}

/** Fetch the comprobante PDF (base64) for an emitted invoice */
export async function getInvoicePdf(clientId, year, month) {
  return invokeBiller({ action: 'get_invoice_pdf', clientId, year, month })
}

/** Open the comprobante PDF of an emitted invoice in a new tab */
export async function openInvoicePdf(clientId, year, month) {
  const { pdf } = await getInvoicePdf(clientId, year, month)
  const bytes = Uint8Array.from(atob(pdf), c => c.charCodeAt(0))
  window.open(URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })), '_blank')
}

/**
 * Pre-register / sync a client as a Biller receptor.
 * @param {boolean} [force] - Re-sync even if already linked (e.g. after editing fiscal data)
 */
export async function syncClientToBiller(clientId, force = false) {
  const data = await invokeBiller({ action: 'sync_client', clientId, force })
  // Biller respondió 2xx pero sin el id del receptor: el cliente no quedó vinculado
  if (!data?.billerClientId) throw new Error('Biller no devolvió el id del cliente')
  return data
}

/**
 * Verify a RUT against DGI (through Biller) without saving it. Resolves to the
 * company's legal name and fiscal address, which go on the e-Factura as-is.
 */
export async function lookupRut(rut) {
  const { entity } = await invokeBiller({ action: 'rut_lookup', rut })
  return {
    rut: entity.rut,
    razonSocial: entity.razon_social,
    direccion: entity.direccion,
    ciudad: entity.ciudad,
    departamento: entity.departamento
  }
}

/**
 * Save a client's RUT billing data and the "Facturar con RUT" flag. The edge function
 * re-verifies the RUT in DGI before saving (turning the flag off does not need DGI).
 * @param {{ rut: string, email: string|null, billWithRut: boolean }} data
 */
export async function saveBillingRut(clientId, { rut, email, billWithRut }) {
  const { billingRut } = await invokeBiller({ action: 'rut_save', clientId, rut, email, billWithRut })
  return toBillingRut(billingRut)
}

/** Poll DGI acceptance status for an emitted invoice */
export async function checkDgiStatus(clientId, year, month) {
  return invokeBiller({ action: 'check_dgi_status', clientId, year, month })
}

/** Void an emitted invoice (issues a credit note in Biller) */
export async function voidInvoice(clientId, year, month) {
  return invokeBiller({ action: 'void_invoice', clientId, year, month })
}
