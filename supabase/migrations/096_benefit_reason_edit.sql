-- ════════════════════════════════════════════════════════════════════════════
-- 096_benefit_reason_edit.sql
-- Editar el motivo (095) de una promo prepaga o de un descuento suelto ya
-- creados. El motivo no mueve plata: se puede cambiar aunque los meses estén
-- cobrados o facturados (a diferencia de apply_plan_discount, que exige meses
-- sin cobrar ni facturar porque cambia montos).
--
--   · set_promo_reason(promo, reason): superadmin, como todo el ciclo de la
--     promo (feature `promotions`).
--   · set_discount_reason(client, sY, sM, eY, eM, reason): admin+ (feature
--     `billing`, la misma que aplica y quita descuentos). Todos los meses del
--     rango tienen que tener descuento suelto (discount_percent > 0, sin promo):
--     la ficha manda el tramo entero (meses seguidos con el mismo % y el mismo
--     motivo), el mismo agrupamiento del dashboard v2.
--   · invoices_view expone discountReason para la ficha del cliente.
--
-- Vacío o de puros espacios → NULL, como en la 095. updated_at lo pone el
-- trigger update_monthly_invoices_updated_at; promotions no tiene updated_at.
-- Los privilegios de las funciones quedan en los default de Supabase, como los
-- de las demás RPC (la 093, sin aplicar, saca a anon de todas en bloque).
-- month es 0-indexed.
-- ════════════════════════════════════════════════════════════════════════════

CREATE FUNCTION public.set_promo_reason(p_promo_id UUID, p_reason TEXT)
RETURNS JSONB AS $$
BEGIN
  IF NOT is_superadmin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autorizado');
  END IF;

  UPDATE promotions
  SET reason = NULLIF(btrim(p_reason), '')
  WHERE id = p_promo_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Promo no encontrada');
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.set_promo_reason(UUID, TEXT) TO authenticated;

CREATE FUNCTION public.set_discount_reason(
  p_client_id UUID,
  p_start_year INTEGER,
  p_start_month INTEGER,
  p_end_year INTEGER,
  p_end_month INTEGER,
  p_reason TEXT
)
RETURNS JSONB AS $$
DECLARE
  v_start_ord INTEGER;
  v_end_ord INTEGER;
  v_range_count INTEGER;
  v_discounted INTEGER;
  v_updated INTEGER;
BEGIN
  IF NOT is_admin_or_superadmin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Sin permisos para editar descuentos');
  END IF;

  v_start_ord := p_start_year * 12 + p_start_month;
  v_end_ord := p_end_year * 12 + p_end_month;

  IF v_end_ord < v_start_ord THEN
    RETURN jsonb_build_object('success', false, 'error', 'Rango inválido');
  END IF;

  v_range_count := v_end_ord - v_start_ord + 1;

  SELECT COUNT(*) INTO v_discounted
  FROM monthly_invoices
  WHERE client_id = p_client_id
    AND (year * 12 + month) BETWEEN v_start_ord AND v_end_ord
    AND discount_percent > 0
    AND promo_id IS NULL;

  IF v_discounted <> v_range_count THEN
    RETURN jsonb_build_object('success', false, 'error',
      'Todos los meses del rango tienen que tener un descuento (que no sea de una promo)');
  END IF;

  UPDATE monthly_invoices
  SET discount_reason = NULLIF(btrim(p_reason), '')
  WHERE client_id = p_client_id
    AND (year * 12 + month) BETWEEN v_start_ord AND v_end_ord;
  GET DIAGNOSTICS v_updated = ROW_COUNT;

  RETURN jsonb_build_object('success', true, 'monthsUpdated', v_updated);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.set_discount_reason(UUID, INTEGER, INTEGER, INTEGER, INTEGER, TEXT) TO authenticated;

-- invoices_view: la definición viva (pg_get_viewdef, 2026-11-14) + discountReason
-- al final (CREATE OR REPLACE VIEW sólo deja agregar columnas al final). Sin el
-- WITH, CREATE OR REPLACE le saca security_invoker y el operador volvería a leer
-- montos por la vista: se re-afirma en la misma sentencia.
CREATE OR REPLACE VIEW public.invoices_view WITH (security_invoker = on) AS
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
    discount_reason AS "discountReason"
   FROM monthly_invoices mi;
