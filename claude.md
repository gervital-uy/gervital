# Gervital - Documentación del Proyecto

## Descripción General

**Gervital** es una plataforma de gestión para un club de día para personas mayores. Los clientes asisten según un plan predefinido (días y horarios específicos) y el sistema se encarga de:

- Registrar asistencias y ausencias
- Gestionar días de recupero
- Facturar mensualmente según la asistencia
- Administrar proveedores y gastos
- Gestionar usuarios del sistema

### Objetivo Principal
Controlar la asistencia de los clientes y generar facturación mensual proporcional a los días que efectivamente se cobran, considerando faltas justificadas/injustificadas y días de recupero.

---

## Stack Tecnológico

### Frontend
- **React 19** - Framework principal
- **React Router DOM 7** - Navegación SPA
- **Tailwind CSS 3** - Estilos (compilación manual con `npx tailwindcss`)
- **Iconoir React** - Librería de iconos
- **date-fns** - Manipulación de fechas
- **@dnd-kit** - Drag & drop (Grupos, Transporte)
- **@react-google-maps/api** - Google Maps (Transporte)

### Build Tools
- **Create React App** con **CRACO** para override de configuración
- PostCSS + Autoprefixer

### Backend
- **Supabase** - Backend-as-a-Service (PostgreSQL + Auth)
- **@supabase/supabase-js** - Cliente JavaScript

### Arquitectura de Servicios
```
src/services/
├── supabase/client.js      # Cliente Supabase
├── auth/authService.js     # Autenticación
├── clients/                # CRUD de clientes
├── attendance/             # Asistencia
├── invoices/               # Facturación
├── suppliers/              # Proveedores
├── expenses/               # Gastos
├── pricing/                # Precios de planes
├── users/                  # Usuarios del sistema
└── api.js                  # Facade backward-compatible
```

---

## Modelo de Datos

### User (Usuario del sistema)
```javascript
{
  id: string,
  name: string,
  email: string,
  role: 'operador' | 'admin' | 'contador' | 'superadmin',
  createdAt: string // YYYY-MM-DD
}
```

### Client (Cliente/Asistente del club)
```javascript
{
  id: string,
  firstName: string,
  lastName: string,
  email: string,              // Para envío de facturas
  phone: string,
  birthDate: string,          // YYYY-MM-DD
  cognitiveLevel: 'A' | 'B' | 'C' | 'D',  // Tier cognitivo
  startDate: string,          // Fecha de ingreso
  
  plan: {
    frequency: 1 | 2 | 3 | 4 | 5,       // Veces por semana
    schedule: 'morning' | 'afternoon' | 'full_day',
    hasTransport: boolean,
    assignedDays: ['monday', 'tuesday', ...]  // Días predefinidos
  },
  
  emergencyContact: {
    name: string,
    relationship: string,
    phone: string
  },
  
  address: {
    street: string,
    accessNotes: string,
    doorbell: string,
    concierge: string,
    distanceRange: '0_to_2km' | '2_to_5km' | '5_to_10km' | null
  },
  
  medicalInfo: {
    dietaryRestrictions: string,
    medicalRestrictions: string,
    mobilityRestrictions: string,
    medication: string,
    medicationSchedule: string,
    notes: string
  },
  
  recoveryDaysAvailable: number,  // Contador de días de recupero
  createdAt: string
}
```

### Tier Cognitivo
- **A**: Independiente
- **B**: Asistencia leve
- **C**: Asistencia moderada
- **D**: Asistencia alta

### MonthlyAttendance (Asistencia mensual planificada)
```javascript
{
  clientId: string,
  year: number,
  month: number,              // 0-11
  plannedDays: [              // Días planificados para el mes
    {
      date: string,           // YYYY-MM-DD
      shift: 'morning' | 'afternoon' | 'full_day'
    }
  ],
  createdAt: string,
  updatedAt: string
}
```

### AttendanceRecord (Registro de asistencia diaria)
```javascript
{
  clientId: string,
  date: string,               // YYYY-MM-DD
  shift: 'morning' | 'afternoon' | 'full_day',
  status: 'attended' | 'absent' | 'recovery' | 'scheduled',
  isJustified: boolean | null,   // solo tiene sentido cuando status = 'absent'
  isChargeable: boolean,
  notes: string
}
```

### Estados de Asistencia

Modelo unificado de faltas (migración 068): toda falta es `status = 'absent'`, descrita por
los booleanos `is_justified` e `is_chargeable` — **reemplazó** al enum viejo
(`unjustified_absence`, `justified_recovered`, `justified_not_recovered`, `recovered`). No
escribir código nuevo contra esos valores: ya no existen como `status`.

| `status` | `is_justified` | `is_chargeable` | Descripción | ¿Se cobra? | Efecto en recupero |
|---|---|---|---|---|---|
| `scheduled` | `null` | `true` | Día planificado a futuro, todavía no ocurrió | - | - |
| `attended` | `null` | `true` | Asistió (incluye días pasados sin falta registrada) | ✅ Sí | - |
| `absent` | `false` | `true` | Falta no justificada | ✅ Sí | - |
| `absent` | `true` | `true` | Falta justificada y cobrable | ✅ Sí | +1 crédito de recupero |
| `absent` | `true` | `false` | Falta justificada y no cobrable | ❌ No | - |
| `recovery` | `null` | `true` | Usó un crédito de recupero | ✅ Sí | -1 crédito de recupero |

Regla del recupero: se otorga **sii** justificada ∧ cobrable (`is_justified = true AND
is_chargeable = true`).

`is_chargeable` en una falta justificada (`absent` + `is_justified = true`) ya **no se
deriva de la fecha** (antes: una falta justificada futura en un mes no pago se marcaba
automáticamente como no cobrable). Ahora lo **elige el usuario** en el modal de falta, y el
default es **siempre** "cobrable + recupero", sin importar el mes.

### MonthlyInvoice (Factura mensual)
```javascript
{
  clientId: string,
  year: number,
  month: number,              // 0-11
  
  // Días y montos
  plannedDays: number,        // Días planificados para el mes
  chargeableDays: number,     // Días que se cobran
  potentialAmount: number,    // Monto si asiste todos los días
  chargeableAmount: number,   // Monto real a cobrar
  
  // Estado de facturación (independiente del pago)
  invoiceStatus: 'pending' | 'invoiced',
  invoicedAt: string | null,
  invoicedBy: string | null,
  invoiceNumber: string | null,
  invoiceUrl: string | null,
  
  // Estado de pago (independiente de facturación). 'overdue' NO existe: se
  // eliminó en la migración 009 y el vencimiento se deriva de la fecha.
  paymentStatus: 'pending' | 'paid' | 'prepaid',
  promoId: string | null,     // Promo prepaga dueña del mes (ver Promociones)
  paymentDueDate: string,     // Vencimiento: día 10 del mes
  paidAt: string | null,
  paidAmount: number | null,
  paymentMethod: string | null,
  paymentNotes: string | null,
  
  createdAt: string,
  updatedAt: string
}
```

### Supplier (Proveedor)
```javascript
{
  id: string,
  name: string,
  category: string,           // Alimentación, Limpieza, Transporte, etc.
  contact: string,
  phone: string,
  email: string,
  notes: string,
  createdAt: string
}
```

### Expense (Gasto)
```javascript
{
  id: string,
  supplierId: string,
  description: string,
  amount: number,
  type: 'recurring' | 'extraordinary',
  year: number,
  month: number,
  date: string,
  status: 'pending' | 'paid',
  paidAt: string | null,
  notes: string,
  vatType: 'none' | 'vat_10' | 'vat_22' | 'custom',  // default 'none'
  vatAmount: number           // IVA incluido en amount
}
```

**IVA en gastos** (migración 097): aplica a gastos fijos, variables y extraordinarios
(no a sueldos, prestadores ni extras de empleadas). `amount` es siempre el **total con
IVA**, lo que sale de caja. El trigger `expense_vat_sync` deriva `vat_amount` del tipo:
`none` → 0, `vat_10`/`vat_22` → `round(amount - amount / 1.10|1.22, 2)`, `custom` → el monto
que escribe el usuario ("Libre"). El front replica el cálculo sólo para mostrar el
desglose (`src/services/expenses/expenseVat.js`). El dashboard todavía no usa el IVA
compras: el "IVA a pagar" sigue siendo sólo el de lo facturado.

### PlanPricing (Precios de planes)
```javascript
{
  frequency: 1 | 2 | 3 | 4 | 5,
  schedule: 'morning' | 'afternoon' | 'full_day',
  price_net: number,          // Precio mensual base sin IVA
  price_gross: number         // Precio mensual base con IVA
}
```

---

## Sistema de Facturación y Cobro

### Modelo de Cobro Adelantado

1. **Planificación mensual**: A principio de mes (o fin del anterior) se definen los días que el cliente asistirá. Por defecto son los días predefinidos en su plan, pero pueden editarse.

2. **Facturación**: Se realiza a **fin de mes** (o principios del siguiente) con el monto calculado según los días planificados.

3. **Cobro**: Se cobra **por adelantado** con vencimiento el **día 10 de cada mes**.

4. **Estados independientes**:
   - `invoiceStatus`: Si se generó la factura electrónica
   - `paymentStatus`: Si se recibió el pago

| `paymentStatus` | Significa | `paidAmount` | `paidDate` |
|---|---|---|---|
| `pending` | Debe plata | `null` | `null` |
| `paid` | Entró plata | Lo que entró | Fecha real del pago |
| `prepaid` | Cubierto por el pago de OTRO mes | `0` | `null` |

`prepaid` sólo lo escribe `collect_promo`: ningún flujo manual lo produce.

### Promociones prepagas (migraciones 086-092)

Pactar una promo y cobrarla son dos actos distintos. **Crear una promo no cobra
nada**: etiqueta N meses consecutivos (N ≥ 1, mig 091) con su `promo_id` y su
`discount_percent`, los deja `pending`, y fija que el **mes ancla** (el primero
del rango) debe el total del paquete (`promotions.total_amount`) mientras los
meses 2..N deben `$0`. Cobrar el ancla resuelve el rango entero: ancla → `paid`
con la plata real, meses 2..N → `prepaid` en `$0`.

La promo es **dueña de su rango**: crear otra que pise esos meses se rechaza con
error. Cuatro RPC `SECURITY DEFINER` con guarda `is_superadmin()` son la única
forma de tocarla:

| RPC | Qué hace |
|---|---|
| `create_prepaid_promo` | Pacta. Rechaza solape, cliente de baja/no facturable y total $0 |
| `collect_promo` | Cobra el rango entero de una |
| `uncollect_promo` | Deshace el cobro; la promo sigue viva y dueña del rango |
| `cancel_promo` | Deshace cobro + descuento + etiqueta y borra la promo |

Una promo se cobra **entera desde su mes ancla, nunca mes por mes** (mig 092):
`mark_month_paid` rechaza cualquier mes con `promo_id`. Por dentro, `collect_promo`
usa `mark_month_paid_core` (mismo cuerpo, sin la guarda y sin EXECUTE para
clientes). Todo flujo de cobro del front que pueda tocar un mes ancla tiene que ir
por `collectPromo`: la ficha del cliente y el cobro masivo del dashboard
(`buildBulkRows` en `src/services/dashboard/bulkRows.js`) ya lo hacen. Lo mismo al
revés: deshacer el cobro de un ancla va por `uncollectPromo`, nunca por
`unmarkMonthPaid` (dejaría los meses 2..N `prepaid` sin cobro y la promo trabada).

El total del paquete es **cobranza, no facturación**: `calculate_month_billing`
no lo conoce y la e-factura de cada mes sigue siendo el servicio de ese mes.

Contabilidad: el "cobrado" de `get_dashboard_finance_series` es **caja** — cada
mes aporta al mes en que entró la plata (para un `prepaid`, el `paid_date` del
ancla de su promo). El "previsto" no cambia: cada mes vale su propio devengado.

**IVA a pagar = IVA de lo facturado, nunca de lo cobrado.** La boleta de IVA se
paga por los CFE emitidos en el mes, así que el ingreso sin IVA del dashboard v2 es
lo que entra al banco menos el IVA de las facturas con `invoice_date` en el mes,
por las líneas que guarda `mark_invoice_emitted` (`attendance/transport_chargeable_gross`,
22% / 10%). En el mes en curso y el anterior, lo que falta emitir se estima con
`prorateInvoiceLines`. Con una promo, el ancla entra con el paquete menos su IVA y
cada mes cubierto paga el suyo sin entrada de plata (puede dar negativo). Lógica en
`invoicedVat` (`src/services/dashboardV2/financeSeriesV2.js`).

Lógica pura + tests en `src/services/promotions/promotionsView.js`:
`promoState` (un solo estado por promo), `promoMonthIndex`,
`promoMonthCollection` (monto a cobrar + nominal tachado), `promoKpis`.

**Motivo** (mig 095): texto libre opcional al crear una promo o aplicar un
descuento suelto (`BenefitReasonField` en los dos modales). Promo →
`promotions.reason` (no `notes`: `collect_promo` la pisa con la nota del cobro).
Descuento suelto → `monthly_invoices.discount_reason`, por mes como
`discount_percent`. Lo reciben `create_prepaid_promo` y `apply_plan_discount`
como `p_reason` (default NULL); vacío → NULL, quitar el descuento (0%) o pisarlo
con una promo lo borra. Se muestra en la columna Motivo del bloque Promociones y
otros descuentos del dashboard v2, donde las corridas de descuento suelto se
cortan también por motivo. Se edita desde la ficha del cliente (lápiz en el badge del
mes, `BenefitReasonModal`; hover muestra el motivo): `set_discount_reason` lo guarda en
el tramo entero (admin+, `discountRunAround` en `discountRange.js`, misma regla que el
dashboard) y `set_promo_reason` en la promo (superadmin). No mueve plata, así que
funciona con meses cobrados o facturados; `invoices_view` expone `discountReason` (mig 096).

### Facturar con RUT (migración 099)

Por defecto la factura es un **e-Ticket (CFE 101)** a la persona, por su cédula. A algunos
clientes se les factura a una empresa: **e-Factura (CFE 111)** al RUT, con el mismo concepto
y los mismos montos. Se carga en la pestaña **Facturación** de la ficha (feature `billing`).

- `client_billing_rut` (1:1 con `clients`): RUT, razón social y domicilio fiscal **tal como
  los devuelve DGI** (nadie los tipea), correo opcional que **reemplaza** al del cliente, y
  `bill_with_rut` (el checkbox "Facturar con RUT"). Lee el admin+; **no se escribe por la
  API**: sólo la edge function `biller` (`rut_save`), que valida el dígito verificador y
  consulta DGI vía Biller (`GET /dgi/empresas/datos-entidad?rut=`) antes de guardar. Toda
  fila está verificada, así que el checkbox nunca se prende sobre datos inválidos.
- `emit_invoice` elige el receptor: con `bill_with_rut`, e-Factura a la empresa (sin CI
  requerida); si no, e-Ticket a la persona. El receptor viaja dentro del comprobante: en
  Biller queda un contacto por la empresa, que no se administra.
- `monthly_invoices.cfe_type` / `receptor_document` / `receptor_name`: a quién se emitió cada
  comprobante (lo guarda `mark_invoice_emitted`). `NULL` = emitido antes de la 099, e-Ticket.
- Las facturas ya emitidas no cambian: para pasar un mes a RUT, anular y re-emitir.
- El RUT no es un tipo de documento de la persona: no está en el selector del alta.
- Dígito verificador del RUT: `src/services/billing/rut.js`, espejo en
  `supabase/functions/biller/lib/rut.ts`.

### Flujo de Facturación

```
Mes anterior         Mes actual              Próximo mes
    │                    │                       │
    │  [Planificar días] │                       │
    │  [Facturar]        │                       │
    ▼                    │                       │
         ─────────────── 1 ──────────────────────
                         │
                    [Vencimiento día 10]
                         │
         ─────────────── 10 ─────────────────────
                         │
              [Registrar asistencias]
                         │
         ─────────────── 30/31 ──────────────────
                         │
              [Ajustes si corresponde]
```

### Cálculo de Montos

```javascript
// Precio mensual del plan
const monthlyPrice = calculatePlanPrice(frequency, schedule)

// Días planificados en el mes
const plannedDays = getPlannedDaysForMonth(clientId, year, month)

// Días cobrables (excluye las faltas marcadas como no cobrables)
const chargeableDays = plannedDays.filter(d => !(d.status === 'absent' && !d.isChargeable))

// Monto a cobrar
const chargeableAmount = (chargeableDays.length / plannedDays.length) * monthlyPrice
```

---

## Features por Módulo

### 1. Autenticación
- Login con email/contraseña
- Sin registro público (usuarios se crean desde Accesos)
- Sesión persistente

### 2. Lista de Clientes
- Grid de cards con información resumida
- Foto placeholder con iniciales
- Tier cognitivo con colores
- Días de recupero disponibles
- Días de la semana asignados
- Horario (mañana/tarde/día completo)
- Contacto de emergencia
- Filtros: tier cognitivo, frecuencia, transporte
- Búsqueda por nombre, teléfono, dirección

### 3. Detalle de Cliente
- **Tabs de información**:
  - General: nombre, email, teléfono, fecha nacimiento, tier, fecha ingreso
  - Contacto y Dirección: emergencia, dirección con detalles de acceso
  - Información Médica: restricciones, medicación, notas

- **Card de resumen**: tier, plan, días asignados, transporte, días de recupero

- **Acciones**:
  - Editar cliente
  - Marcar falta (si hoy es día asignado)
  - Recuperar día (si hay días disponibles)
  - Dar de baja (menú de opciones)

- **Calendario de asistencia**:
  - Scroll horizontal de meses
  - Grilla de días con colores según estado
  - Tooltips informativos
  - Edición de estado al hacer clic
  - Monto cobrable vs potencial
  - Botones de facturación/cobro por mes

### 4. Alta de Cliente (Wizard 3 pasos)
1. **Datos personales y contacto**: nombre, email, teléfono, fecha nacimiento, tier cognitivo, fecha ingreso, contacto emergencia, dirección
2. **Plan y asistencia**: frecuencia, horario, días asignados, transporte, precio estimado
3. **Información médica**: restricciones alimentarias/médicas/movilidad, medicación, notas

### 5. Accesos (Usuarios del sistema) — Solo Superadmin
- Lista de usuarios con rol
- Crear/editar/eliminar usuarios y resetear contraseña (vía Edge Function `admin-users`)
- Roles: Operador, Admin y Superadmin
- Indicador visual del usuario actual

### 6. Proveedores (Admin, Superadmin)
- Lista de proveedores por categoría
- CRUD de proveedores
- Categorías: Alimentación, Limpieza, Transporte, Salud, Insumos, etc.

### 7. Gastos (Admin, Contador, Superadmin)
- El admin carga gastos variables y el directorio de proveedores; la estructura de costos
  (indicadores, fondo de contingencia, gastos fijos) la ven contador y superadmin
- Gastos recurrentes vs extraordinarios
- Asociados a proveedores
- Estados: pendiente/pagado
- Resumen mensual
- Sección **Sueldos** (la ve el contador, la edita sólo el superadmin): el input es el **sueldo líquido mensual** + si la
  empleada **aporta IRPF**. Todo lo demás se deriva (migraciones 079/080):

  ```
  nominal = liquido / (hasIrpf ? 0.781 : 0.804)

  costo mensual a la compañía (plano todo el año) =
      nominal
    + nominal * (0.075 + 0.05 + 0.001)       // aportes patronales
    + (nominal / 12) * (1 + 0.075 + 0.001)   // aguinaldo + cargas
    + (nominal / 30) * (20 / 12) * 0.804     // salario vacacional
  ```

  `employee_salary_adjustments` guarda **sólo el líquido** por fecha de vigencia; la columna
  `nominal` se eliminó para no tener dos fuentes de verdad. Se puede ajustar el líquido y
  editar el mes de vigencia. Lógica pura en `salaryCalc.js` (`nominalFromLiquido`,
  `monthlyCostBreakdown`, `monthlyCostToCompany`).
- Los **extraordinarios de empleado** ya no se prorratean en el costo mensual: pegan como
  cash en su mes (`employeeExtraForMonth`), igual que los que no tienen empleado
- Sección **Prestadores de servicios** (Solo Superadmin, dentro de Sueldos): gasto fijo
  mensual de quienes no son empleados (choferes contratados, contador, autos de terceros).
  Monto mensual plano — sin aguinaldo, sin salario vacacional, sin mensualizar un anual.
  Cuentan como sueldo en el dashboard (mismo balde `salaries`). Dar de baja deja de sumar.

### 8. Transporte (`/transporte`)
- Programación diaria de vehículos para clientes con transporte
- Navegación por día (salta fines de semana)
- 4 turnos fijos: Llegada mañana (9:00), Salida mañana (14:00), Llegada tarde (15:00), Salida tarde (19:00)
- Panel split: Google Maps con pins coloreados por auto + panel DnD de asignación
- Autos editables: nombre, asientos, agregar/eliminar por turno
- Drag & drop de clientes entre pool sin asignar y autos (usa @dnd-kit)
- "Repetir último [día]": copia configuración del mismo día de la semana anterior
- Guardado atómico vía RPC `save_transport_day`
- Cuenta de viajes por cliente por día (0-2) persistida en `transport_trip_counts`

---

## Fechas y zona horaria

La app y el club están en GMT-3 (Uruguay, sin horario de verano). Dos reglas:

**Frontend** — nunca usar `new Date('YYYY-MM-DD')` (parsea como medianoche UTC y
devuelve el día anterior en local) ni `toISOString().slice(0,10)` (da el día UTC,
que después de las 21:00 ya es mañana). Usar `src/utils/date.js`:
`parseDateOnly(str)`, `todayStr()`, `toDateStr(date)`.

**Base** — el rol `authenticator` (por donde entran PostgREST y las edge
functions) tiene `TimeZone = America/Montevideo` desde la migración 081, así que
`CURRENT_DATE` es el día uruguayo y no el UTC. Auth, storage y realtime siguen en
UTC a propósito: usan otros roles de login y no calculan días calendario.

Todas las columnas de día calendario son `date`; los `timestamptz` guardan
instantes. No hay ningún `timestamp without time zone` en el esquema y no debería
haberlo.

## Roles y Permisos

Cuatro roles: `operador` < `admin` < `contador` < `superadmin`. Fuente de verdad en frontend:
`FEATURE_ROLES` en `src/context/AuthContext.jsx` (feature → roles), expuesta vía
`hasAccess(feature)` y el helper puro `roleHasAccess(role, feature)`. Reforzado en
backend con RLS: `is_admin_or_superadmin()` es **admin+** (incluye al contador, migración 098) e
`is_contador_or_superadmin()` guarda la estructura de costos y la lectura de sueldos. Las RPC de asistencia
(`register_absence`, `register_absence_range`, `unregister_absence`,
`mark_day_recovery_attended`) son `SECURITY DEFINER` y saltean la RLS, así que llevan la
misma guarda `is_admin_or_superadmin()` adentro (migración 084).

Features: `clients`, `attendance_edit`, `billing`, `statistics`, `costs`, `costs_overview`, `salaries`,
`salaries_edit`, `expense_settings`, `dashboard_financials`, `dashboard_v2`, `promotions`, `users`.

Las vistas de costos (`expenses_view`, `fixed_expenses_view`, `extraordinary_expenses_view`,
`suppliers_view`) y `users_view` son `security_invoker` y no se escriben por la API (mig 098): el
front lee vistas y escribe tablas.

### Operador
- ✅ Clientes, grupos, transporte (operación y coordinación)
- ✅ Calendario de asistencia (**solo lectura** — feature `attendance_edit`): lo sigue viendo
  para coordinar Grupos y Transporte, pero no puede registrar/deshacer faltas ni marcar
  recuperos
- ❌ Registrar/deshacer faltas y marcar recuperos: mueve plata
- ✅ Seguimiento de bajas
- ❌ Costos: gastos y proveedores (feature `costs`, migración 077) — ni ver ni ingresar
- ❌ Precios, montos, facturación y cobranza (header del detalle de cliente)
- ❌ Dashboard financiero, Sueldos, Accesos

### Admin
- ✅ Todo lo del operador
- ✅ Calendario de asistencia editable (feature `attendance_edit`): registrar/deshacer faltas,
  marcar recuperos
- ✅ Costos: carga de gastos variables y directorio de proveedores (feature `costs`)
- ❌ Estructura de costos (feature `costs_overview`): indicadores del mes, fondo de contingencia
  con sus extraordinarios y gastos fijos. Tampoco categorías ni el % del fondo
  (`expense_settings`). La RLS se lo niega: lee 0 fijos
- ✅ Facturación y cobranza (feature `billing`): precios/montos/estado en el detalle de cliente
- ❌ Dashboard financiero, Sueldos, gestión de usuarios (Accesos)

### Contador
- ✅ Todo lo del admin (faltas, facturación, cobranza, emisión en Biller)
- ✅ Estructura de costos completa (`costs_overview`): crea y edita fijos y extraordinarios
- ✅ Sueldos, prestadores y extraordinarios de empleados **en lectura** (`salaries`); editarlos es
  `salaries_edit` (superadmin). La ficha del empleado abre sin acciones
- ❌ Dashboard financiero, promociones, categorías y % del fondo, Accesos

### Superadmin
- ✅ Acceso irrestricto
- ✅ Gestión de usuarios (Accesos) — crear/editar/eliminar y resetear contraseña
- ✅ Parte financiera del Dashboard
- ✅ Sueldos (sección dentro de Costos), categorías de gastos y configuración (`app_settings`)

### Gestión de usuarios y contraseñas
- No hay sistema de mailing. Contraseña inicial al crear y al resetear: `Password1234!`.
- El rol de un usuario nuevo lo fija `admin-users` (en `app_metadata` y explícito en
  `public.users`). `handle_new_user` lo lee de `raw_app_meta_data`, nunca de `raw_user_meta_data`
  (la escribe el propio usuario al registrarse), así que un signup nace operador (mig 098).
- Las operaciones privilegiadas (crear/eliminar usuario, resetear password) pasan por la
  Edge Function `admin-users` (`supabase/functions/admin-users/index.ts`), que verifica que
  el llamador sea superadmin y usa la `service_role`. El frontend la invoca vía
  `supabase.functions.invoke('admin-users', ...)` desde `userService.js`.
- Restricción financiera real: RLS limita `monthly_invoices` (SELECT) y `plan_pricing`
  (SELECT) a admin/superadmin. `invoices_view` quedó en `security_invoker` para que la RLS
  de la tabla base aplique al leer la vista (el operador recibe 0 filas, sin error).

---

## Estructura de Archivos

```
src/
├── components/
│   ├── Layout/
│   │   ├── Layout.jsx        # Layout con protección de rutas
│   │   └── Navbar.jsx        # Navegación superior
│   └── ui/
│       ├── Button.jsx
│       ├── Card.jsx
│       ├── Filters.jsx       # Componente de filtros reutilizable
│       ├── Input.jsx         # Input, Select, Textarea, Checkbox
│       ├── Modal.jsx
│       └── Tabs.jsx
├── context/
│   └── AuthContext.jsx       # Estado de autenticación (Supabase)
├── pages/
│   ├── Access/
│   │   └── AccessList.jsx
│   ├── Clients/
│   │   ├── AddClient.jsx     # Wizard de alta
│   │   ├── ClientDetail.jsx  # Detalle + calendario
│   │   └── ClientList.jsx    # Lista con filtros
│   ├── Dashboard/
│   │   └── Dashboard.jsx     # Métricas y resumen
│   ├── Groups/
│   │   └── DailyGroups.jsx   # Grupos diarios con DnD
│   ├── Suppliers/
│   │   └── SupplierList.jsx
│   ├── Transport/
│   │   ├── TransportScheduler.jsx  # Página principal
│   │   ├── TransportMap.jsx        # Google Maps con pins
│   │   ├── CarAssignmentPanel.jsx  # Panel DnD de autos
│   │   ├── CarCard.jsx             # Card de auto individual
│   │   └── ClientChip.jsx          # Chip draggable de cliente
│   └── Login.jsx
├── services/
│   ├── supabase/
│   │   └── client.js         # Cliente Supabase
│   ├── auth/
│   │   └── authService.js    # Login, logout, sesión
│   ├── clients/
│   │   ├── clientService.js  # CRUD clientes
│   │   └── clientTransformers.js
│   ├── attendance/
│   │   └── attendanceService.js
│   ├── invoices/
│   │   └── invoiceService.js
│   ├── suppliers/
│   │   └── supplierService.js
│   ├── expenses/
│   │   └── expenseService.js
│   ├── pricing/
│   │   └── pricingService.js
│   ├── transport/
│   │   ├── transportConstants.js  # Turnos, colores, flota, precios
│   │   └── transportService.js    # CRUD transporte, RPC save
│   ├── users/
│   │   └── userService.js
│   └── api.js                # Facade (re-exports)
├── App.js                    # Rutas
├── index.js
├── index.css                 # Tailwind directives
└── tailwind.output.css       # CSS compilado

supabase/
├── migrations/
│   ├── 001_schema.sql        # Tablas
│   ├── 002_indexes.sql       # Índices
│   ├── 003_rls_policies.sql  # Row Level Security
│   ├── 004_views.sql         # Vistas
│   ├── 005_functions.sql     # Funciones RPC
│   ├── 006_triggers.sql      # Triggers
│   ├── 007_seed_pricing.sql  # Datos iniciales
│   ├── 008_billing_overhaul.sql
│   ├── 010_daily_groups.sql
│   ├── 011_client_avatars.sql
│   └── 012_transport_scheduling.sql  # Transporte: tablas, RPC, cleanup
└── README.md                 # Guía de setup
```

---

## Comandos Importantes

```bash
# Desarrollo
npm start

# Compilar Tailwind (ejecutar después de cambios de estilos)
npx tailwindcss -i ./src/index.css -o ./src/tailwind.output.css

# Build producción
npm run build
```

---

## Reglas de Negocio

### Días de Recupero
1. Se otorga 1 día cuando se registra una falta justificada **cobrable**
   (`status = 'absent'`, `is_justified = true`, `is_chargeable = true`)
2. Se consume 1 día cuando se usa el botón "Recuperar día"
3. Los días recuperados se marcan con `status = 'recovery'`
4. Los días recuperados SE COBRAN (ya se cobró el día de la falta que los originó)

### Facturación
1. Los meses se cobran **por adelantado**
2. Vencimiento: **día 10 de cada mes**
3. El monto se calcula según días planificados (editables)
4. Las faltas con `is_chargeable = false` (siempre justificadas) NO se cobran
5. Todo lo demás SE COBRA (asistencias, faltas injustificadas, faltas justificadas
   cobrables, recuperos)
6. Estado de factura y pago son **independientes**

### Precios (Asistencia)
- 15 combinaciones base: 5 frecuencias (1–5) × 3 horarios (mañana/tarde tienen mismo precio; día completo mayor)
- Día completo tiene precio mayor
- `hasTransport` en el perfil del cliente indica si usa transporte (no afecta precio de asistencia)

### Transporte (Facturación separada)
- Facturación de transporte es completamente independiente de la facturación de asistencia
- Se cobra por viaje: cantidad de turnos asignados por día (máximo 2: llegada + salida)
- Precio por viaje determinado por: frecuencia × horario × rango de distancia del cliente
- Rangos de distancia: `0_to_2km`, `2_to_5km`, `5_to_10km` (se guarda en `client_addresses.distance_range`)
- Precios hardcodeados en `transportConstants.js` (futuro: pantalla de superadmin)

---

## Próximas Iteraciones

### Backend (Completado)
- [x] Arquitectura modular de servicios
- [x] Modelado de base de datos PostgreSQL
- [x] Vistas para JSON anidado
- [x] Funciones RPC para operaciones atómicas
- [x] Row Level Security por rol
- [x] Autenticación con Supabase Auth
- [x] Integración frontend-backend

### Pendiente: Setup Supabase
- [ ] Crear proyecto en Supabase
- [ ] Ejecutar migraciones SQL
- [ ] Crear usuarios de prueba
- [ ] Probar flujo completo

### Futuras Features
- [ ] Integración con facturación electrónica
- [ ] Módulo de estadísticas
- [x] Módulo de transporte (programación diaria + trip counts)
- [ ] Geocoding de direcciones (Google Places Autocomplete en alta de cliente)
- [ ] Pantalla superadmin para editar precios de transporte
- [ ] Facturación de transporte (consumir trip counts para generar facturas separadas)
- [ ] Edición de días planificados por mes
- [ ] Notificaciones de vencimiento de pago
- [ ] Reportes exportables
- [ ] Historial de cambios (auditoría)

---

## Instrucciones Generales (Para Claude)

### Workflow Orchestration

#### 1. Plan Mode Default
- Enter plan mode for ANY non-trivial task (3+ steps or architectural decisions)
- If something goes sideways, STOP and re-plan immediately - don't keep pushing
- Use plan mode for verification steps, not just building
- Write detailed specs upfront to reduce ambiguity

#### 2. Subagent Strategy to keep main context window clean
- Offload research, exploration, and parallel analysis to subagents
- For complex problems, throw more compute at it via subagents
- One task per subagent for focused execution

#### 3. Self-Improvement Loop
- After ANY correction from the user: update 'tasks/lessons.md' with the pattern
- Write rules for yourself that prevent the same mistake
- Ruthlessly iterate on these lessons until mistake rate drops
- Review lessons at session start for relevant project

#### 4. Verification Before Done
- Never mark a task complete without proving it works
- Diff behavior between main and your changes when relevant
- Ask yourself: "Would a staff engineer approve this?"
- Run tests, check logs, demonstrate correctness

#### 5. Demand Elegance (Balanced)
- For non-trivial changes: pause and ask "is there a more elegant way?"
- If a fix feels hacky: "Knowing everything I know now, implement the elegant solution"
- Skip this for simple, obvious fixes - don't over-engineer
- Challenge your own work before presenting it

#### 6. Autonomous Bug Fixing
- When given a bug report: just fix it. Don't ask for hand-holding
- Point at logs, errors, failing tests -> then resolve them
- Zero context switching required from the user
- Go fix failing CI tests without being told how

### Task Management
1. **Plan First**: Write plan to 'tasks/todo.md' with checkable items
2. **Verify Plan**: Check in before starting implementation
3. **Track Progress**: Mark items complete as you go
4. **Explain Changes**: High-level summary at each step
5. **Document Results**: Add review to 'tasks/todo.md'
6. **Capture Lessons**: Update 'tasks/lessons.md' after corrections

---

## Principios de Código

- **Simplicity First**: Make every change as simple as possible. Impact minimal code.
- **No Laziness**: Find root causes. No temporary fixes. Senior developer standards.
- **Minimal Impact**: Changes should only touch what's necessary. Avoid introducing bugs.

### Code Style
- Variables y código en inglés
- Textos de UI en español
- No usar `;` en JS/JSX/TS/TSX cuando no es obligatorio
- Comentar `// MOCKED RES` en datos y funciones mockeadas
