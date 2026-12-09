-- 100: periodicidad libre en gastos fijos.
-- La 036 limitó period_months a (1,2,3,4,6,12). Ahora acepta bienal (24) y cualquier
-- cantidad entera de meses hasta 60 (5 años). Las cuentas (hitsMonth, monthlyAmount,
-- nextPayment en fixedExpenseCalc.js) ya eran genéricas; ninguna función SQL lee la columna.
-- Aditivo: todas las filas existentes (1, 2, 6, 12) siguen siendo válidas.

ALTER TABLE fixed_expenses DROP CONSTRAINT fixed_expenses_period_months_check;

ALTER TABLE fixed_expenses ADD CONSTRAINT fixed_expenses_period_months_check
  CHECK (period_months BETWEEN 1 AND 60);
