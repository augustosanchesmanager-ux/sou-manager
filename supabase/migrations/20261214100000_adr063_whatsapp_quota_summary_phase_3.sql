-- ==============================================================================
-- Migration: 20261214100000_adr063_whatsapp_quota_summary_phase_3.sql
-- Description: Indice de consumo por feature em ai_usage_logs e RPC segura
--              get_whatsapp_ai_quota_usage() para medidores diario/mensal (ADR-063)
-- Reference: ADR-063 (ACCEPTED) — Subfase 3
-- Governance: Local migration only — DO NOT apply to STAGING/PROD before STOP GATE 3
-- ==============================================================================

BEGIN;

-- Indice composto para leitura rapida de consumo diario/mensal por tenant e feature
CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_tenant_feature_status_created
  ON public.ai_usage_logs (tenant_id, feature, status, created_at DESC);

-- RPC controlada de resumo de quota IA (owner/manager/superadmin + FeatureKey 'whatsapp')
CREATE OR REPLACE FUNCTION public.get_whatsapp_ai_quota_usage()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid            UUID := auth.uid();
  v_is_super_admin BOOLEAN := public.current_is_super_admin_from_auth_uid();
  v_tenant_id      UUID := public.current_tenant_id_from_auth_uid();
  v_role           TEXT;
  v_daily_limit    INTEGER := 150;
  v_monthly_limit  INTEGER := 3000;
  v_timezone       TEXT := 'America/Sao_Paulo';
  v_day_start      TIMESTAMPTZ;
  v_month_start    TIMESTAMPTZ;
  v_daily_used     INTEGER := 0;
  v_monthly_used   INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: authenticated user required' USING ERRCODE = '42501';
  END IF;

  IF v_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Forbidden: tenant context not found' USING ERRCODE = '42501';
  END IF;

  IF NOT COALESCE(v_is_super_admin, false) THEN
    SELECT lower(p.role)
      INTO v_role
      FROM public.profiles p
     WHERE p.id = v_uid
       AND p.tenant_id = v_tenant_id;

    IF v_role IS NULL OR v_role NOT IN ('owner', 'admin', 'manager', 'gerente') THEN
      RAISE EXCEPTION 'Forbidden: only owner or manager can view WhatsApp AI quota summary' USING ERRCODE = '42501';
    END IF;

    IF NOT public.tenant_has_feature(v_tenant_id, 'whatsapp') THEN
      RAISE EXCEPTION 'Forbidden: WhatsApp feature unavailable for tenant' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT
    COALESCE(cfg.daily_ai_limit, 150),
    COALESCE(cfg.monthly_ai_limit, 3000),
    COALESCE(NULLIF(btrim(cfg.timezone), ''), 'America/Sao_Paulo')
    INTO v_daily_limit, v_monthly_limit, v_timezone
    FROM public.whatsapp_agent_configs cfg
   WHERE cfg.tenant_id = v_tenant_id;

  v_day_start := date_trunc('day', now() AT TIME ZONE v_timezone) AT TIME ZONE v_timezone;
  v_month_start := date_trunc('month', now() AT TIME ZONE v_timezone) AT TIME ZONE v_timezone;

  SELECT COUNT(*)::INTEGER
    INTO v_daily_used
    FROM public.ai_usage_logs l
   WHERE l.tenant_id = v_tenant_id
     AND l.feature = 'whatsapp_ai_agent'
     AND l.status = 'success'
     AND l.created_at >= v_day_start;

  SELECT COUNT(*)::INTEGER
    INTO v_monthly_used
    FROM public.ai_usage_logs l
   WHERE l.tenant_id = v_tenant_id
     AND l.feature = 'whatsapp_ai_agent'
     AND l.status = 'success'
     AND l.created_at >= v_month_start;

  RETURN jsonb_build_object(
    'daily_used', v_daily_used,
    'daily_limit', v_daily_limit,
    'monthly_used', v_monthly_used,
    'monthly_limit', v_monthly_limit,
    'timezone', v_timezone,
    'day_start_iso', v_day_start,
    'month_start_iso', v_month_start
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_whatsapp_ai_quota_usage() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_whatsapp_ai_quota_usage() TO authenticated, service_role;

COMMENT ON FUNCTION public.get_whatsapp_ai_quota_usage() IS
  'ADR-063 (Subfase 3): Retorna consumo diario e mensal do Agente IA WhatsApp no timezone do tenant (restrito a owner/manager + FeatureKey whatsapp).';

NOTIFY pgrst, 'reload schema';

COMMIT;
