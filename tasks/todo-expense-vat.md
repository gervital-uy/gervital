# IVA en gastos

El monto que se carga es el **total con IVA**. Cada gasto dice si tiene IVA: sin IVA
(default), 10%, 22% o libre (el usuario escribe el monto de IVA a mano).

Aplica a: gastos fijos (`fixed_expenses`), variables (`expenses`) y extraordinarios
(`extraordinary_expenses`). No aplica a sueldos, prestadores ni extras de empleadas.

## Modelo

Por tabla, dos columnas:

- `vat_type TEXT NOT NULL DEFAULT 'none' CHECK (vat_type IN ('none','vat_10','vat_22','custom'))`
- `vat_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (vat_amount >= 0 AND vat_amount <= amount)`

Un trigger `BEFORE INSERT OR UPDATE` deja `vat_amount` coherente con el tipo, así que
la base es la única fuente de verdad:
- `none` → 0
- `vat_10` → `round(amount - amount / 1.10, 2)`
- `vat_22` → `round(amount - amount / 1.22, 2)`
- `custom` → lo que mandó el usuario

Las filas actuales quedan en `none` / 0 por el default (101 filas: 62 variables, 39 fijos,
0 extraordinarios).

`amount` no cambia de significado: sigue siendo lo que sale de caja. El dashboard no se toca.

## Pasos

- [x] Migración `097_expense_vat.sql`: columnas + checks + trigger en las 3 tablas,
      y agregar `vatType`/`vatAmount` al final de las 3 vistas (`CREATE OR REPLACE VIEW`)
- [x] Lógica pura `src/services/expenses/expenseVat.js` (opciones, `vatAmountFor`, neto)
      + tests (mismo redondeo que el trigger, sólo para mostrar en el form)
- [x] Servicios: `expenseService`, `fixedExpenseService`, `extraordinaryExpenseService`
      leen/escriben `vat_type` y `vat_amount`
- [x] UI: componente `VatField` (select Sin IVA / 10% / 22% / Libre; con Libre aparece
      "Monto de IVA"; debajo "Neto $X · IVA $Y") en los modales Fijo, Variable y
      Extraordinario. Etiqueta del monto: "Monto total (con IVA)"
- [x] "Copiar del mes pasado" copia el tipo de IVA (y el monto si es libre)
- [x] Cards: línea chica "IVA $Y" cuando el gasto tiene IVA
- [x] Aplicar la migración a prod, verificar que las 101 filas quedaron en none/0
- [x] Recompilar Tailwind, `npm test`, `npm run build`
- [x] Actualizar claude.md (modelo Expense)

## Fuera de alcance

- Descontar el IVA compras del "IVA a pagar" del dashboard v2 o mostrar gastos sin IVA.

## Resultado (2026-11-29)

- Migración 097 aplicada a prod. 62 variables + 39 fijos quedaron `none` / 0 (no había extraordinarios).
- Trigger probado en transacción con rollback: 1100 al 10% → 100.00; 1000 al 22% → 180.33;
  libre 150.50 se respeta; pasar de libre a 22% recalcula (1220 → 220.00).
- Las 3 vistas exponen `vatType` / `vatAmount`.
- `expenseVat.test.js` (10 tests), suite completa 951/951, `CI=true npm run build` sin warnings.
  Tailwind recompilado: no hubo clases nuevas.
- No probado en el navegador (no hay sesión de prueba a mano).
