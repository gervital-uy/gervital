# Rol Contador y costos a la medida de cada rol (2026-11-30)

Pedido del CEO (doc "Gervital – Ajuste de accesos y costos"): Admin (Camila, Mery) ve sólo los
costos que maneja en el día a día; nuevo rol Contador (Martin Presno) = Admin + estructura de
costos + sueldos y prestadores en lectura, sin dashboard financiero; tarjetas de roles en
Gerencia corregidas; y que la base lo haga cumplir, no sólo la pantalla.

Criterio ante la duda: Contador del lado permisivo (ve y opera todo lo de Admin + costos).

## Decisiones (y por qué se apartan del doc)

- **Sin `es_operativo` ni bloque "Proveedores mensuales".** Los 7 gastos que paga Camila
  (El Chavo, jardinero, aromatización, limpieza, insumos, papelería, fungibles) ya están
  cargados dos veces: como gasto fijo con un monto estimado y como variable con el monto real
  del mes (El Chavo: fijo $10.000; variables $17.352, $12.000, $15.934). Un fijo tiene un solo
  monto sin versiones: que Admin lo edite reescribe todos los meses desde que empezó. Son
  variables por naturaleza, y Admin ya los carga así (con "Copiar del mes pasado"). Admin no
  ve ningún fijo; limpiar los fijos duplicados es una decisión de datos de superadmin.
- **`costs_entry` no se crea**: sería idéntico a `costs` (mismos roles). `costs` = entrar a
  /costos + gastos variables + proveedores.
- **"Extraordinarios" son dos cosas**: los del fondo de contingencia (`extraordinary_expenses`)
  van con el bloque del fondo (`costs_overview`); los "extraordinarios sin empleado"
  (`employee_extra_costs`) van con Sueldos (`salaries` / `salaries_edit`).
- **Contador en la base = admin+.** `is_admin_or_superadmin()` (RLS de facturas, precios,
  promos, guardas de faltas y cobros) y la edge function `biller` pasan a incluir `contador`.
- **De la 093 (postergada) sólo lo que este pedido necesita**: las vistas de costos y
  `users_view` con `security_invoker` (hoy se saltean la RLS), `users_view` sin escritura por
  la API, y `handle_new_user` toma el rol de `app_metadata` (hoy cualquiera se registra como
  superadmin). El resto de la 093 sigue pendiente.

## Matriz

| Feature | operador | admin | contador | superadmin |
|---|---|---|---|---|
| clients | ✓ | ✓ | ✓ | ✓ |
| attendance_edit, billing, statistics | | ✓ | ✓ | ✓ |
| costs (/costos, variables, proveedores) | | ✓ | ✓ | ✓ |
| costs_overview (KPIs, fondo, fijos) — nuevo | | | ✓ | ✓ |
| salaries (ver sueldos, prestadores, extraordinarios) | | | ✓ | ✓ |
| salaries_edit — nuevo | | | | ✓ |
| expense_settings (categorías, % del fondo) | | | | ✓ |
| dashboard_financials, dashboard_v2, promotions, users | | | | ✓ |

## Pasos

- [x] Front: `FEATURE_ROLES` + tests de la matriz
- [x] Front: CostsPage por feature (KPIs, fondo, fijos, botones, sueldos en lectura, aporte de
      directores sólo con `salaries_edit`)
- [x] Front: Gerencia (opción Contador, tarjetas con los textos del doc)
- [x] Edge functions: `admin-users` (rol en `app_metadata`), `biller` (contador factura)
- [x] Migración 098 + `supabase/verify/098_verify.sql`
- [x] Prueba en seco de la 098 contra prod (transacción revertida) por rol: verify todo en
      true; admin lee 65 variables, 18 proveedores, 0 fijos, 0 sueldos, 676 facturas; contador
      39 fijos, 6 empleados, sin escribir sueldos ni configuración; anon 0 en todo; un signup con
      `role: superadmin` en user_metadata nace operador; nadie escribe por users_view
- [x] Release (2026-12-02): `admin-users` v8 y `biller` v20 → push del front (4624350) → 098
      aplicada → `098_verify.sql` todo en true. En vivo: Camila 65 variables, 18 proveedores, 0 fijos,
      0 empleados; Martin 39 fijos, 6 empleados, 4 prestadores; anon 0 en todo
- [x] Pasar a Martin Presno a Contador
- [x] claude.md y memoria. La 093 queda para rebasar sobre la 098 cuando se aplique (su
      pre-chequeo de `handle_new_user` va a cortar y su `VALID_ROLES` no tiene contador)

## Fuera de alcance

- Limpiar los fijos duplicados con variables (decisión de Nico, desde la UI).
- El resto de la 093: guardas de RPC, escritura directa de `monthly_invoices`/`clients`/
  asistencia, `attendance_view`, anon sobre tablas y storage.
- Encabezado de fijos mensualizado (opcional del doc): los subtotales por categoría siguen en
  bruto y quedarían inconsistentes.
