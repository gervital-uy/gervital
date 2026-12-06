// index.ts
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { buildComprobante, buildClienteCrearPayload } from './lib/comprobante.ts'
import { isValidRut, normalizeRut, parseDatosEntidad, type RutEntity } from './lib/rut.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

const BILLER_BASE_URL = Deno.env.get('BILLER_BASE_URL') ?? ''
const BILLER_TOKEN = Deno.env.get('BILLER_TOKEN') ?? ''
const BILLER_SUCURSAL = Deno.env.get('BILLER_SUCURSAL') // opcional (id de sucursal emisora)

function billerHeaders() {
  return { 'Authorization': `Bearer ${BILLER_TOKEN}`, 'Content-Type': 'application/json' }
}

// client_addresses tiene UNIQUE(client_id) → PostgREST embebe la relación como objeto
// (no array). Toleramos ambas formas para leer la calle de forma robusta.
// deno-lint-ignore no-explicit-any
function addrRow(client: any) {
  const a = client?.client_addresses
  return Array.isArray(a) ? a[0] : a
}
// deno-lint-ignore no-explicit-any
function addrStreet(client: any): string {
  return (addrRow(client)?.street ?? '').trim()
}
// Domicilio fiscal para Biller: calle + timbre. `street` pelado se usa solo para geocoding;
// lo que va en la factura/receptor es la dirección completa.
// deno-lint-ignore no-explicit-any
function addrDireccion(client: any): string {
  const row = addrRow(client)
  const street = (row?.street ?? '').trim()
  const doorbell = (row?.doorbell ?? '').trim()
  if (!street) return ''
  return doorbell ? `${street} - Timbre ${doorbell}` : street
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i

// Verifica un RUT: dígito verificador y, si da, DGI vía Biller. Devuelve la razón
// social y el domicilio fiscal que van en la e-Factura; nadie los tipea.
type RutLookup = { status: number; entity?: RutEntity; error?: string; detail?: string }

async function lookupRut(rawRut: unknown): Promise<RutLookup> {
  const rut = normalizeRut(rawRut)
  if (!isValidRut(rut)) {
    return { status: 422, error: 'RUT inválido: son 12 dígitos y el último es el verificador' }
  }
  const resp = await fetch(`${BILLER_BASE_URL}/dgi/empresas/datos-entidad?rut=${rut}`, { headers: billerHeaders() })
  const raw = await resp.text()
  if (resp.status >= 500) return { status: 502, error: `DGI no respondió (HTTP ${resp.status}). Probá de nuevo en un rato`, detail: raw.slice(0, 300) }
  // 401/403/429: problema de la cuenta o del límite de Biller, no del RUT.
  if ([401, 403, 429].includes(resp.status)) return { status: 502, error: `Biller no pudo consultar DGI (HTTP ${resp.status})`, detail: raw.slice(0, 300) }
  let body: unknown = null
  try { body = JSON.parse(raw) } catch { /* sin cuerpo JSON */ }
  const entity = resp.ok ? parseDatosEntidad(rut, body) : null
  if (!entity) return { status: 422, error: 'DGI no tiene registrado ese RUT', detail: raw.slice(0, 300) }
  if (!entity.direccion || !entity.ciudad || !entity.departamento) {
    return { status: 422, error: 'DGI no tiene el domicilio fiscal completo de ese RUT: la e-Factura lo necesita', detail: raw.slice(0, 300) }
  }
  return { status: 200, entity }
}

// Resuelve la versión de plan vigente para el mes (misma lógica que calculate_month_billing).
// deno-lint-ignore no-explicit-any
async function resolvePlan(admin: any, clientId: string, year: number, month: number) {
  const firstOfMonth = `${year}-${String(month + 1).padStart(2, '0')}-01`
  const { data } = await admin.from('client_plans')
    .select('frequency, schedule, distance_range')
    .eq('client_id', clientId).lte('effective_from', firstOfMonth)
    .order('effective_from', { ascending: false }).limit(1).maybeSingle()
  return data
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
    const authHeader = req.headers.get('Authorization') ?? ''

    const callerClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } })
    const { data: { user: caller }, error: callerErr } = await callerClient.auth.getUser()
    if (callerErr || !caller) return json({ error: 'No autenticado' }, 401)

    const admin = createClient(supabaseUrl, serviceKey)
    const { data: callerProfile } = await admin.from('users').select('role').eq('auth_id', caller.id).single()
    const role = callerProfile?.role
    if (!role) return json({ error: 'No autorizado' }, 403)
    // Facturación: admin+ (admin, contador y superadmin), como billing en FEATURE_ROLES.
    const isBilling = role === 'admin' || role === 'contador' || role === 'superadmin'

    const body = await req.json()
    const { action } = body

    if (action === 'emit_invoice') {
      if (!isBilling) return json({ error: 'No autorizado' }, 403)
      const { clientId, year, month } = body

      const { data: client } = await admin.from('clients')
        .select('id, first_name, last_name, email, document_type, document_number, client_addresses(street, doorbell)')
        .eq('id', clientId).single()
      if (!client) return json({ error: 'Cliente no encontrado' }, 404)

      // Con "Facturar con RUT" el receptor es la empresa (e-Factura). Si la lectura falla
      // no se emite: saldría un e-Ticket a la persona en lugar de la e-Factura.
      const { data: billingRut, error: rutErr } = await admin.from('client_billing_rut')
        .select('rut, razon_social, direccion, ciudad, departamento, email')
        .eq('client_id', clientId).eq('bill_with_rut', true).maybeSingle()
      if (rutErr) return json({ error: 'No se pudieron leer los datos de facturación con RUT', detail: rutErr.message }, 500)
      if (!billingRut && !client.document_number) return json({ error: 'El cliente no tiene documento cargado' }, 422)

      const { data: existing } = await admin.from('monthly_invoices')
        .select('biller_id, payment_status, paid_amount, promo_id').eq('client_id', clientId).eq('year', year).eq('month', month).maybeSingle()
      if (existing?.biller_id) return json({ error: 'La factura de este mes ya fue emitida' }, 409)

      const { data: billing, error: billErr } = await admin.rpc('calculate_month_billing', { p_client_id: clientId, p_year: year, p_month: month })
      if (billErr) return json({ error: billErr.message }, 400)
      if (billing?.error) return json({ error: billing.error }, 422)
      if (!billing || Number(billing.totalChargeableGross) <= 0) return json({ error: 'Monto a facturar es 0' }, 422)

      const plan = await resolvePlan(admin, clientId, year, month)
      if (!plan) return json({ error: 'Plan no encontrado' }, 422)

      // Default de línea = lo COBRADO prorrateado si el mes ya se cobró; si no, el cálculo del server.
      // Un mes de promo prepaga se factura siempre por su servicio (el cálculo, con el descuento):
      // el ancla cobró el paquete entero, pero cada e-factura es el servicio de su mes.
      // Espejo de prorateInvoiceLines en src/services/invoices/invoiceAmounts.js (Deno no puede importar de src/).
      const liveAtt = Number(billing.attendanceChargeableGross) || 0
      const liveTrans = billing.hasTransport ? (Number(billing.transportChargeableGross) || 0) : 0
      const liveTotal = liveAtt + liveTrans
      const paid = !existing?.promo_id && existing?.payment_status === 'paid' && existing?.paid_amount != null
        ? Number(existing.paid_amount)
        : null
      let baseAtt: number
      let baseTrans: number
      if (paid == null) {
        baseAtt = Math.round(liveAtt)
        baseTrans = Math.round(liveTrans)
      } else if (paid <= 0) {
        baseAtt = 0
        baseTrans = 0
      } else if (liveTotal <= 0) {
        baseAtt = Math.round(paid)
        baseTrans = 0
      } else {
        baseTrans = liveTrans > 0 ? Math.round((paid * liveTrans) / liveTotal) : 0
        baseAtt = Math.round(paid) - baseTrans
      }

      // Montos finales: override del modal si vino, si no el default (cobrado prorrateado / cálculo).
      const attGross = body.attendanceAmount != null ? Number(body.attendanceAmount) : baseAtt
      const transGross = billing.hasTransport
        ? (body.transportAmount != null ? Number(body.transportAmount) : baseTrans)
        : 0
      const totalGross = attGross + transGross
      if (totalGross <= 0) return json({ error: 'Monto a facturar es 0' }, 422)
      const attNet = Math.round(attGross / 1.22)
      const transNet = transGross > 0 ? Math.round(transGross / 1.10) : 0

      const comprobante = buildComprobante({
        client: { ...client, street: addrDireccion(client) || null },
        billingRut,
        plan: { frequency: plan.frequency, schedule: plan.schedule, distance_range: plan.distance_range },
        billing: {
          hasTransport: billing.hasTransport,
          attendanceChargeableGross: attGross,
          transportChargeableGross: transGross,
          totalChargeableGross: totalGross,
        },
        year, month,
        emisorSucursal: BILLER_SUCURSAL ? Number(BILLER_SUCURSAL) : undefined,
        overrides: {
          attendanceConcepto: body.attendanceConcepto,
          attendanceAmount: body.attendanceAmount != null ? attGross : undefined,
          transportConcepto: body.transportConcepto,
          transportAmount: body.transportAmount != null ? transGross : undefined,
          adenda: body.adenda,
          fechaEmision: body.fechaEmision,
          fechaVencimiento: body.fechaVencimiento,
        },
      })

      const resp = await fetch(`${BILLER_BASE_URL}/comprobantes/crear`, {
        method: 'POST', headers: billerHeaders(), body: JSON.stringify(comprobante),
      })
      const raw = await resp.text()
      if (!resp.ok) {
        await admin.rpc('set_invoice_emit_error', { p_client_id: clientId, p_year: year, p_month: month, p_error: `HTTP ${resp.status}: ${raw.slice(0, 500)}` })
        return json({ error: `Biller rechazó la emisión (HTTP ${resp.status})`, detail: raw.slice(0, 500) }, 502)
      }
      let parsed: { id?: number; serie?: string; numero?: string; hash?: string }
      try { parsed = JSON.parse(raw) } catch { parsed = {} }
      const { error: markErr } = await admin.rpc('mark_invoice_emitted', {
        p_client_id: clientId, p_year: year, p_month: month,
        p_biller_id: parsed.id ?? null, p_serie: parsed.serie ?? '', p_numero: parsed.numero ?? '', p_hash: parsed.hash ?? null,
        // Fecha de emisión del comprobante (la que va en la factura DGI), no el timestamp del record.
        p_invoice_date: body.fechaEmision ?? null,
        // Snapshot de lo REALMENTE facturado (override del modal o cálculo del server).
        p_chargeable_amount: totalGross,
        p_monthly_rate: Number(billing.monthlyRate) || 0,
        p_planned_days: billing.plannedDays ?? null,
        p_chargeable_days: billing.chargeableDays ?? null,
        p_att_rate_net: Number(billing.attendanceMonthlyRateNet) || 0,
        p_att_rate_gross: Number(billing.attendanceMonthlyRateGross) || 0,
        p_att_charge_net: attNet,
        p_att_charge_gross: attGross,
        p_trans_rate_net: Number(billing.transportMonthlyRateNet) || 0,
        p_trans_rate_gross: Number(billing.transportMonthlyRateGross) || 0,
        p_trans_charge_net: transNet,
        p_trans_charge_gross: transGross,
        // A quién se emitió: si después cambia el checkbox, la factura sigue diciendo la verdad.
        p_cfe_type: comprobante.tipo_comprobante,
        p_receptor_document: comprobante.cliente.documento,
        p_receptor_name: billingRut ? billingRut.razon_social : `${client.first_name} ${client.last_name}`.trim(),
      })
      // Biller ya emitió: si no se pudo guardar, el mes no puede volver a figurar como
      // listo para emitir. Queda el comprobante en emit_error para resolverlo a mano.
      if (markErr) {
        const emitted = `${parsed.serie ?? ''}-${parsed.numero ?? ''} (id ${parsed.id ?? '?'})`
        await admin.rpc('set_invoice_emit_error', {
          p_client_id: clientId, p_year: year, p_month: month,
          p_error: `Biller emitió ${emitted} pero no se pudo guardar: ${markErr.message}. No reintentar: registrarlo a mano.`,
        })
        return json({ error: `Biller emitió el comprobante ${emitted} pero no se pudo guardar en la base`, detail: markErr.message }, 500)
      }
      return json({ ok: true, serie: parsed.serie, numero: parsed.numero, id: parsed.id })
    }

    if (action === 'sync_client') {
      // Cualquier usuario conocido puede sincronizar (puede crear clientes)
      const { clientId, force } = body
      const { data: client } = await admin.from('clients')
        .select('id, first_name, last_name, email, document_type, document_number, biller_client_id, client_addresses(street, doorbell)')
        .eq('id', clientId).single()
      if (!client) return json({ error: 'Cliente no encontrado' }, 404)
      if (!client.document_number) return json({ error: 'El cliente no tiene documento cargado' }, 422)

      // Ya sincronizado: no recrear el receptor salvo que se fuerce (re-sync de datos fiscales)
      if (client.biller_client_id && !force) {
        return json({ ok: true, alreadySynced: true, billerClientId: client.biller_client_id })
      }

      const street = addrStreet(client)
      if (!street) return json({ error: 'El cliente no tiene dirección cargada (requerida por Biller)' }, 422)

      const payload = buildClienteCrearPayload({ ...client, street: addrDireccion(client) })
      const resp = await fetch(`${BILLER_BASE_URL}/clientes/crear`, { method: 'POST', headers: billerHeaders(), body: JSON.stringify(payload) })
      const raw = await resp.text()
      if (!resp.ok) {
        await admin.rpc('set_client_biller_sync', { p_client_id: clientId, p_biller_client_id: null, p_biller_branch_id: null, p_error: `HTTP ${resp.status}: ${raw.slice(0, 500)}` })
        return json({ error: `Biller rechazó el alta del cliente (HTTP ${resp.status})`, detail: raw.slice(0, 500) }, 502)
      }
      let parsedClient: { cliente?: number; sucursal?: number }
      try { parsedClient = JSON.parse(raw) } catch { parsedClient = {} }
      await admin.rpc('set_client_biller_sync', { p_client_id: clientId, p_biller_client_id: parsedClient.cliente ?? null, p_biller_branch_id: parsedClient.sucursal ?? null, p_error: null })
      return json({ ok: true, billerClientId: parsedClient.cliente, billerBranchId: parsedClient.sucursal })
    }

    if (action === 'rut_lookup') {
      if (!isBilling) return json({ error: 'No autorizado' }, 403)
      const found = await lookupRut(body.rut)
      if (!found.entity) return json({ error: found.error, detail: found.detail }, found.status)
      return json({ ok: true, entity: found.entity })
    }

    // Datos de facturación con RUT. Se escriben sólo acá (la tabla no tiene escritura
    // por la API): todo RUT guardado pasó por DGI, y "Facturar con RUT" sólo se prende
    // sobre datos verificados.
    if (action === 'rut_save') {
      if (!isBilling) return json({ error: 'No autorizado' }, 403)
      const { clientId } = body
      const rut = normalizeRut(body.rut)
      const billWithRut = body.billWithRut === true
      const email = String(body.email ?? '').trim() || null
      if (email && !EMAIL.test(email)) return json({ error: 'El correo para facturas no es válido' }, 422)

      const { data: client } = await admin.from('clients').select('id').eq('id', clientId).maybeSingle()
      if (!client) return json({ error: 'Cliente no encontrado' }, 404)
      const { data: current, error: curErr } = await admin.from('client_billing_rut')
        .select('rut').eq('client_id', clientId).maybeSingle()
      if (curErr) return json({ error: curErr.message }, 500)

      // Apagar el checkbox de un RUT ya guardado no depende de que DGI responda.
      if (current?.rut === rut && !billWithRut) {
        const { data: row, error } = await admin.from('client_billing_rut')
          .update({ email, bill_with_rut: false, updated_at: new Date().toISOString() })
          .eq('client_id', clientId).select().single()
        if (error) return json({ error: error.message }, 500)
        return json({ ok: true, billingRut: row })
      }

      const found = await lookupRut(rut)
      if (!found.entity) return json({ error: found.error, detail: found.detail }, found.status)
      const now = new Date().toISOString()
      const { data: row, error } = await admin.from('client_billing_rut').upsert({
        client_id: clientId, ...found.entity, email, bill_with_rut: billWithRut, dgi_verified_at: now, updated_at: now,
      }).select().single()
      if (error) return json({ error: error.message }, 500)
      return json({ ok: true, billingRut: row })
    }

    if (action === 'check_dgi_status') {
      if (!isBilling) return json({ error: 'No autorizado' }, 403)
      const { clientId, year, month } = body
      const { data: inv } = await admin.from('monthly_invoices')
        .select('biller_id').eq('client_id', clientId).eq('year', year).eq('month', month).maybeSingle()
      if (!inv?.biller_id) return json({ error: 'Factura no emitida' }, 422)

      const resp = await fetch(`${BILLER_BASE_URL}/comprobantes/obtener?id=${inv.biller_id}`, { headers: billerHeaders() })
      const raw = await resp.text()
      if (!resp.ok) return json({ error: `Biller HTTP ${resp.status}`, detail: raw.slice(0, 300) }, 502)
      let parsedDgi: { estado?: string } | Array<{ estado?: string }>
      try { parsedDgi = JSON.parse(raw) } catch { parsedDgi = {} }
      const record = Array.isArray(parsedDgi) ? (parsedDgi[0] ?? {}) : parsedDgi
      const estado = (record.estado ?? '').toLowerCase()
      const status = estado.includes('acept') ? 'accepted' : estado.includes('rechaz') ? 'rejected' : 'pending_dgi'
      await admin.rpc('set_invoice_dgi_status', { p_client_id: clientId, p_year: year, p_month: month, p_status: status })
      return json({ ok: true, dgiStatus: status, estado: record.estado })
    }

    if (action === 'void_invoice') {
      if (role !== 'superadmin') return json({ error: 'No autorizado' }, 403)
      const { clientId, year, month } = body
      const { data: inv } = await admin.from('monthly_invoices')
        .select('biller_id').eq('client_id', clientId).eq('year', year).eq('month', month).maybeSingle()
      if (!inv?.biller_id) return json({ error: 'Factura no emitida' }, 422)

      const resp = await fetch(`${BILLER_BASE_URL}/comprobantes/anular`, {
        method: 'POST', headers: billerHeaders(), body: JSON.stringify({ id: inv.biller_id, fecha_emision_hoy: true }),
      })
      const raw = await resp.text()
      if (!resp.ok) return json({ error: `Biller HTTP ${resp.status}`, detail: raw.slice(0, 300) }, 502)
      await admin.rpc('mark_invoice_voided', { p_client_id: clientId, p_year: year, p_month: month })
      return json({ ok: true })
    }

    if (action === 'get_invoice_pdf') {
      if (!isBilling) return json({ error: 'No autorizado' }, 403)
      const { clientId, year, month } = body
      const { data: inv } = await admin.from('monthly_invoices')
        .select('biller_id').eq('client_id', clientId).eq('year', year).eq('month', month).maybeSingle()
      if (!inv?.biller_id) return json({ error: 'Factura no emitida' }, 422)
      const resp = await fetch(`${BILLER_BASE_URL}/comprobantes/pdf?id=${inv.biller_id}`, { headers: billerHeaders() })
      const raw = await resp.text()
      if (!resp.ok) return json({ error: `Biller HTTP ${resp.status}`, detail: raw.slice(0, 300) }, 502)
      // Biller devuelve el PDF en base64 en el body.
      return json({ ok: true, pdf: raw.trim() })
    }

    return json({ error: 'Acción inválida' }, 400)
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})
