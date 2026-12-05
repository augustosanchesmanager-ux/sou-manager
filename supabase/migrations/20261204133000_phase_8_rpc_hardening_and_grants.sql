-- ==============================================================================
-- MIGRATION: Phase 8 — Hardening P0 de RPCs SECURITY DEFINER, Grants e Métricas
-- Data: 2026-12-04
-- Referência: ADR-012 (least-privilege EXECUTE), ADR-032-API, ADR-040..043
-- Escopo:
--   1. Revogar EXECUTE de PUBLIC e anon nas 8 RPCs SECURITY DEFINER da Fase 8.
--   2. Exigir auth.uid() IS NOT NULL no topo de todas as 8 RPCs (fail-closed).
--   3. Eliminar bypass NULL <> uuid substituindo por IS DISTINCT FROM e/ou
--      restrição estrita a Super-Admin (settle_platform_invoice).
--   4. Corrigir bug de GROUP BY com SELECT INTO em get_saas_executive_metrics().
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. public.create_api_key
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_api_key(
  p_name text,
  p_scopes text[] DEFAULT '{}'::text[],
  p_expires_at timestamptz DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  tenant_id uuid,
  name text,
  key_prefix varchar(16),
  plain_key text,
  scopes text[],
  expires_at timestamptz,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_tenant_id uuid;
  v_raw_token text;
  v_plain_key text;
  v_key_prefix varchar(16);
  v_key_hash text;
  v_new_id uuid;
  v_created_at timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.' USING ERRCODE = '42501';
  END IF;

  v_tenant_id := public.current_effective_tenant_id();
  IF v_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Não autorizado: usuário não vinculado a tenant ativo'
      USING ERRCODE = '42501';
  END IF;

  IF NOT COALESCE(public.current_is_super_admin_from_auth_uid(), false)
     AND NOT COALESCE(public.current_is_manager_from_auth_uid(v_tenant_id), false) THEN
    RAISE EXCEPTION 'Acesso negado: apenas gerentes ou administradores podem criar chaves de API.'
      USING ERRCODE = '42501';
  END IF;

  IF p_name IS NULL OR btrim(p_name) = '' THEN
    RAISE EXCEPTION 'Nome da chave é obrigatório'
      USING ERRCODE = 'P0002';
  END IF;

  v_raw_token := encode(extensions.gen_random_bytes(24), 'hex');
  v_plain_key := 'smg_live_' || v_raw_token;
  v_key_prefix := substring(v_plain_key from 1 for 16);
  v_key_hash := encode(extensions.digest(v_plain_key, 'sha256'), 'hex');

  INSERT INTO public.api_keys (
    tenant_id,
    name,
    key_prefix,
    key_hash,
    scopes,
    expires_at,
    created_by
  ) VALUES (
    v_tenant_id,
    btrim(p_name),
    v_key_prefix,
    v_key_hash,
    COALESCE(p_scopes, '{}'::text[]),
    p_expires_at,
    auth.uid()
  )
  RETURNING public.api_keys.id, public.api_keys.created_at
  INTO v_new_id, v_created_at;

  RETURN QUERY
  SELECT
    v_new_id,
    v_tenant_id,
    btrim(p_name),
    v_key_prefix,
    v_plain_key,
    COALESCE(p_scopes, '{}'::text[]),
    p_expires_at,
    v_created_at;
END;
$$;

REVOKE ALL ON FUNCTION public.create_api_key(text, text[], timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_api_key(text, text[], timestamptz) TO authenticated;

-- ------------------------------------------------------------------------------
-- 2. public.revoke_api_key
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.revoke_api_key(p_key_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_tenant_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.' USING ERRCODE = '42501';
  END IF;

  v_tenant_id := public.current_effective_tenant_id();
  IF v_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Não autorizado' USING ERRCODE = '42501';
  END IF;

  IF NOT COALESCE(public.current_is_super_admin_from_auth_uid(), false)
     AND NOT COALESCE(public.current_is_manager_from_auth_uid(v_tenant_id), false) THEN
    RAISE EXCEPTION 'Acesso negado: apenas gerentes ou administradores podem revogar chaves de API.'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.api_keys
  SET revoked_at = now()
  WHERE id = p_key_id
    AND tenant_id = v_tenant_id
    AND revoked_at IS NULL;

  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_api_key(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_api_key(uuid) TO authenticated;

-- ------------------------------------------------------------------------------
-- 3. public.install_marketplace_extension
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.install_marketplace_extension(
  p_extension_id uuid,
  p_settings jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tenant_id uuid;
  v_ext_status text;
  v_ext_active boolean;
  v_req_scopes text[];
  v_result record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.' USING ERRCODE = '42501';
  END IF;

  v_tenant_id := public.current_effective_tenant_id();
  IF v_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Nenhum tenant ativo identificado para o usuário autenticado.' USING ERRCODE = '42501';
  END IF;

  IF NOT COALESCE(public.current_is_super_admin_from_auth_uid(), false)
     AND NOT COALESCE(public.current_is_manager_from_auth_uid(v_tenant_id), false) THEN
    RAISE EXCEPTION 'Acesso negado: apenas gerentes ou administradores podem instalar extensões.'
      USING ERRCODE = '42501';
  END IF;

  SELECT status, active, required_scopes
    INTO v_ext_status, v_ext_active, v_req_scopes
    FROM public.marketplace_extensions
   WHERE id = p_extension_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Extensão não encontrada no catálogo.' USING ERRCODE = 'P0002';
  END IF;

  IF v_ext_status <> 'published' OR NOT v_ext_active THEN
    RAISE EXCEPTION 'Extensão indisponível para instalação (status: %, active: %).', v_ext_status, v_ext_active USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.tenant_extensions (
    tenant_id,
    extension_id,
    status,
    granted_scopes,
    settings,
    installed_at,
    uninstalled_at,
    updated_at
  )
  VALUES (
    v_tenant_id,
    p_extension_id,
    'active',
    v_req_scopes,
    COALESCE(p_settings, '{}'::jsonb),
    now(),
    NULL,
    now()
  )
  ON CONFLICT (tenant_id, extension_id) DO UPDATE SET
    status = 'active',
    granted_scopes = EXCLUDED.granted_scopes,
    settings = COALESCE(EXCLUDED.settings, tenant_extensions.settings),
    uninstalled_at = NULL,
    updated_at = now()
  RETURNING * INTO v_result;

  UPDATE public.marketplace_extensions
     SET install_count = (
           SELECT count(*)
             FROM public.tenant_extensions
            WHERE extension_id = p_extension_id
              AND status = 'active'
         ),
         updated_at = now()
   WHERE id = p_extension_id;

  RETURN jsonb_build_object(
    'success', true,
    'tenant_id', v_result.tenant_id,
    'extension_id', v_result.extension_id,
    'status', v_result.status,
    'granted_scopes', v_result.granted_scopes,
    'installed_at', v_result.installed_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.install_marketplace_extension(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.install_marketplace_extension(uuid, jsonb) TO authenticated;

-- ------------------------------------------------------------------------------
-- 4. public.record_integration_sync_event
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_integration_sync_event(
  p_integration_id uuid,
  p_event_type text,
  p_direction text,
  p_status text,
  p_external_ref_id text DEFAULT NULL::text,
  p_duration_ms integer DEFAULT 0,
  p_details jsonb DEFAULT '{}'::jsonb,
  p_error_message text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tenant_id uuid;
  v_is_super_admin boolean;
  v_log_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.' USING ERRCODE = '42501';
  END IF;

  v_tenant_id := public.current_effective_tenant_id();
  v_is_super_admin := COALESCE(public.current_is_super_admin_from_auth_uid(), false);

  IF v_tenant_id IS NULL AND NOT v_is_super_admin THEN
    RAISE EXCEPTION 'Acesso negado: tenant não identificado.' USING ERRCODE = '42501';
  END IF;

  IF NOT v_is_super_admin THEN
    SELECT tenant_id INTO v_tenant_id
      FROM public.tenant_integrations
     WHERE id = p_integration_id
       AND tenant_id = v_tenant_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Integração não encontrada ou não pertencente ao tenant.' USING ERRCODE = 'P0002';
    END IF;
  ELSE
    SELECT tenant_id INTO v_tenant_id
      FROM public.tenant_integrations
     WHERE id = p_integration_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Integração não encontrada.' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  INSERT INTO public.integration_sync_logs (
    tenant_id,
    integration_id,
    event_type,
    direction,
    status,
    external_ref_id,
    duration_ms,
    details,
    error_message,
    created_at
  )
  VALUES (
    v_tenant_id,
    p_integration_id,
    p_event_type,
    p_direction,
    p_status,
    p_external_ref_id,
    p_duration_ms,
    COALESCE(p_details, '{}'::jsonb),
    p_error_message,
    now()
  )
  RETURNING id INTO v_log_id;

  UPDATE public.tenant_integrations
     SET last_synced_at = now(),
         last_error_message = CASE WHEN p_status = 'failed' THEN p_error_message ELSE last_error_message END,
         status = CASE WHEN p_status = 'failed' THEN 'error' ELSE 'active' END,
         updated_at = now()
   WHERE id = p_integration_id;

  RETURN jsonb_build_object(
    'success', true,
    'log_id', v_log_id,
    'status', p_status,
    'recorded_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_integration_sync_event(uuid, text, text, text, text, integer, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_integration_sync_event(uuid, text, text, text, text, integer, jsonb, text) TO authenticated;

-- ------------------------------------------------------------------------------
-- 5. public.settle_platform_invoice (Restrita estritamente a Super-Admin)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.settle_platform_invoice(
  p_invoice_id uuid,
  p_payment_method text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_invoice record;
  v_is_super_admin boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.' USING ERRCODE = '42501';
  END IF;

  v_is_super_admin := COALESCE(public.current_is_super_admin_from_auth_uid(), false);
  IF NOT v_is_super_admin THEN
    RAISE EXCEPTION 'Acesso negado: apenas Super-Admin pode liquidar faturas da plataforma.' USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_invoice
    FROM public.platform_invoices
   WHERE id = p_invoice_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fatura com ID % não encontrada.', p_invoice_id USING ERRCODE = 'P0002';
  END IF;

  IF v_invoice.status = 'paid' THEN
    RETURN jsonb_build_object(
      'success', true,
      'idempotent', true,
      'invoice_id', v_invoice.id,
      'status', 'paid',
      'paid_at', v_invoice.paid_at
    );
  END IF;

  UPDATE public.platform_invoices
     SET status = 'paid',
         paid_at = now(),
         payment_method = COALESCE(p_payment_method, payment_method, 'pix'),
         updated_at = now()
   WHERE id = v_invoice.id;

  UPDATE public.platform_subscriptions
     SET status = 'active',
         updated_at = now()
   WHERE id = v_invoice.subscription_id
     AND status = 'past_due';

  RETURN jsonb_build_object(
    'success', true,
    'idempotent', false,
    'invoice_id', v_invoice.id,
    'status', 'paid',
    'paid_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.settle_platform_invoice(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.settle_platform_invoice(uuid, text) TO authenticated;

-- ------------------------------------------------------------------------------
-- 6. public.get_saas_executive_metrics (Subquery em by_plan corrige GROUP BY)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_saas_executive_metrics()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_is_super_admin boolean;
  v_mrr_cents bigint := 0;
  v_arr_cents bigint := 0;
  v_active_subs int := 0;
  v_past_due_subs int := 0;
  v_trialing_subs int := 0;
  v_canceled_subs int := 0;
  v_overdue_invoices_cents bigint := 0;
  v_by_plan jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.' USING ERRCODE = '42501';
  END IF;

  v_is_super_admin := COALESCE(public.current_is_super_admin_from_auth_uid(), false);
  IF NOT v_is_super_admin THEN
    RAISE EXCEPTION 'Acesso negado: apenas Super-Admin pode consultar métricas executivas de SaaS.' USING ERRCODE = '42501';
  END IF;

  SELECT
    COALESCE(count(*) FILTER (WHERE status = 'active'), 0),
    COALESCE(count(*) FILTER (WHERE status = 'past_due'), 0),
    COALESCE(count(*) FILTER (WHERE status = 'trialing'), 0),
    COALESCE(count(*) FILTER (WHERE status = 'canceled'), 0)
  INTO
    v_active_subs,
    v_past_due_subs,
    v_trialing_subs,
    v_canceled_subs
  FROM public.platform_subscriptions;

  SELECT
    COALESCE(SUM(
      CASE
        WHEN p.billing_interval = 'yearly' THEN p.price_cents / 12
        ELSE p.price_cents
      END
    ), 0)
  INTO v_mrr_cents
  FROM public.platform_subscriptions s
  JOIN public.platform_plans p ON p.id = s.plan_id
  WHERE s.status IN ('active', 'past_due');

  v_arr_cents := v_mrr_cents * 12;

  SELECT
    COALESCE(SUM(amount_cents), 0)
  INTO v_overdue_invoices_cents
  FROM public.platform_invoices
  WHERE status = 'overdue' OR (status = 'pending' AND due_date < CURRENT_DATE);

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'plan_id', sub.id,
      'slug', sub.slug,
      'name', sub.name,
      'subscribers_count', sub.subscribers_count,
      'mrr_cents', sub.mrr_cents
    )
  ), '[]'::jsonb)
  INTO v_by_plan
  FROM (
    SELECT
      p.id,
      p.slug,
      p.name,
      COUNT(s.id) AS subscribers_count,
      COALESCE(SUM(
        CASE
          WHEN s.id IS NULL THEN 0
          WHEN p.billing_interval = 'yearly' THEN p.price_cents / 12
          ELSE p.price_cents
        END
      ), 0) AS mrr_cents
    FROM public.platform_plans p
    LEFT JOIN public.platform_subscriptions s
      ON s.plan_id = p.id AND s.status IN ('active', 'past_due')
    GROUP BY p.id, p.slug, p.name, p.price_cents
    ORDER BY p.price_cents ASC
  ) sub;

  RETURN jsonb_build_object(
    'mrr_cents', v_mrr_cents,
    'arr_cents', v_arr_cents,
    'active_subscribers', v_active_subs,
    'past_due_subscribers', v_past_due_subs,
    'trialing_subscribers', v_trialing_subs,
    'canceled_subscribers', v_canceled_subs,
    'overdue_invoices_amount_cents', v_overdue_invoices_cents,
    'by_plan', v_by_plan,
    'calculated_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_saas_executive_metrics() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_saas_executive_metrics() TO authenticated;

-- ------------------------------------------------------------------------------
-- 7. public.record_enterprise_audit_event (Elimina bypass NULL <> uuid)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_enterprise_audit_event(
  p_tenant_id uuid,
  p_action text,
  p_category text,
  p_severity text DEFAULT 'info'::text,
  p_resource_type text DEFAULT 'system'::text,
  p_resource_id text DEFAULT NULL::text,
  p_details jsonb DEFAULT '{}'::jsonb,
  p_actor_email text DEFAULT NULL::text,
  p_actor_role text DEFAULT NULL::text,
  p_ip_address text DEFAULT NULL::text,
  p_user_agent text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_effective_tenant uuid;
  v_is_super_admin boolean;
  v_actor_id uuid;
  v_new_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.' USING ERRCODE = '42501';
  END IF;

  v_effective_tenant := public.current_effective_tenant_id();
  v_is_super_admin := COALESCE(public.current_is_super_admin_from_auth_uid(), false);
  v_actor_id := auth.uid();

  IF p_tenant_id IS NULL THEN
    p_tenant_id := v_effective_tenant;
  END IF;

  IF p_tenant_id IS NULL
     OR (NOT v_is_super_admin AND p_tenant_id IS DISTINCT FROM v_effective_tenant) THEN
    RAISE EXCEPTION 'Acesso negado: não é permitido registrar eventos em outro tenant.' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.enterprise_audit_logs (
    tenant_id,
    actor_id,
    actor_email,
    actor_role,
    action,
    category,
    severity,
    resource_type,
    resource_id,
    details,
    ip_address,
    user_agent,
    created_at
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    p_actor_email,
    p_actor_role,
    p_action,
    p_category,
    COALESCE(p_severity, 'info'),
    p_resource_type,
    p_resource_id,
    COALESCE(p_details, '{}'::jsonb),
    p_ip_address,
    p_user_agent,
    now()
  )
  RETURNING id INTO v_new_id;

  RETURN v_new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_enterprise_audit_event(
  uuid, text, text, text, text, text, jsonb, text, text, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_enterprise_audit_event(
  uuid, text, text, text, text, text, jsonb, text, text, text, text
) TO authenticated;

-- ------------------------------------------------------------------------------
-- 8. public.request_enterprise_data_export (Elimina bypass + exige manager)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.request_enterprise_data_export(
  p_tenant_id uuid,
  p_export_type text,
  p_expires_days integer DEFAULT 7
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_effective_tenant uuid;
  v_is_super_admin boolean;
  v_actor_id uuid;
  v_export_id uuid;
  v_expires_at timestamptz;
  v_days int;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.' USING ERRCODE = '42501';
  END IF;

  v_effective_tenant := public.current_effective_tenant_id();
  v_is_super_admin := COALESCE(public.current_is_super_admin_from_auth_uid(), false);
  v_actor_id := auth.uid();

  IF p_tenant_id IS NULL THEN
    p_tenant_id := v_effective_tenant;
  END IF;

  IF p_tenant_id IS NULL OR (
    NOT v_is_super_admin AND (
      p_tenant_id IS DISTINCT FROM v_effective_tenant
      OR NOT COALESCE(public.current_is_manager_from_auth_uid(p_tenant_id), false)
    )
  ) THEN
    RAISE EXCEPTION 'Acesso negado: solicitação de exportação de dados não autorizada.' USING ERRCODE = '42501';
  END IF;

  v_days := COALESCE(p_expires_days, 7);
  IF v_days < 1 OR v_days > 30 THEN
    v_days := 7;
  END IF;

  v_expires_at := now() + (v_days || ' days')::interval;

  INSERT INTO public.enterprise_data_exports (
    tenant_id,
    requested_by,
    export_type,
    status,
    expires_at,
    created_at
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    p_export_type,
    'pending',
    v_expires_at,
    now()
  )
  RETURNING id INTO v_export_id;

  PERFORM public.record_enterprise_audit_event(
    p_tenant_id,
    'compliance_lgpd.export_requested',
    'compliance_lgpd',
    'warning',
    'enterprise_data_exports',
    v_export_id::text,
    jsonb_build_object(
      'export_type', p_export_type,
      'expires_at', v_expires_at,
      'requested_by', v_actor_id
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'export_id', v_export_id,
    'status', 'pending',
    'export_type', p_export_type,
    'expires_at', v_expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.request_enterprise_data_export(uuid, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_enterprise_data_export(uuid, text, integer) TO authenticated;
