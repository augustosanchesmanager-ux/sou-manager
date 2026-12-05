-- ==============================================================================
-- MIGRATION: Phase 8 — Agendamento pg_cron de Custo Zero Ocioso para webhook-dispatcher
-- Data: 2026-12-05
-- Referência: ADR-016 (Vault/Scheduler Pattern), ADR-032-WEBHOOKS
-- Escopo:
--   1. Criar public.dispatch_pending_webhooks_cron() (SECURITY DEFINER, restrita
--      estritamente a postgres/pg_cron — revogada de PUBLIC, anon e authenticated).
--   2. Short-circuit antes de qualquer chamada HTTP: retorna sem acionar pg_net
--      quando não há entregas pendentes elegíveis em public.webhook_deliveries,
--      garantindo zero invocações ociosas da Edge Function.
--   3. Ler URL e segredo de despacho exclusivamente do Supabase Vault
--      (vault.decrypted_secrets), sem segredos em texto claro no SQL ou cron.job.
--   4. Registrar o job 'phase8-webhook-dispatcher' (* * * * *) de forma
--      idempotente via cron.unschedule() + cron.schedule().
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.dispatch_pending_webhooks_cron()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, net, vault, pg_temp
AS $$
DECLARE
  v_has_pending boolean := false;
  v_url text;
  v_secret text;
  v_request_id bigint;
BEGIN
  SELECT EXISTS (
    SELECT 1
      FROM public.webhook_deliveries
     WHERE status = 'pending'
       AND (next_retry_at IS NULL OR next_retry_at <= now())
  ) INTO v_has_pending;

  IF NOT v_has_pending THEN
    RETURN jsonb_build_object(
      'dispatched', false,
      'reason', 'no_pending_deliveries'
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
   WHERE name = 'webhook_dispatcher_url'
   LIMIT 1;

  SELECT decrypted_secret
    INTO v_secret
    FROM vault.decrypted_secrets
   WHERE name = 'webhook_dispatcher_secret'
   LIMIT 1;

  IF v_url IS NULL OR btrim(v_url) = '' OR v_secret IS NULL OR btrim(v_secret) = '' THEN
    RAISE WARNING '[phase8-webhook-dispatcher] Vault secrets webhook_dispatcher_url/webhook_dispatcher_secret não configurados.';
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
    body := '{}'::jsonb
  ) INTO v_request_id;

  RETURN jsonb_build_object(
    'dispatched', true,
    'request_id', v_request_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.dispatch_pending_webhooks_cron() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.dispatch_pending_webhooks_cron() FROM anon, authenticated;

COMMENT ON FUNCTION public.dispatch_pending_webhooks_cron() IS
  'Fase 8: dispara webhook-dispatcher via pg_net/Vault apenas quando há webhook_deliveries elegíveis (zero custo ocioso).';

-- Agendamento idempotente: cron.unschedule() + cron.schedule() — nunca UPDATE em cron.job
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RAISE NOTICE 'pg_cron ausente: job phase8-webhook-dispatcher NÃO agendado.';
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'phase8-webhook-dispatcher') THEN
    PERFORM cron.unschedule('phase8-webhook-dispatcher');
  END IF;

  PERFORM cron.schedule(
    'phase8-webhook-dispatcher',
    '* * * * *',
    'SELECT public.dispatch_pending_webhooks_cron();'
  );
END $$;
