import { supabase } from '../supabase/client'

// Datos de facturación con RUT (mig 099): la empresa a la que se le factura a un
// cliente (e-Factura). Los lee el admin+; se escriben sólo por la edge function biller
// (saveBillingRut en billerService), que verifica el RUT en DGI.
const FIELDS = 'client_id, rut, razon_social, direccion, ciudad, departamento, email, bill_with_rut, dgi_verified_at'

export function toBillingRut(row) {
  if (!row) return null
  return {
    clientId: row.client_id,
    rut: row.rut,
    razonSocial: row.razon_social,
    direccion: row.direccion,
    ciudad: row.ciudad,
    departamento: row.departamento,
    email: row.email || null,
    billWithRut: !!row.bill_with_rut,
    dgiVerifiedAt: row.dgi_verified_at || null
  }
}

/** Datos de facturación con RUT del cliente, o null si no tiene (o si el rol no los lee) */
export async function getClientBillingRut(clientId) {
  const { data, error } = await supabase.from('client_billing_rut').select(FIELDS).eq('client_id', clientId).maybeSingle()
  if (error) throw new Error(error.message)
  return toBillingRut(data)
}
