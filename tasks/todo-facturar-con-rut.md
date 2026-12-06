# Facturar con RUT (2026-12-06)

Pedido del CEO: a ciertos clientes se les factura con RUT, no con cédula. Hay que poder cargar
esos datos de facturación y tener un checkbox "Facturar con RUT" que sólo se active cuando el
RUT y los datos sean válidos.

## Lo que dice Biller / DGI (investigado)

- **RUT = otro comprobante.** Con CI se emite e-Ticket (101, consumidor final). Con RUT se emite
  **e-Factura (111)**: es el comprobante para contribuyentes, el que les deja deducir el IVA.
  La nota de crédito también cambia (112), pero `comprobantes/anular` la genera sola a partir
  del id: anular no cambia.
- **Receptor de e-Factura** (`comprobantes/crear`, `cliente`): `tipo_documento: 2`,
  `documento` (RUT, 12 dígitos), **`razon_social`** (70, el nombre principal con RUT; con CI es
  `nombre_fantasia`), y `sucursal.{direccion, ciudad, departamento, pais}`.
- **"Más de un cliente en Biller":** sí, en Biller van a quedar dos contactos (la persona por CI
  y la empresa por RUT), pero no hay que administrarlos: el receptor viaja dentro de cada
  comprobante. No se llama a `clientes/crear` para el RUT (además, cada `crear` agrega una
  sucursal nueva al contacto). En Gervital es un cliente con dos receptores posibles y el
  checkbox elige.
- **Validación en dos capas:**
  1. Local e instantánea: 12 dígitos + dígito verificador (pesos 4,3,2,9,8,7,6,5,4,3,2,
     `-suma mod 11`; no hay fuente oficial pública, pero coincide con los 4 RUT reales de la
     doc de Biller).
  2. **DGI vía Biller**: `GET /v2/dgi/empresas/datos-entidad?rut=` devuelve `RazonSocial` y el
     domicilio fiscal (calle, número, localidad, departamento). Confirma que el RUT existe y
     autocompleta los datos: nadie los tipea. La ciudad y el departamento salen de DGI (las
     personas con CI siguen con Montevideo fijo).
- Hoy: 51 clientes, todos con CI. 281 e-Tickets emitidos en producción (serie A).

## Diseño

- **Tabla nueva `client_billing_rut`** (1:1 con `clients`): `rut`, `razon_social`, `direccion`,
  `ciudad`, `departamento`, `email` (opcional), `dgi_verified_at`, `bill_with_rut`.
  - CHECK: `bill_with_rut` sólo con `dgi_verified_at` y razón social y dirección presentes.
    La regla del checkbox la hace cumplir la base, no sólo la pantalla.
  - RLS: lee admin+ (`is_admin_or_superadmin()`, como `billing`); sin escritura directa: se
    escribe sólo desde la edge function (que verifica en DGI antes de guardar).
  - Tabla aparte y no columnas en `clients`: no toca `clients_full` ni
    `create/update_client_full` (gotchas de `security_invoker` y de overloads).
- **Snapshot en `monthly_invoices`**: `cfe_type` (101/111) y receptor (`receptor_doc_type`,
  `receptor_doc`, `receptor_name`). Si el checkbox cambia después, cada factura sigue diciendo
  a quién se emitió. Backfill de las 281: `cfe_type = 101`.
- **`numero_interno`** sigue `{clientId}-{year}-{month}`. A verificar en test: anular y volver a
  emitir el mismo mes (con otro receptor). Si Biller rechaza el `numero_interno` repetido, se le
  agrega un sufijo.
- El tipo "RUT" sale del selector de documento de la persona (`DOCUMENT_TYPE_OPTIONS`): la
  persona se identifica con CI/DNI/pasaporte; el RUT va en datos de facturación. Ningún
  cliente lo usa hoy, y hoy emitiría un e-Ticket con RUT.
- Facturas ya emitidas no cambian: el receptor de un CFE no se edita. Para pasar un mes a
  e-Factura: anular (nota de crédito, superadmin) y volver a emitir.
- Sin cambios: montos, IVA (22% / 10%), dashboard (el IVA a pagar es el mismo), cobro,
  `forma_pago` contado.

## Decisiones del usuario (2026-12-06)

- Correo: campo propio en los datos de la empresa, opcional; si está, **reemplaza** al del
  cliente (no se suman). En Biller: `sustituir_emails: true` en el receptor RUT.
- Concepto y montos: iguales que a consumidor final. Sin "Servicio para…" en la factura.
- Nada retroactivo: no hay facturas ya emitidas para rehacer.
- No hay RUT reales todavía (clientes futuros): se prueba con el de ANCAP de la doc de Biller.
- CAE de e-Factura en Biller prod: lo consulta el usuario con Biller (la cuenta de test es
  ficticia, no sirve para saberlo).

## Pasos

- [ ] 0. CAE de e-Factura en Biller prod (usuario) · `datos-entidad` y re-emisión tras anular:
      script `biller_rut_smoke.ts` contra test.biller.uy (necesita el token de test)
- [x] 1. Migración 099 + `supabase/verify/099_verify.sql`. Prueba en seco contra prod
      (transacción revertida): verify todo en true; firma vieja de `mark_invoice_emitted` →
      cfe 101, nueva → 111 con receptor; anular borra el receptor; admin y contador leen la
      tabla, operador 0, anon sin acceso; nadie escribe directo; authenticated ya no ejecuta
      `mark_invoice_emitted`; `invoices_view` sigue security_invoker (operador 0 filas)
- [x] 2. Edge function `biller`: `rut_lookup`, `rut_save`, `emit_invoice` elige receptor;
      `lib/rut.ts` + tests; `buildReceptor` (e-Factura) + tests. 18 tests Deno, `deno check` ok
- [x] 3. Front: pestaña Facturación + `BillingRutModal` (+ tests), `EmitInvoiceModal`
      (e-Factura/e-Ticket y receptor guardado), dashboard v2 (padrón lee la tabla, la hoja
      muestra la empresa), RUT fuera del selector. 973 tests Jest, build ok, Tailwind (`ml-6`)
- [ ] 4. Prueba punta a punta en test.biller.uy (script)
- [ ] 5. Release: migración 099 → `099_verify.sql` → edge function `biller` → push del front
      (el front lee `client_billing_rut`: tiene que existir antes). Probar `rut_lookup` en prod
      con el RUT de ANCAP (sólo lectura). claude.md (hecho) y memoria
