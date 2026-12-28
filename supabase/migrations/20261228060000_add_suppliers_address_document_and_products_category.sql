-- Idempotent alignment: version missing columns used by frontend/repositories
-- (pages/Suppliers.tsx, domain/supply/repository.ts, domain/stock/stockRepository.ts)
-- Rollback:
--   ALTER TABLE public.suppliers DROP COLUMN IF EXISTS address, DROP COLUMN IF EXISTS document;
--   ALTER TABLE public.products DROP COLUMN IF EXISTS category;

ALTER TABLE public.suppliers
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS document TEXT;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'Geral';
