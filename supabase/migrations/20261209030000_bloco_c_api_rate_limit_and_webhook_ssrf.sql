BEGIN;

-- ============================================================================
-- Bloco C (Q-08 & Q-09 / GAP-11):
--   1. Persistent API Gateway rate-limit counters (minute + day buckets)
--      sized for Supabase Free Tier (pro: 30/min & 500/day; premium: 60/min & 1500/day).
--   2. Anti-SSRF validation trigger on public.webhook_subscriptions enforcing
--      https:// only and blocking localhost / private / loopback / link-local hosts.
--   3. ADR-012 grants: rate-limit RPC restricted strictly to service_role.
-- ============================================================================

-- 1. API Key Rate Limit Buckets
CREATE TABLE IF NOT EXISTS public.api_key_rate_limits (
  api_key_id UUID NOT NULL,
  bucket_type TEXT NOT NULL CHECK (bucket_type IN ('minute', 'day')),
  bucket_key TEXT NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (api_key_id, bucket_type, bucket_key)
);

ALTER TABLE public.api_key_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.api_key_rate_limits FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.check_and_increment_api_rate_limit(
  p_api_key_id UUID,
  p_tenant_id UUID,
  p_now TIMESTAMPTZ DEFAULT now()
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := COALESCE(p_now, now());
  v_minute_key TEXT := to_char(v_now AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI');
  v_day_key TEXT := to_char(v_now AT TIME ZONE 'UTC', 'YYYY-MM-DD');
  v_minute_count INTEGER;
  v_day_count INTEGER;
BEGIN
  IF p_api_key_id IS NULL OR p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'api_key_id e tenant_id sao obrigatorios';
  END IF;

  INSERT INTO public.api_key_rate_limits (api_key_id, bucket_type, bucket_key, request_count, updated_at)
  VALUES (p_api_key_id, 'minute', v_minute_key, 1, v_now)
  ON CONFLICT (api_key_id, bucket_type, bucket_key)
  DO UPDATE SET
    request_count = public.api_key_rate_limits.request_count + 1,
    updated_at = v_now
  RETURNING request_count INTO v_minute_count;

  INSERT INTO public.api_key_rate_limits (api_key_id, bucket_type, bucket_key, request_count, updated_at)
  VALUES (p_api_key_id, 'day', v_day_key, 1, v_now)
  ON CONFLICT (api_key_id, bucket_type, bucket_key)
  DO UPDATE SET
    request_count = public.api_key_rate_limits.request_count + 1,
    updated_at = v_now
  RETURNING request_count INTO v_day_count;

  -- Opportunistic cleanup of stale minute buckets older than 2 hours
  DELETE FROM public.api_key_rate_limits
  WHERE bucket_type = 'minute'
    AND updated_at < (v_now - INTERVAL '2 hours');

  RETURN jsonb_build_object(
    'minute_count', v_minute_count,
    'day_count', v_day_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_and_increment_api_rate_limit(UUID, UUID, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_increment_api_rate_limit(UUID, UUID, TIMESTAMPTZ) TO service_role;

-- 2. Anti-SSRF validation on public.webhook_subscriptions registration (Q-09)
CREATE OR REPLACE FUNCTION public.validate_webhook_subscription_url()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_url TEXT := btrim(COALESCE(NEW.url, ''));
  v_host TEXT;
BEGIN
  IF v_url = '' OR v_url !~* '^https://' THEN
    RAISE EXCEPTION 'Webhook URL deve usar exclusivamente o protocolo https://';
  END IF;

  -- Reject embedded credentials (https://user:pass@host)
  IF v_url ~* '^https://[^/?#]*@' THEN
    RAISE EXCEPTION 'Webhook URL nao pode conter credenciais embutidas';
  END IF;

  -- Extract authority host (strip scheme, path/query, port, brackets)
  v_host := lower(regexp_replace(v_url, '^https://([^/?#]+).*$', '\1', 'i'));
  v_host := regexp_replace(v_host, ':[0-9]+$', '');
  v_host := trim(both '[]' from v_host);
  v_host := rtrim(v_host, '.');

  IF v_host = ''
     OR v_host IN ('localhost', 'localhost.localdomain', 'ip6-localhost', 'ip6-loopback', 'metadata', 'metadata.google.internal')
     OR v_host ~ '\.(localhost|local|localdomain|internal|home\.arpa)$'
     OR v_host ~ '^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.|100\.(6[4-9]|[7-9][0-9]|1[0-1][0-9]|12[0-7])\.)'
     OR v_host ~ '^(::1?|0:0:0:0:0:0:0:[01]|fc|fd|fe[89ab]|::ffff:)'
     OR v_host ~ '^(0x[0-9a-f]+|[0-9]+)$' THEN
    RAISE EXCEPTION 'Webhook URL bloqueada pela politica anti-SSRF (host privado/loopback/interno): %', v_host;
  END IF;

  NEW.url := v_url;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.webhook_subscriptions') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_validate_webhook_subscription_url ON public.webhook_subscriptions;
    CREATE TRIGGER trg_validate_webhook_subscription_url
      BEFORE INSERT OR UPDATE OF url ON public.webhook_subscriptions
      FOR EACH ROW
      EXECUTE FUNCTION public.validate_webhook_subscription_url();
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
