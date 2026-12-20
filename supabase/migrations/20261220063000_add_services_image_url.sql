-- ============================================================================
-- Migration: 20261220063000_add_services_image_url.sql
-- Purpose:
--   Garante que public.services possua a coluna opcional image_url TEXT NULL
--   utilizada por public.get_public_tenant_profile(TEXT) e pelo cadastro
--   de serviços com foto (pages/Services.tsx).
-- ============================================================================

BEGIN;

ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS image_url TEXT NULL;

NOTIFY pgrst, 'reload schema';

COMMIT;
