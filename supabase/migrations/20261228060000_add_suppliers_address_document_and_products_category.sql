-- Idempotent alignment: version missing columns used by frontend/repositories
-- (pages/Suppliers.tsx, domain/supply/repository.ts, domain/stock/stockRepository.ts)
-- Covers public and any provisioned domain schemas (barber/auto/club/estetica) when multi-schema is enabled.
-- Rollback:
--   ALTER TABLE public.suppliers DROP COLUMN IF EXISTS address, DROP COLUMN IF EXISTS document;
--   ALTER TABLE public.products DROP COLUMN IF EXISTS category;

ALTER TABLE public.suppliers
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS document TEXT;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'Geral';

DO $$
DECLARE
  v_schema text;
BEGIN
  FOREACH v_schema IN ARRAY ARRAY['barber', 'auto', 'club', 'estetica']
  LOOP
    IF EXISTS (
      SELECT 1 FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = v_schema AND c.relname = 'suppliers' AND c.relkind = 'r'
    ) THEN
      EXECUTE format(
        'ALTER TABLE %I.suppliers ADD COLUMN IF NOT EXISTS address TEXT, ADD COLUMN IF NOT EXISTS document TEXT',
        v_schema
      );
    END IF;

    IF EXISTS (
      SELECT 1 FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = v_schema AND c.relname = 'products' AND c.relkind = 'r'
    ) THEN
      EXECUTE format(
        'ALTER TABLE %I.products ADD COLUMN IF NOT EXISTS category TEXT DEFAULT ''Geral''',
        v_schema
      );
    END IF;
  END LOOP;
END $$;
