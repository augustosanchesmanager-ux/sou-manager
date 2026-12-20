-- ==============================================================================
-- Migration: 20261214070000_adr063_whatsapp_ai_worker_phase_2.sql
-- Description: Claim atomico com TTL de 2 min (FOR UPDATE SKIP LOCKED) e
--              fallback pg_cron (1 min, zero custo ocioso) para whatsapp-ai-worker
-- Reference: ADR-063 (ACCEPTED) — Subfase 2
-- Governance: Local migration only — DO NOT apply to STAGING/PROD before STOP GATE 2
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. RPC de Claim Atomico com TTL de Recuperacao de 2 Minutos
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_pending_whatsapp_ai_conversations(
  p_limit INTEGER DEFAULT 10
)
RETURNS TABLE (
  conversation_id       UUID,
  tenant_id             UUID,
  remote_jid            TEXT,
  contact_phone         TEXT,
  contact_name          TEXT,
  pending_ai_reply_at   TIMESTAMPTZ,
  agent_name            TEXT,
  tone                  TEXT,
  custom_instructions   TEXT,
  handoff_pause_minutes INTEGER,
  debounce_seconds      INTEGER,
  out_of_hours_only     BOOLEAN,
  timezone              TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_effective_limit INTEGER := LEAST(50, GREATEST(1, COALESCE(p_limit, 10)));
BEGIN
  RETURN QUERY
  WITH eligible AS (
    SELECT c.id
      FROM public.whatsapp_conversations c
      JOIN public.whatsapp_agent_configs cfg
        ON cfg.tenant_id = c.tenant_id
     WHERE cfg.enabled = true
       AND c.status = 'open'
       AND c.pending_ai_reply_at IS NOT NULL
       AND c.pending_ai_reply_at <= now()
       AND (c.ai_paused_until IS NULL OR c.ai_paused_until <= now())
       AND (
         c.processing_locked_at IS NULL
         OR c.processing_locked_at < now() - interval '2 minutes'
       )
     ORDER BY c.pending_ai_reply_at ASC
     LIMIT v_effective_limit
     FOR UPDATE OF c SKIP LOCKED
  ),
  claimed AS (
    UPDATE public.whatsapp_conversations c
       SET processing_locked_at = now(),
           updated_at = now()
      FROM eligible e
     WHERE c.id = e.id
    RETURNING
      c.id,
      c.tenant_id,
      c.remote_jid,
      c.contact_phone,
      c.contact_name,
      c.pending_ai_reply_at
  )
  SELECT
    cl.id AS conversation_id,
    cl.tenant_id,
    cl.remote_jid,
    cl.contact_phone,
    cl.contact_name,
    cl.pending_ai_reply_at,
    cfg.agent_name,
    cfg.tone,
    cfg.custom_instructions,
    cfg.handoff_pause_minutes,
    cfg.debounce_seconds,
    cfg.out_of_hours_only,
    cfg.timezone
  FROM claimed cl
  JOIN public.whatsapp_agent_configs cfg
    ON cfg.tenant_id = cl.tenant_id;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_pending_whatsapp_ai_conversations(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_pending_whatsapp_ai_conversations(INTEGER) TO service_role;

COMMENT ON FUNCTION public.claim_pending_whatsapp_ai_conversations(INTEGER) IS
  'ADR-063 (Subfase 2): Reivindica atomicamente conversas WhatsApp apos debounce com FOR UPDATE SKIP LOCKED e TTL de recuperacao de 2 minutos.';

-- ------------------------------------------------------------------------------
-- 2. Fallback pg_cron (1 min — apenas Safety Net, short-circuit de custo zero)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dispatch_pending_whatsapp_ai_cron()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, net, vault, pg_temp
AS $$
DECLARE
  v_has_pending BOOLEAN := false;
  v_url         TEXT;
  v_secret      TEXT;
  v_request_id  BIGINT;
BEGIN
  -- Short-circuit: zero chamadas HTTP/Edge Function quando nao ha conversas represadas
  SELECT EXISTS (
    SELECT 1
      FROM public.whatsapp_conversations c
      JOIN public.whatsapp_agent_configs cfg
        ON cfg.tenant_id = c.tenant_id
     WHERE cfg.enabled = true
       AND c.status = 'open'
       AND c.pending_ai_reply_at IS NOT NULL
       AND c.pending_ai_reply_at <= now()
       AND (c.ai_paused_until IS NULL OR c.ai_paused_until <= now())
       AND (
         c.processing_locked_at IS NULL
         OR c.processing_locked_at < now() - interval '2 minutes'
       )
  ) INTO v_has_pending;

  IF NOT v_has_pending THEN
    RETURN jsonb_build_object(
      'dispatched', false,
      'reason', 'no_pending_conversations'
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
   WHERE name = 'whatsapp_ai_worker_url'
   LIMIT 1;

  SELECT decrypted_secret
    INTO v_secret
    FROM vault.decrypted_secrets
   WHERE name = 'whatsapp_ai_worker_secret'
   LIMIT 1;

  IF v_url IS NULL OR btrim(v_url) = '' OR v_secret IS NULL OR btrim(v_secret) = '' THEN
    RAISE WARNING '[adr063-whatsapp-ai-worker-fallback] Vault secrets whatsapp_ai_worker_url/whatsapp_ai_worker_secret nao configurados.';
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
    body := jsonb_build_object('source', 'pg_cron_fallback')
  ) INTO v_request_id;

  RETURN jsonb_build_object(
    'dispatched', true,
    'request_id', v_request_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.dispatch_pending_whatsapp_ai_cron() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.dispatch_pending_whatsapp_ai_cron() IS
  'ADR-063 (Subfase 2): Safety net pg_cron (1 min) que dispara whatsapp-ai-worker via pg_net/Vault apenas se houver conversas represadas.';

-- Agendamento idempotente: cron.unschedule() + cron.schedule() — nunca UPDATE em cron.job
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RAISE NOTICE 'pg_cron ausente: job adr063-whatsapp-ai-worker-fallback NAO agendado.';
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'adr063-whatsapp-ai-worker-fallback') THEN
    PERFORM cron.unschedule('adr063-whatsapp-ai-worker-fallback');
  END IF;

  PERFORM cron.schedule(
    'adr063-whatsapp-ai-worker-fallback',
    '* * * * *',
    'SELECT public.dispatch_pending_whatsapp_ai_cron();'
  );
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
