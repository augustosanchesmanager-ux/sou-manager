-- =============================================================================
-- Migration: 20261231021500_fix_purge_expired_exports_storage_api.sql
-- Purpose: Replace direct `DELETE FROM storage.objects` (blocked by Supabase
--          Storage trigger `storage.protect_delete()` with SQLSTATE 42501)
--          with a zero-idle-cost pg_cron -> pg_net -> Edge Function
--          (`purge-expired-exports`) flow that deletes expired objects via
--          the official Storage API.
--
-- Retention policy (LGPD, PO decision 2026-11-13): 7 days for private bucket
-- 'exports'.
--
-- Vault secrets required before enabling live dispatch:
--   - purge_exports_url    : https://<project-ref>.supabase.co/functions/v1/purge-expired-exports
--   - purge_exports_secret : shared secret matching PURGE_EXPORTS_SECRET in Edge Runtime
-- =============================================================================

BEGIN;

-- 1. Read-only helper RPC for the Edge Function (service_role only)
CREATE OR REPLACE FUNCTION public.list_expired_export_paths(
  p_retention_days integer DEFAULT 7,
  p_limit integer DEFAULT 100
)
RETURNS text[]
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, storage, pg_temp
AS $$
  SELECT COALESCE(array_agg(expired.name), ARRAY[]::text[])
  FROM (
    SELECT o.name
    FROM storage.objects o
    WHERE o.bucket_id = 'exports'
      AND o.created_at < now() - make_interval(days => GREATEST(1, COALESCE(p_retention_days, 7)))
    ORDER BY o.created_at ASC
    LIMIT GREATEST(1, LEAST(500, COALESCE(p_limit, 100)))
  ) AS expired;
$$;

REVOKE ALL ON FUNCTION public.list_expired_export_paths(integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.list_expired_export_paths(integer, integer) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_expired_export_paths(integer, integer) TO service_role;

COMMENT ON FUNCTION public.list_expired_export_paths(integer, integer) IS
  'LGPD: lista caminhos expirados no bucket exports (somente leitura) para remoção oficial via Storage API na Edge Function purge-expired-exports.';

-- 2. Zero-idle-cost pg_cron dispatcher (short-circuit SQL -> pg_net + Vault)
CREATE OR REPLACE FUNCTION public.purge_expired_exports_cron()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, storage, net, vault, pg_temp
AS $$
DECLARE
  v_has_expired boolean := false;
  v_url text;
  v_secret text;
  v_request_id bigint;
BEGIN
  SELECT EXISTS (
    SELECT 1
      FROM storage.objects
     WHERE bucket_id = 'exports'
       AND created_at < now() - interval '7 days'
  ) INTO v_has_expired;

  IF NOT v_has_expired THEN
    RETURN jsonb_build_object(
      'dispatched', false,
      'reason', 'no_expired_exports'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    RETURN jsonb_build_object(
      'dispatched', false,
      'reason', 'pg_net_unavailable'
    );
  END IF;

  SELECT decrypted_secret
    INTO v_url
    FROM vault.decrypted_secrets
   WHERE name = 'purge_exports_url'
   LIMIT 1;

  SELECT decrypted_secret
    INTO v_secret
    FROM vault.decrypted_secrets
   WHERE name = 'purge_exports_secret'
   LIMIT 1;

  IF v_url IS NULL OR btrim(v_url) = '' OR v_secret IS NULL OR btrim(v_secret) = '' THEN
    RAISE WARNING '[purge-expired-exports] Vault secrets purge_exports_url/purge_exports_secret não configurados.';
    RETURN jsonb_build_object(
      'dispatched', false,
      'reason', 'missing_vault_config'
    );
  END IF;

  SELECT net.http_post(
    url := btrim(v_url),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-worker-secret', v_secret
    ),
    body := jsonb_build_object('source', 'pg_cron')
  ) INTO v_request_id;

  RETURN jsonb_build_object(
    'dispatched', true,
    'request_id', v_request_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_exports_cron() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.purge_expired_exports_cron() FROM anon, authenticated;

COMMENT ON FUNCTION public.purge_expired_exports_cron() IS
  'LGPD: dispara a Edge Function purge-expired-exports via pg_net/Vault apenas quando há arquivos expirados (>7d) no bucket exports (zero custo ocioso).';

-- 3. Remove legacy direct SQL DELETE from public.purge_expired_exports()
--    Preserves signature for safety, delegating to the async Storage API dispatcher.
CREATE OR REPLACE FUNCTION public.purge_expired_exports()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.purge_expired_exports_cron();
  RETURN 0;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_exports() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.purge_expired_exports() FROM anon, authenticated;

COMMENT ON FUNCTION public.purge_expired_exports() IS
  'DEPRECATED (compat): delega para purge_expired_exports_cron() (Storage API). Deleção direta em storage.objects é bloqueada por storage.protect_delete() (42501).';

-- 4. Re-schedule pg_cron job idempotently (cron.unschedule + cron.schedule — never UPDATE cron.job)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RAISE NOTICE 'pg_cron ausente: purga automática de exports NÃO agendada.';
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'purge-expired-exports') THEN
    PERFORM cron.unschedule('purge-expired-exports');
  END IF;

  PERFORM cron.schedule(
    'purge-expired-exports',
    '30 6 * * *', -- 03:30 America/Sao_Paulo (UTC-3)
    'SELECT public.purge_expired_exports_cron();'
  );
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
