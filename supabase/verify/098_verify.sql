-- Verificación de la 098 (sólo lectura). Antes de aplicarla: casi todo en false.
-- Después: todo en true.
SELECT check_name, ok FROM (VALUES
  ('rol contador válido',
    (SELECT pg_get_constraintdef(oid) LIKE '%contador%' FROM pg_constraint WHERE conname = 'users_role_check')),
  ('is_admin_or_superadmin incluye contador',
    (SELECT prosrc LIKE '%contador%' FROM pg_proc WHERE oid = to_regprocedure('public.is_admin_or_superadmin()'))),
  ('existe is_contador_or_superadmin',
    to_regprocedure('public.is_contador_or_superadmin()') IS NOT NULL),
  ('fijos y fondo: sólo contador+',
    NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
      AND tablename IN ('fixed_expenses', 'extraordinary_expenses')
      AND COALESCE(qual, with_check) NOT LIKE '%is_contador_or_superadmin()%')),
  ('categorías: escribe sólo superadmin',
    NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'expense_categories'
      AND cmd <> 'SELECT' AND COALESCE(qual, with_check) NOT LIKE '%is_superadmin()%')),
  ('app_settings: lee contador+, escribe superadmin',
    NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'app_settings'
      AND ((cmd = 'SELECT' AND qual NOT LIKE '%is_contador_or_superadmin()%')
        OR (cmd <> 'SELECT' AND COALESCE(qual, with_check) NOT LIKE '%is_superadmin()%')))),
  ('sueldos: lee contador+',
    (SELECT count(*) = 4 FROM pg_policies WHERE schemaname = 'public' AND cmd = 'SELECT'
      AND tablename IN ('employees', 'employee_salary_adjustments', 'service_providers', 'employee_extra_costs')
      AND qual LIKE '%is_contador_or_superadmin()%')),
  ('sueldos: escribe sólo superadmin',
    NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND cmd <> 'SELECT'
      AND tablename IN ('employees', 'employee_salary_adjustments', 'service_providers', 'employee_extra_costs')
      AND COALESCE(qual, with_check) NOT LIKE '%is_superadmin()%')),
  ('vistas con security_invoker',
    NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.oid IN (
        'public.expenses_view'::regclass, 'public.fixed_expenses_view'::regclass,
        'public.extraordinary_expenses_view'::regclass, 'public.suppliers_view'::regclass,
        'public.users_view'::regclass)
      AND NOT COALESCE('security_invoker=on' = ANY (c.reloptions), false))),
  ('vistas sin escritura por la API',
    NOT EXISTS (SELECT 1 FROM unnest(ARRAY['expenses_view', 'fixed_expenses_view', 'extraordinary_expenses_view',
        'suppliers_view', 'users_view']) v, unnest(ARRAY['anon', 'authenticated']) r
      WHERE has_table_privilege(r, 'public.' || v, 'INSERT,UPDATE,DELETE'))),
  ('handle_new_user no lee el rol de user_metadata',
    (SELECT prosrc NOT LIKE '%raw_user_meta_data->>''role''%' AND prosrc LIKE '%raw_app_meta_data->>''role''%'
     FROM pg_proc WHERE oid = to_regprocedure('public.handle_new_user()')))
) AS t(check_name, ok);
