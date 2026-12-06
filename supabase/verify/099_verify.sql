-- Verificación de la 099 (sólo lectura). Antes de aplicarla: todo en false.
-- Después: todo en true.
SELECT check_name, ok FROM (VALUES
  ('existe client_billing_rut con RLS',
    COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.client_billing_rut')), false)),
  ('client_billing_rut: lee admin+',
    EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'client_billing_rut'
      AND cmd = 'SELECT' AND qual LIKE '%is_admin_or_superadmin()%')),
  ('client_billing_rut: sin escritura por la API',
    to_regclass('public.client_billing_rut') IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM unnest(ARRAY['anon', 'authenticated']) r
      WHERE has_table_privilege(r, 'public.client_billing_rut', 'INSERT,UPDATE,DELETE'))
    AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'client_billing_rut' AND cmd <> 'SELECT')),
  ('monthly_invoices: cfe_type y receptor',
    (SELECT count(*) = 3 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'monthly_invoices'
      AND column_name IN ('cfe_type', 'receptor_document', 'receptor_name'))),
  ('mark_invoice_emitted: una sola firma, con p_cfe_type',
    (SELECT count(*) = 1 AND bool_and(pg_get_function_arguments(oid) LIKE '%p_cfe_type%')
     FROM pg_proc WHERE proname = 'mark_invoice_emitted' AND pronamespace = 'public'::regnamespace)),
  ('mark_invoice_emitted: no la ejecutan anon ni authenticated',
    NOT EXISTS (SELECT 1 FROM pg_proc p, unnest(ARRAY['anon', 'authenticated']) r
      WHERE p.proname = 'mark_invoice_emitted' AND p.pronamespace = 'public'::regnamespace
        AND has_function_privilege(r, p.oid, 'EXECUTE'))),
  ('mark_invoice_voided borra el receptor',
    (SELECT prosrc LIKE '%cfe_type = NULL%' FROM pg_proc WHERE oid = to_regprocedure('public.mark_invoice_voided(uuid,integer,integer)'))),
  ('invoices_view expone cfeType y sigue security_invoker',
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'invoices_view' AND column_name = 'cfeType')
    AND (SELECT 'security_invoker=on' = ANY (reloptions) FROM pg_class WHERE oid = 'public.invoices_view'::regclass))
) AS t(check_name, ok);
