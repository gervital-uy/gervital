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

- [ ] Migración `097_expense_vat.sql`: columnas + checks + trigger en las 3 tablas,
      y agregar `vatType`/`vatAmount` al final de las 3 vistas (`CREATE OR REPLACE VIEW`)
- [ ] Lógica pura `src/services/expenses/expenseVat.js` (opciones, `vatAmountFor`, neto)
      + tests (mismo redondeo que el trigger, sólo para mostrar en el form)
- [ ] Servicios: `expenseService`, `fixedExpenseService`, `extraordinaryExpenseService`
      leen/escriben `vat_type` y `vat_amount`
- [ ] UI: componente `VatField` (select Sin IVA / 10% / 22% / Libre; con Libre aparece
      "Monto de IVA"; debajo "Neto $X · IVA $Y") en los modales Fijo, Variable y
      Extraordinario. Etiqueta del monto: "Monto total (con IVA)"
- [ ] "Copiar del mes pasado" copia el tipo de IVA (y el monto si es libre)
- [ ] Cards: línea chica "IVA $Y" cuando el gasto tiene IVA
- [ ] Aplicar la migración a prod, verificar que las 101 filas quedaron en none/0
- [ ] Recompilar Tailwind, `npm test`, `npm run build`
- [ ] Actualizar claude.md (modelo Expense)

## Fuera de alcance

- Descontar el IVA compras del "IVA a pagar" del dashboard v2 o mostrar gastos sin IVA.
