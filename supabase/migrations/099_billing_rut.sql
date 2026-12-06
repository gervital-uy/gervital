-- ════════════════════════════════════════════════════════════════════════════
-- 099_billing_rut.sql
-- Facturar con RUT: a algunos clientes se les factura a una empresa (e-Factura,
-- CFE 111) en lugar de a la persona por su cédula (e-Ticket, CFE 101).
--
-- Qué hace:
--   1. client_billing_rut: los datos de la empresa por cliente (RUT, razón social y
--      domicilio fiscal tal como los devuelve DGI, correo opcional para la factura)
--      y el checkbox "Facturar con RUT". Lee el admin+ (billing). No se escribe por
--      la API: sólo la edge function `biller` (service_role), que verifica el RUT en
--      DGI antes de guardar. Así toda fila está verificada y el checkbox nunca se
--      prende sobre datos inválidos.
--   2. monthly_invoices: a quién se emitió cada comprobante (tipo de CFE, documento y
--      nombre del receptor). Las facturas anteriores quedan en NULL: son todas
--      e-Tickets a la cédula del cliente.
--   3. mark_invoice_emitted guarda esos datos; mark_invoice_voided los borra.
--   4. invoices_view los expone.
--
-- Orden de release: esta migración ANTES de la edge function nueva (que lee la
-- tabla). Los parámetros nuevos tienen DEFAULT: la edge function vieja sigue andando.
-- Verificación: supabase/verify/099_verify.sql, antes y después.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. Datos de facturación con RUT ────────────────────────────────────────
CREATE TABLE public.client_billing_rut (
  client_id       uuid PRIMARY KEY REFERENCES public.clients(id) ON DELETE CASCADE,
  rut             text NOT NULL CHECK (rut ~ '^[0-9]{12}$'),
  -- Largos máximos del receptor en Biller.
  razon_social    text NOT NULL CHECK (btrim(razon_social) <> '' AND length(razon_social) <= 70),
  direccion       text NOT NULL CHECK (btrim(direccion) <> '' AND length(direccion) <= 70),
  ciudad          text NOT NULL CHECK (btrim(ciudad) <> '' AND length(ciudad) <= 30),
  departamento    text NOT NULL CHECK (btrim(departamento) <> '' AND length(departamento) <= 30),
  -- Si está, la factura va a este correo y no al del cliente.
  email           text CHECK (email IS NULL OR email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[a-z]{2,}$'),
  bill_with_rut   boolean NOT NULL DEFAULT false,
  dgi_verified_at timestamptz NOT NULL,
  updated_at      timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.client_billing_rut IS
  'Empresa a la que se factura un cliente (e-Factura). Se escribe sólo desde la edge function biller, que verifica el RUT en DGI.';

ALTER TABLE public.client_billing_rut ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Billing RUT viewable by admin+" ON public.client_billing_rut
  FOR SELECT USING (public.is_admin_or_superadmin());

REVOKE ALL ON public.client_billing_rut FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.client_billing_rut FROM authenticated;

-- ── 2. A quién se emitió cada comprobante ──────────────────────────────────
ALTER TABLE public.monthly_invoices
  ADD COLUMN cfe_type smallint CHECK (cfe_type IN (101, 111)),
  ADD COLUMN receptor_document text,
  ADD COLUMN receptor_name text;

COMMENT ON COLUMN public.monthly_invoices.cfe_type IS
  '101 e-Ticket (cédula), 111 e-Factura (RUT). NULL en lo emitido antes de la 099: todo e-Ticket.';

-- ── 3. RPCs de emisión y anulación ─────────────────────────────────────────
-- Parámetros nuevos al final y con DEFAULT. DROP de la firma vieja: si no, quedan
-- dos overloads y PostgREST no sabe cuál llamar.
DROP FUNCTION public.mark_invoice_emitted(uuid, integer, integer, bigint, text, text, text,
  numeric, numeric, integer, integer, numeric, numeric, numeric, numeric, numeric, numeric,
  numeric, numeric, date);

CREATE FUNCTION public.mark_invoice_emitted(
  p_client_id uuid, p_year integer, p_month integer,
  p_biller_id bigint, p_serie text, p_numero text, p_hash text,
  p_chargeable_amount numeric DEFAULT NULL, p_monthly_rate numeric DEFAULT NULL,
  p_planned_days integer DEFAULT NULL, p_chargeable_days integer DEFAULT NULL,
  p_att_rate_net numeric DEFAULT NULL, p_att_rate_gross numeric DEFAULT NULL,
  p_att_charge_net numeric DEFAULT NULL, p_att_charge_gross numeric DEFAULT NULL,
  p_trans_rate_net numeric DEFAULT NULL, p_trans_rate_gross numeric DEFAULT NULL,
  p_trans_charge_net numeric DEFAULT NULL, p_trans_charge_gross numeric DEFAULT NULL,
  p_invoice_date date DEFAULT NULL,
  p_cfe_type smallint DEFAULT 101,
  p_receptor_document text DEFAULT NULL,
  p_receptor_name text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  INSERT INTO monthly_invoices (
    client_id, year, month, invoice_status, invoiced_at, invoice_date, invoice_number,
    biller_id, biller_serie, biller_numero, biller_hash, dgi_status, emit_error,
    chargeable_amount, monthly_rate, planned_days, chargeable_days,
    attendance_monthly_rate_net, attendance_monthly_rate_gross,
    attendance_chargeable_net, attendance_chargeable_gross,
    transport_monthly_rate_net, transport_monthly_rate_gross,
    transport_chargeable_net, transport_chargeable_gross,
    cfe_type, receptor_document, receptor_name,
    updated_at
  ) VALUES (
    p_client_id, p_year, p_month, 'invoiced', NOW(), COALESCE(p_invoice_date, CURRENT_DATE), p_serie || '-' || p_numero,
    p_biller_id, p_serie, p_numero, p_hash, 'pending_dgi', NULL,
    COALESCE(p_chargeable_amount, 0), COALESCE(p_monthly_rate, 0),
    COALESCE(p_planned_days, 0), COALESCE(p_chargeable_days, 0),
    COALESCE(p_att_rate_net, 0), COALESCE(p_att_rate_gross, 0),
    COALESCE(p_att_charge_net, 0), COALESCE(p_att_charge_gross, 0),
    COALESCE(p_trans_rate_net, 0), COALESCE(p_trans_rate_gross, 0),
    COALESCE(p_trans_charge_net, 0), COALESCE(p_trans_charge_gross, 0),
    p_cfe_type, p_receptor_document, p_receptor_name,
    NOW()
  )
  ON CONFLICT (client_id, year, month) DO UPDATE SET
    invoice_status = 'invoiced', invoiced_at = NOW(),
    invoice_date = COALESCE(p_invoice_date, CURRENT_DATE),
    invoice_number = EXCLUDED.invoice_number, biller_id = EXCLUDED.biller_id,
    biller_serie = EXCLUDED.biller_serie, biller_numero = EXCLUDED.biller_numero,
    biller_hash = EXCLUDED.biller_hash, dgi_status = 'pending_dgi', emit_error = NULL,
    chargeable_amount = COALESCE(p_chargeable_amount, monthly_invoices.chargeable_amount),
    monthly_rate = COALESCE(p_monthly_rate, monthly_invoices.monthly_rate),
    planned_days = COALESCE(p_planned_days, monthly_invoices.planned_days),
    chargeable_days = COALESCE(p_chargeable_days, monthly_invoices.chargeable_days),
    attendance_monthly_rate_net = COALESCE(p_att_rate_net, monthly_invoices.attendance_monthly_rate_net),
    attendance_monthly_rate_gross = COALESCE(p_att_rate_gross, monthly_invoices.attendance_monthly_rate_gross),
    attendance_chargeable_net = COALESCE(p_att_charge_net, monthly_invoices.attendance_chargeable_net),
    attendance_chargeable_gross = COALESCE(p_att_charge_gross, monthly_invoices.attendance_chargeable_gross),
    transport_monthly_rate_net = COALESCE(p_trans_rate_net, monthly_invoices.transport_monthly_rate_net),
    transport_monthly_rate_gross = COALESCE(p_trans_rate_gross, monthly_invoices.transport_monthly_rate_gross),
    transport_chargeable_net = COALESCE(p_trans_charge_net, monthly_invoices.transport_chargeable_net),
    transport_chargeable_gross = COALESCE(p_trans_charge_gross, monthly_invoices.transport_chargeable_gross),
    cfe_type = EXCLUDED.cfe_type,
    receptor_document = EXCLUDED.receptor_document,
    receptor_name = EXCLUDED.receptor_name,
    updated_at = NOW();
  RETURN jsonb_build_object('success', true);
END;
$function$;

-- Sólo la llama la edge function biller (service_role). La firma vieja la podía
-- ejecutar cualquiera (anon incluido) y, por ser SECURITY DEFINER, marcar facturas.
REVOKE EXECUTE ON FUNCTION public.mark_invoice_emitted(uuid, integer, integer, bigint, text, text, text,
  numeric, numeric, integer, integer, numeric, numeric, numeric, numeric, numeric, numeric,
  numeric, numeric, date, smallint, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.mark_invoice_voided(
  p_client_id uuid, p_year integer, p_month integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $function$
BEGIN
  UPDATE monthly_invoices SET
    invoice_status = 'pending', invoiced_at = NULL, invoice_number = NULL,
    biller_id = NULL, biller_serie = NULL, biller_numero = NULL, biller_hash = NULL,
    dgi_status = NULL, dgi_checked_at = NULL,
    cfe_type = NULL, receptor_document = NULL, receptor_name = NULL,
    updated_at = NOW()
  WHERE client_id = p_client_id AND year = p_year AND month = p_month;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Factura no encontrada'); END IF;
  RETURN jsonb_build_object('success', true);
END;
$function$;

-- ── 4. invoices_view ───────────────────────────────────────────────────────
-- Columnas nuevas al final (CREATE OR REPLACE VIEW sólo permite agregar al final).
CREATE OR REPLACE VIEW public.invoices_view AS
 SELECT id,
    client_id AS "clientId",
    year,
    month,
    planned_days AS "plannedDays",
    chargeable_days AS "chargeableDays",
    chargeable_amount AS "chargeableAmount",
    monthly_rate AS "monthlyRate",
    attendance_monthly_rate_net AS "attendanceMonthlyRateNet",
    attendance_monthly_rate_gross AS "attendanceMonthlyRateGross",
    attendance_chargeable_net AS "attendanceChargeableNet",
    attendance_chargeable_gross AS "attendanceChargeableGross",
    transport_monthly_rate_net AS "transportMonthlyRateNet",
    transport_monthly_rate_gross AS "transportMonthlyRateGross",
    transport_chargeable_net AS "transportChargeableNet",
    transport_chargeable_gross AS "transportChargeableGross",
    is_amount_overridden AS "isAmountOverridden",
    original_chargeable_amount AS "originalChargeableAmount",
    discount_percent AS "discountPercent",
    promo_id AS "promoId",
    invoice_status AS "invoiceStatus",
    invoiced_at AS "invoicedAt",
    invoice_number AS "invoiceNumber",
    invoice_url AS "invoiceUrl",
    biller_id AS "billerId",
    biller_serie AS "billerSerie",
    biller_numero AS "billerNumero",
    biller_hash AS "billerHash",
    dgi_status AS "dgiStatus",
    dgi_checked_at AS "dgiCheckedAt",
    emit_error AS "emitError",
    payment_status AS "paymentStatus",
    paid_at AS "paidAt",
    paid_date AS "paidDate",
    paid_amount AS "paidAmount",
    payment_method AS "paymentMethod",
    payment_notes AS "paymentNotes",
    correction_pending AS "correctionPending",
    created_at AS "createdAt",
    updated_at AS "updatedAt",
    discount_reason AS "discountReason",
    cfe_type AS "cfeType",
    receptor_document AS "receptorDocument",
    receptor_name AS "receptorName"
   FROM monthly_invoices mi;

-- CREATE OR REPLACE VIEW pierde security_invoker: sin esto la vista se saltea la RLS
-- de monthly_invoices (el operador vería montos).
ALTER VIEW public.invoices_view SET (security_invoker = on);
