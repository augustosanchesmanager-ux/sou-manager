BEGIN;

-- ============================================================================
-- Security Hardening (follow-up #511): lock search_path on
-- public.set_cut_gallery_updated_at() created by 20261219160000_cut_gallery_and_storage.sql
-- ============================================================================

DO $$
BEGIN
  IF to_regprocedure('public.set_cut_gallery_updated_at()') IS NOT NULL THEN
    ALTER FUNCTION public.set_cut_gallery_updated_at() SET search_path = public, pg_temp;
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
