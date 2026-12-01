-- ════════════════════════════════════════════════════════════════════════════
-- 098_contador_role_costs_rls.sql
-- Rol contador y costos a la medida de cada rol, hecho cumplir en la base.
--
-- Pedido del CEO: el admin ve sólo los costos que maneja en el día a día (gastos
-- variables y proveedores); la estructura de costos (fijos, fondo de contingencia
-- y sus extraordinarios, configuración) y los sueldos no. Nuevo rol `contador` =
-- todo lo del admin + estructura de costos + sueldos y prestadores en lectura, sin
-- dashboard financiero. Matriz completa: FEATURE_ROLES en src/context/AuthContext.jsx.
--
--   operador < admin < contador < superadmin
--
-- Qué hace:
--   1. `contador` es un rol válido.
--   2. is_admin_or_superadmin() = admin+ (incluye al contador). Es la guarda de la
--      RLS de facturas, precios y promos y de las RPC de faltas y cobros: el
--      contador hace todo lo que hace el admin. Nueva is_contador_or_superadmin().
--   3. Estructura de costos (fixed_expenses, extraordinary_expenses): contador y
--      superadmin. Antes, admin.
--   4. Configuración: expense_categories y app_settings se escriben sólo como
--      superadmin; app_settings (% del fondo, meta de margen, aforo) se lee como
--      contador o superadmin. Las categorías las sigue leyendo el admin+.
--   5. Sueldos (employees, employee_salary_adjustments, service_providers,
--      employee_extra_costs): el contador los lee; escribe sólo el superadmin.
--   6. Vistas de costos y users_view con security_invoker: hasta hoy corrían como
--      su dueño y se salteaban la RLS (anon las leía y las escribía). Sin escritura
--      por la API: el front no escribe vistas.
--   7. handle_new_user toma el rol de raw_app_meta_data (sólo la service_role la
--      escribe), no de raw_user_meta_data (la escribe el propio usuario al
--      registrarse: signup abierto = superadmin con un request). Mismo cuerpo que
--      la sección 1 de la 093 (sin aplicar).
--
-- Orden de release: admin-users nueva (rol en app_metadata + explícito en users)
-- ANTES de esta migración; si no, los usuarios creados en Accesos nacen operador.
-- Verificación: supabase/verify/098_verify.sql, antes y después.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. Rol contador ─────────────────────────────────────────────────────────
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE public.users ADD CONSTRAINT users_role_check
  CHECK (role IN ('operador', 'admin', 'contador', 'superadmin'));

-- ── 2. Guardas de rol ───────────────────────────────────────────────────────
-- admin+: el contador tiene todo lo del admin.
CREATE OR REPLACE FUNCTION public.is_admin_or_superadmin()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM users
    WHERE auth_id = auth.uid() AND role IN ('admin', 'contador', 'superadmin')
  );
$$;

-- Estructura de costos y sueldos en lectura.
CREATE OR REPLACE FUNCTION public.is_contador_or_superadmin()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM users
    WHERE auth_id = auth.uid() AND role IN ('contador', 'superadmin')
  );
$$;

-- ── 3. Estructura de costos: contador y superadmin ─────────────────────────
DROP POLICY IF EXISTS "Fixed expenses viewable by admins"   ON public.fixed_expenses;
DROP POLICY IF EXISTS "Fixed expenses insertable by admins" ON public.fixed_expenses;
DROP POLICY IF EXISTS "Fixed expenses updatable by admins"  ON public.fixed_expenses;
DROP POLICY IF EXISTS "Fixed expenses deletable by admins"  ON public.fixed_expenses;
CREATE POLICY "Fixed expenses viewable by contador+"   ON public.fixed_expenses FOR SELECT USING (public.is_contador_or_superadmin());
CREATE POLICY "Fixed expenses insertable by contador+" ON public.fixed_expenses FOR INSERT WITH CHECK (public.is_contador_or_superadmin());
CREATE POLICY "Fixed expenses updatable by contador+"  ON public.fixed_expenses FOR UPDATE USING (public.is_contador_or_superadmin()) WITH CHECK (public.is_contador_or_superadmin());
CREATE POLICY "Fixed expenses deletable by contador+"  ON public.fixed_expenses FOR DELETE USING (public.is_contador_or_superadmin());

DROP POLICY IF EXISTS "Extraordinary expenses viewable by admins"   ON public.extraordinary_expenses;
DROP POLICY IF EXISTS "Extraordinary expenses insertable by admins" ON public.extraordinary_expenses;
DROP POLICY IF EXISTS "Extraordinary expenses updatable by admins"  ON public.extraordinary_expenses;
DROP POLICY IF EXISTS "Extraordinary expenses deletable by admins"  ON public.extraordinary_expenses;
CREATE POLICY "Extraordinary expenses viewable by contador+"   ON public.extraordinary_expenses FOR SELECT USING (public.is_contador_or_superadmin());
CREATE POLICY "Extraordinary expenses insertable by contador+" ON public.extraordinary_expenses FOR INSERT WITH CHECK (public.is_contador_or_superadmin());
CREATE POLICY "Extraordinary expenses updatable by contador+"  ON public.extraordinary_expenses FOR UPDATE USING (public.is_contador_or_superadmin()) WITH CHECK (public.is_contador_or_superadmin());
CREATE POLICY "Extraordinary expenses deletable by contador+"  ON public.extraordinary_expenses FOR DELETE USING (public.is_contador_or_superadmin());

-- ── 4. Configuración: sólo superadmin la escribe ────────────────────────────
-- Categorías: el admin+ las lee (elige una al cargar un gasto) y no las edita.
DROP POLICY IF EXISTS "Expense categories insertable by admins" ON public.expense_categories;
DROP POLICY IF EXISTS "Expense categories updatable by admins"  ON public.expense_categories;
DROP POLICY IF EXISTS "Expense categories deletable by admins"  ON public.expense_categories;
CREATE POLICY "Expense categories insertable by superadmin" ON public.expense_categories FOR INSERT WITH CHECK (public.is_superadmin());
CREATE POLICY "Expense categories updatable by superadmin"  ON public.expense_categories FOR UPDATE USING (public.is_superadmin()) WITH CHECK (public.is_superadmin());
CREATE POLICY "Expense categories deletable by superadmin"  ON public.expense_categories FOR DELETE USING (public.is_superadmin());

-- app_settings: % del fondo de contingencia, inicio del aporte de directores, meta
-- de margen y aforo. Lo lee quien ve la estructura de costos o los sueldos.
DROP POLICY IF EXISTS "App settings viewable by admins"   ON public.app_settings;
DROP POLICY IF EXISTS "App settings insertable by admins" ON public.app_settings;
DROP POLICY IF EXISTS "App settings updatable by admins"  ON public.app_settings;
CREATE POLICY "App settings viewable by contador+"    ON public.app_settings FOR SELECT USING (public.is_contador_or_superadmin());
CREATE POLICY "App settings insertable by superadmin" ON public.app_settings FOR INSERT WITH CHECK (public.is_superadmin());
CREATE POLICY "App settings updatable by superadmin"  ON public.app_settings FOR UPDATE USING (public.is_superadmin()) WITH CHECK (public.is_superadmin());

-- ── 5. Sueldos: el contador lee, el superadmin escribe ──────────────────────
DROP POLICY IF EXISTS "Employees viewable by superadmin" ON public.employees;
CREATE POLICY "Employees viewable by contador+" ON public.employees FOR SELECT USING (public.is_contador_or_superadmin());

DROP POLICY IF EXISTS "Salary adj viewable by superadmin" ON public.employee_salary_adjustments;
CREATE POLICY "Salary adj viewable by contador+" ON public.employee_salary_adjustments FOR SELECT USING (public.is_contador_or_superadmin());

DROP POLICY IF EXISTS "Service providers viewable by superadmin" ON public.service_providers;
CREATE POLICY "Service providers viewable by contador+" ON public.service_providers FOR SELECT USING (public.is_contador_or_superadmin());

DROP POLICY IF EXISTS "Extra costs viewable by superadmin" ON public.employee_extra_costs;
CREATE POLICY "Extra costs viewable by contador+" ON public.employee_extra_costs FOR SELECT USING (public.is_contador_or_superadmin());

-- ── 6. Vistas: que apliquen la RLS de sus tablas ────────────────────────────
-- Corrían como su dueño (postgres) y se salteaban la RLS: anon leía gastos, fijos,
-- proveedores y el staff, y users_view (auto-actualizable) dejaba escribir
-- users.role. Con security_invoker cada quien ve lo que su RLS le deja.
ALTER VIEW public.expenses_view               SET (security_invoker = on);
ALTER VIEW public.fixed_expenses_view         SET (security_invoker = on);
ALTER VIEW public.extraordinary_expenses_view SET (security_invoker = on);
ALTER VIEW public.suppliers_view              SET (security_invoker = on);
ALTER VIEW public.users_view                  SET (security_invoker = on);

-- El front sólo lee vistas: escribe las tablas.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON public.expenses_view, public.fixed_expenses_view, public.extraordinary_expenses_view,
     public.suppliers_view, public.users_view
  FROM anon, authenticated;

-- ── 7. handle_new_user: el rol sale de app_metadata ────────────────────────
-- Cuerpo = el de la sección 1 de la 093. GoTrue aplica el app_metadata de
-- admin.createUser en un UPDATE posterior al INSERT: el perfil nace 'operador' y
-- admin-users fija el rol explícito en public.users.
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
BEGIN
  INSERT INTO public.users (auth_id, email, name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'name', NEW.email),
    COALESCE(NEW.raw_app_meta_data->>'role', 'operador')
  );
  RETURN NEW;
END;
$function$;
