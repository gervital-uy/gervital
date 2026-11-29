-- ════════════════════════════════════════════════════════════════════════════
-- 097_expense_vat.sql
-- IVA en los gastos fijos, variables y extraordinarios.
--
-- `amount` sigue siendo el total que sale de caja, IVA incluido. Cada gasto
-- dice qué IVA tiene ese total:
--
--   vat_type  │ vat_amount
--   ──────────┼──────────────────────────────────
--   none      │ 0  (default: todo lo cargado antes queda acá)
--   vat_10    │ round(amount - amount / 1.10, 2)
--   vat_22    │ round(amount - amount / 1.22, 2)
--   custom    │ el monto que escribe el usuario
--
-- El trigger expense_vat_sync deja vat_amount coherente con vat_type en cada
-- INSERT/UPDATE, así que para none/10/22 la base es la única fuente de verdad
-- (lo que mande el front se pisa). El front calcula lo mismo sólo para mostrar
-- el desglose en el formulario (src/services/expenses/expenseVat.js).
--
-- Sueldos, prestadores y extras de empleadas no llevan IVA y no se tocan.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. Columnas ───────────────────────────────────────────────────────────────
ALTER TABLE expenses
  ADD COLUMN vat_type   TEXT          NOT NULL DEFAULT 'none',
  ADD COLUMN vat_amount NUMERIC(12,2) NOT NULL DEFAULT 0;

ALTER TABLE fixed_expenses
  ADD COLUMN vat_type   TEXT          NOT NULL DEFAULT 'none',
  ADD COLUMN vat_amount NUMERIC(12,2) NOT NULL DEFAULT 0;

ALTER TABLE extraordinary_expenses
  ADD COLUMN vat_type   TEXT          NOT NULL DEFAULT 'none',
  ADD COLUMN vat_amount NUMERIC(12,2) NOT NULL DEFAULT 0;

ALTER TABLE expenses
  ADD CONSTRAINT expenses_vat_type_check CHECK (vat_type IN ('none', 'vat_10', 'vat_22', 'custom')),
  ADD CONSTRAINT expenses_vat_amount_check CHECK (vat_amount >= 0 AND vat_amount <= amount);

ALTER TABLE fixed_expenses
  ADD CONSTRAINT fixed_expenses_vat_type_check CHECK (vat_type IN ('none', 'vat_10', 'vat_22', 'custom')),
  ADD CONSTRAINT fixed_expenses_vat_amount_check CHECK (vat_amount >= 0 AND vat_amount <= amount);

ALTER TABLE extraordinary_expenses
  ADD CONSTRAINT extraordinary_expenses_vat_type_check CHECK (vat_type IN ('none', 'vat_10', 'vat_22', 'custom')),
  ADD CONSTRAINT extraordinary_expenses_vat_amount_check CHECK (vat_amount >= 0 AND vat_amount <= amount);

-- ── 2. Trigger: vat_amount sale del tipo ──────────────────────────────────────
CREATE OR REPLACE FUNCTION expense_vat_sync()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.vat_amount := CASE NEW.vat_type
    WHEN 'none'   THEN 0
    WHEN 'vat_10' THEN round(NEW.amount - NEW.amount / 1.10, 2)
    WHEN 'vat_22' THEN round(NEW.amount - NEW.amount / 1.22, 2)
    ELSE COALESCE(NEW.vat_amount, 0)
  END;
  RETURN NEW;
END;
$$;

CREATE TRIGGER expenses_vat_sync
  BEFORE INSERT OR UPDATE ON expenses
  FOR EACH ROW EXECUTE FUNCTION expense_vat_sync();

CREATE TRIGGER fixed_expenses_vat_sync
  BEFORE INSERT OR UPDATE ON fixed_expenses
  FOR EACH ROW EXECUTE FUNCTION expense_vat_sync();

CREATE TRIGGER extraordinary_expenses_vat_sync
  BEFORE INSERT OR UPDATE ON extraordinary_expenses
  FOR EACH ROW EXECUTE FUNCTION expense_vat_sync();

-- ── 3. Vistas: las columnas nuevas van al final ───────────────────────────────
CREATE OR REPLACE VIEW expenses_view AS
SELECT
  e.id,
  e.supplier_id AS "supplierId",
  e.category_id AS "categoryId",
  c.name        AS "categoryName",
  e.description,
  e.amount,
  e.year,
  e.month,
  e.date::TEXT AS date,
  e.notes,
  e.created_at AS "createdAt",
  e.updated_at AS "updatedAt",
  e.is_one_off  AS "isOneOff",
  e.vat_type    AS "vatType",
  e.vat_amount  AS "vatAmount"
FROM expenses e
LEFT JOIN expense_categories c ON c.id = e.category_id;

CREATE OR REPLACE VIEW extraordinary_expenses_view AS
SELECT
  e.id,
  e.supplier_id AS "supplierId",
  e.category_id AS "categoryId",
  c.name        AS "categoryName",
  e.description,
  e.amount,
  e.year,
  e.month,
  e.date::TEXT AS date,
  e.notes,
  e.created_at AS "createdAt",
  e.updated_at AS "updatedAt",
  e.vat_type    AS "vatType",
  e.vat_amount  AS "vatAmount"
FROM extraordinary_expenses e
LEFT JOIN expense_categories c ON c.id = e.category_id;

CREATE OR REPLACE VIEW fixed_expenses_view AS
SELECT
  f.id,
  f.description,
  f.category_id   AS "categoryId",
  c.name          AS "categoryName",
  f.supplier_id   AS "supplierId",
  s.name          AS "supplierName",
  f.amount,
  f.period_months AS "periodMonths",
  f.start_year    AS "startYear",
  f.start_month   AS "startMonth",
  f.end_year      AS "endYear",
  f.end_month     AS "endMonth",
  f.notes,
  f.created_at    AS "createdAt",
  f.updated_at    AS "updatedAt",
  f.vat_type      AS "vatType",
  f.vat_amount    AS "vatAmount"
FROM fixed_expenses f
LEFT JOIN expense_categories c ON c.id = f.category_id
LEFT JOIN suppliers s ON s.id = f.supplier_id;
