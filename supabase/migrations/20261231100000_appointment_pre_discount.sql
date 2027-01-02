-- =============================================================================
-- Migration: 20261231100000_appointment_pre_discount.sql
-- Objetivo:
--   Suportar desconto previo no agendamento (R$ ou %) com motivo obrigatorio,
--   trilha de auditoria (quem aplicou e quando), validacao de perfil gestor
--   no banco e propagacao atomica para comandas (mantendo comanda_items.unit_price
--   no valor cheio de catalogo para nao duplicar em relatorios e mantendo
--   comissao calculada sobre o valor efetivamente recebido).
--
-- Regras PO:
--   1. Desconto em R$ (fixed) ou % (percent), limitado ao total dos servicos.
--   2. Motivo obrigatorio quando desconto > 0 (ERRCODE 22023).
--   3. Apenas gestor/admin/owner/superadmin aplica/altera/remove (ERRCODE 42501).
--   4. Comanda nasce com discount, total liquido e discount_origin = 'appointment'.
--   5. Agendamento online publico (create_public_booking) permanece intocado.
-- =============================================================================

BEGIN;

-- 1. Colunas de desconto e auditoria em public.appointments
ALTER TABLE public.appointments
  ADD COLUMN IF NOT EXISTS discount_type TEXT DEFAULT NULL
    CHECK (discount_type IS NULL OR discount_type IN ('fixed', 'percent')),
  ADD COLUMN IF NOT EXISTS discount_value NUMERIC(10, 2) DEFAULT NULL
    CHECK (discount_value IS NULL OR discount_value >= 0),
  ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(10, 2) NOT NULL DEFAULT 0
    CHECK (discount_amount >= 0),
  ADD COLUMN IF NOT EXISTS discount_reason TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS discount_applied_by UUID DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS discount_applied_at TIMESTAMPTZ DEFAULT NULL;

-- 2. Colunas de origem e auditoria do desconto em public.comandas
ALTER TABLE public.comandas
  ADD COLUMN IF NOT EXISTS discount_origin TEXT DEFAULT NULL
    CHECK (discount_origin IS NULL OR discount_origin IN ('appointment', 'checkout')),
  ADD COLUMN IF NOT EXISTS discount_reason TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS discount_applied_by UUID DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS discount_applied_at TIMESTAMPTZ DEFAULT NULL;

-- 3. Helper de permissao de gestor para o tenant informado
CREATE OR REPLACE FUNCTION public.is_current_user_manager_for_tenant(p_tenant_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $func$
BEGIN
  IF auth.uid() IS NULL OR p_tenant_id IS NULL THEN
    RETURN FALSE;
  END IF;

  IF COALESCE(public.current_is_super_admin_from_auth_uid(), FALSE) THEN
    RETURN TRUE;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.tenant_id = p_tenant_id
      AND LOWER(COALESCE(p.role, '')) IN ('manager', 'admin', 'owner', 'superadmin', 'super_admin')
  ) THEN
    RETURN TRUE;
  END IF;

  IF to_regclass('public.user_tenants') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1
      FROM public.user_tenants ut
      WHERE ut.user_id = auth.uid()
        AND ut.tenant_id = p_tenant_id
        AND LOWER(COALESCE(ut.role, '')) IN ('manager', 'admin', 'owner', 'superadmin', 'super_admin')
    ) THEN
      RETURN TRUE;
    END IF;
  END IF;

  RETURN FALSE;
END;
$func$;

REVOKE ALL ON FUNCTION public.is_current_user_manager_for_tenant(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_user_manager_for_tenant(UUID) TO authenticated;

-- 4. Drop assinaturas antigas para evitar sobrecarga ambigua no PostgREST
DROP FUNCTION IF EXISTS public.create_appointment_with_comanda(
  UUID, UUID, TEXT, TEXT, UUID, UUID, TIMESTAMPTZ, NUMERIC, TEXT, TEXT, BOOLEAN
);

DROP FUNCTION IF EXISTS public.create_appointment_with_services(
  UUID, UUID, TEXT, TEXT, UUID, TIMESTAMPTZ, TEXT, TEXT, JSONB
);

DROP FUNCTION IF EXISTS public.sync_comanda_from_appointment(
  UUID, UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ, JSONB, TEXT, BOOLEAN
);

-- 5. create_appointment_with_comanda (com desconto previo opcional)
CREATE OR REPLACE FUNCTION public.create_appointment_with_comanda(
  p_tenant_id UUID,
  p_client_id UUID DEFAULT NULL,
  p_client_name TEXT DEFAULT NULL,
  p_client_phone TEXT DEFAULT NULL,
  p_service_id UUID DEFAULT NULL,
  p_staff_id UUID DEFAULT NULL,
  p_start_time TIMESTAMPTZ DEFAULT NULL,
  p_price NUMERIC DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL,
  p_is_overbooked BOOLEAN DEFAULT false,
  p_discount_type TEXT DEFAULT NULL,
  p_discount_value NUMERIC DEFAULT NULL,
  p_discount_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $func$
DECLARE
  v_current_tenant_id UUID;
  v_is_super_admin BOOLEAN := false;
  v_timezone TEXT := 'America/Sao_Paulo';
  v_client_name TEXT;
  v_service_name TEXT;
  v_staff_name TEXT;
  v_service_price NUMERIC(10, 2) := 0;
  v_service_duration_minutes NUMERIC := 30;
  v_duration_hours NUMERIC(4, 2) := 1;
  v_end_time TIMESTAMPTZ;
  v_appointment_id UUID;
  v_comanda_id UUID;
  v_comanda_item_id UUID;
  v_existing_appointment JSONB;
  v_comanda_status TEXT := 'open';
  v_sub_id UUID;
  v_eligible BOOLEAN := false;
  v_reason TEXT;
  v_avail_credits INTEGER := 0;
  v_plan_preview JSONB;
  v_discount_type TEXT := NULL;
  v_discount_value NUMERIC(10, 2) := NULL;
  v_discount_amount NUMERIC(10, 2) := 0;
  v_discount_reason TEXT := NULL;
  v_discount_applied_by UUID := NULL;
  v_discount_applied_at TIMESTAMPTZ := NULL;
  v_comanda_discount_origin TEXT := NULL;
  v_net_total NUMERIC(10, 2) := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Usuario nao autenticado';
  END IF;

  IF p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Tenant invalido para criar agendamento';
  END IF;

  SELECT public.current_tenant_id_from_auth_uid(), public.current_is_super_admin_from_auth_uid()
  INTO v_current_tenant_id, v_is_super_admin;

  IF NOT COALESCE(v_is_super_admin, false) AND p_tenant_id <> v_current_tenant_id THEN
    RAISE EXCEPTION 'Tenant invalido para criar agendamento';
  END IF;

  IF p_service_id IS NULL OR p_staff_id IS NULL OR p_start_time IS NULL THEN
    RAISE EXCEPTION 'Preencha todos os campos obrigatorios';
  END IF;

  SELECT COALESCE(NULLIF(BTRIM(ts.timezone), ''), 'America/Sao_Paulo')
  INTO v_timezone
  FROM public.tenant_settings ts
  WHERE ts.tenant_id = p_tenant_id
  LIMIT 1;
  v_timezone := COALESCE(v_timezone, 'America/Sao_Paulo');

  IF p_idempotency_key IS NOT NULL THEN
    SELECT jsonb_build_object(
      'appointment_id', a.id,
      'comanda_id', c.id,
      'comanda_item_id', ci.id,
      'service_price', COALESCE(NULLIF(to_jsonb(a)->>'price', '')::numeric, 0),
      'discount_amount', COALESCE(a.discount_amount, 0),
      'total_price', COALESCE(c.total, COALESCE(NULLIF(to_jsonb(a)->>'price', '')::numeric, 0)),
      'appointment_status', a.status
    ) INTO v_existing_appointment
    FROM public.appointments a
    LEFT JOIN public.comandas c ON c.appointment_id = a.id AND c.tenant_id = a.tenant_id
    LEFT JOIN public.comanda_items ci ON ci.comanda_id = c.id AND ci.tenant_id = a.tenant_id
    WHERE a.idempotency_key = p_idempotency_key AND a.tenant_id = p_tenant_id
    LIMIT 1;

    IF v_existing_appointment IS NOT NULL THEN
      RETURN v_existing_appointment;
    END IF;
  END IF;

  SELECT
    s.name,
    COALESCE(NULLIF(to_jsonb(s)->>'price', '')::numeric, 0),
    COALESCE(
      NULLIF(to_jsonb(s)->>'duration', '')::numeric,
      NULLIF(to_jsonb(s)->>'duration_minutes', '')::numeric,
      30
    )
  INTO v_service_name, v_service_price, v_service_duration_minutes
  FROM public.services s
  WHERE s.id = p_service_id AND s.tenant_id = p_tenant_id
    AND COALESCE(
      NULLIF(to_jsonb(s)->>'active', '')::boolean,
      NULLIF(to_jsonb(s)->>'is_active', '')::boolean,
      true
    ) = true
  LIMIT 1;

  IF v_service_name IS NULL THEN
    RAISE EXCEPTION 'Servico invalido para este tenant';
  END IF;

  SELECT st.name INTO v_staff_name
  FROM public.staff st
  WHERE st.id = p_staff_id AND st.tenant_id = p_tenant_id
    AND lower(COALESCE(st.status, 'active')) = 'active'
  LIMIT 1;

  IF v_staff_name IS NULL THEN
    RAISE EXCEPTION 'Profissional invalido para este tenant';
  END IF;

  IF p_client_id IS NOT NULL THEN
    SELECT c.name INTO v_client_name
    FROM public.clients c
    WHERE c.id = p_client_id AND c.tenant_id = p_tenant_id
    LIMIT 1;

    IF v_client_name IS NULL THEN
      RAISE EXCEPTION 'Cliente invalido para este tenant';
    END IF;
  END IF;

  v_client_name := NULLIF(BTRIM(COALESCE(p_client_name, v_client_name)), '');
  IF v_client_name IS NULL THEN
    RAISE EXCEPTION 'Nome do cliente e obrigatorio';
  END IF;

  IF p_price IS NOT NULL AND p_price >= 0 THEN
    v_service_price := p_price;
  END IF;

  -- Validacao e calculo do desconto previo (se informado > 0)
  IF COALESCE(p_discount_value, 0) > 0 THEN
    IF NOT public.is_current_user_manager_for_tenant(p_tenant_id) THEN
      RAISE EXCEPTION 'DISCOUNT_FORBIDDEN: Apenas gestores podem aplicar desconto no agendamento' USING ERRCODE = '42501';
    END IF;

    v_discount_reason := NULLIF(BTRIM(COALESCE(p_discount_reason, '')), '');
    IF v_discount_reason IS NULL THEN
      RAISE EXCEPTION 'DISCOUNT_REASON_REQUIRED: Motivo obrigatorio ao aplicar desconto' USING ERRCODE = '22023';
    END IF;

    v_discount_type := CASE WHEN LOWER(COALESCE(p_discount_type, 'fixed')) = 'percent' THEN 'percent' ELSE 'fixed' END;
    v_discount_value := CASE
      WHEN v_discount_type = 'percent' THEN ROUND(LEAST(GREATEST(p_discount_value, 0), 100), 2)
      ELSE ROUND(GREATEST(p_discount_value, 0), 2)
    END;
    v_discount_amount := CASE
      WHEN v_discount_type = 'percent' THEN ROUND(LEAST(v_service_price, v_service_price * v_discount_value / 100.0), 2)
      ELSE ROUND(LEAST(v_service_price, v_discount_value), 2)
    END;

    IF v_discount_amount > 0 THEN
      v_discount_applied_by := auth.uid();
      v_discount_applied_at := now();
      v_comanda_discount_origin := 'appointment';
    ELSE
      v_discount_type := NULL;
      v_discount_value := NULL;
      v_discount_reason := NULL;
    END IF;
  END IF;

  v_net_total := GREATEST(0, ROUND(v_service_price - v_discount_amount, 2));

  v_duration_hours := ROUND((GREATEST(COALESCE(v_service_duration_minutes, 30), 1) / 60.0)::numeric, 2);
  v_end_time := p_start_time + (GREATEST(COALESCE(v_service_duration_minutes, 30), 1) * interval '1 minute');

  IF NOT COALESCE(p_is_overbooked, false) THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant_id::text || ':' || p_staff_id::text, 0));

    IF EXISTS (
      SELECT 1 FROM public.appointments a
      WHERE a.tenant_id = p_tenant_id
        AND a.staff_id = p_staff_id
        AND lower(coalesce(a.status, 'pending')) NOT IN ('cancelled', 'no_show')
        AND a.end_time > a.start_time
        AND tstzrange(a.start_time, a.end_time, '[)') && tstzrange(p_start_time, v_end_time, '[)')
    ) THEN
      RAISE EXCEPTION 'Horário já ocupado para este profissional.' USING ERRCODE = '23P01';
    END IF;
  END IF;

  IF (p_start_time AT TIME ZONE v_timezone)::date > (CURRENT_TIMESTAMP AT TIME ZONE v_timezone)::date THEN
    v_comanda_status := 'blocked';
  END IF;

  IF p_client_id IS NOT NULL AND to_regprocedure('public.preview_plan_credit_for_service(uuid,uuid,uuid,timestamp with time zone)') IS NOT NULL THEN
    SELECT eligible, reason, available_credits, subscription_id
    INTO v_eligible, v_reason, v_avail_credits, v_sub_id
    FROM public.preview_plan_credit_for_service(p_tenant_id, p_client_id, p_service_id, p_start_time)
    LIMIT 1;

    v_plan_preview := jsonb_build_object(
      'service_id', p_service_id,
      'service_name', v_service_name,
      'subscription_id', v_sub_id,
      'eligible', v_eligible,
      'reason', v_reason,
      'available_credits', v_avail_credits,
      'checked_at', now()
    );
  END IF;

  INSERT INTO public.appointments (
    tenant_id,
    client_id,
    service_id,
    staff_id,
    client_name,
    client_phone,
    service_name,
    staff_name,
    start_time,
    end_time,
    duration,
    price,
    notes,
    status,
    idempotency_key,
    is_overbooked,
    subscription_id,
    eligible_for_plan_credit,
    expected_plan_service,
    plan_credit_preview,
    discount_type,
    discount_value,
    discount_amount,
    discount_reason,
    discount_applied_by,
    discount_applied_at
  )
  VALUES (
    p_tenant_id,
    p_client_id,
    p_service_id,
    p_staff_id,
    v_client_name,
    NULLIF(BTRIM(p_client_phone), ''),
    v_service_name,
    v_staff_name,
    p_start_time,
    v_end_time,
    v_duration_hours,
    v_service_price,
    NULLIF(BTRIM(p_notes), ''),
    'confirmed',
    p_idempotency_key,
    COALESCE(p_is_overbooked, false),
    v_sub_id,
    v_eligible,
    CASE WHEN v_eligible THEN v_service_name ELSE NULL END,
    v_plan_preview,
    v_discount_type,
    v_discount_value,
    v_discount_amount,
    v_discount_reason,
    v_discount_applied_by,
    v_discount_applied_at
  )
  RETURNING id INTO v_appointment_id;

  INSERT INTO public.comandas (
    tenant_id,
    appointment_id,
    client_id,
    staff_id,
    status,
    total,
    discount,
    discount_origin,
    discount_reason,
    discount_applied_by,
    discount_applied_at,
    idempotency_key
  )
  VALUES (
    p_tenant_id,
    v_appointment_id,
    p_client_id,
    p_staff_id,
    v_comanda_status,
    v_net_total,
    v_discount_amount,
    v_comanda_discount_origin,
    v_discount_reason,
    v_discount_applied_by,
    v_discount_applied_at,
    p_idempotency_key
  )
  RETURNING id INTO v_comanda_id;

  -- Mantem unit_price no valor cheio de catalogo para nao duplicar desconto em relatorios
  INSERT INTO public.comanda_items (tenant_id, comanda_id, service_id, product_name, quantity, unit_price, staff_id)
  VALUES (p_tenant_id, v_comanda_id, p_service_id, v_service_name, 1, v_service_price, p_staff_id)
  RETURNING id INTO v_comanda_item_id;

  RETURN jsonb_build_object(
    'appointment_id', v_appointment_id,
    'comanda_id', v_comanda_id,
    'comanda_item_id', v_comanda_item_id,
    'service_price', v_service_price,
    'discount_amount', v_discount_amount,
    'total_price', v_net_total,
    'appointment_status', 'confirmed',
    'chef_club_eligible', v_eligible,
    'subscription_id', v_sub_id,
    'plan_credit_preview', v_plan_preview
  );
END;
$func$;

REVOKE ALL ON FUNCTION public.create_appointment_with_comanda(UUID, UUID, TEXT, TEXT, UUID, UUID, TIMESTAMPTZ, NUMERIC, TEXT, TEXT, BOOLEAN, TEXT, NUMERIC, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_appointment_with_comanda(UUID, UUID, TEXT, TEXT, UUID, UUID, TIMESTAMPTZ, NUMERIC, TEXT, TEXT, BOOLEAN, TEXT, NUMERIC, TEXT) TO authenticated;

-- 6. create_appointment_with_services (com desconto previo opcional)
CREATE OR REPLACE FUNCTION public.create_appointment_with_services(
  p_tenant_id UUID,
  p_client_id UUID DEFAULT NULL,
  p_client_name TEXT DEFAULT NULL,
  p_client_phone TEXT DEFAULT NULL,
  p_staff_id UUID DEFAULT NULL,
  p_start_time TIMESTAMPTZ DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL,
  p_services JSONB DEFAULT '[]'::jsonb,
  p_discount_type TEXT DEFAULT NULL,
  p_discount_value NUMERIC DEFAULT NULL,
  p_discount_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $func$
DECLARE
  v_current_tenant_id UUID;
  v_is_super_admin BOOLEAN := false;
  v_timezone TEXT := 'America/Sao_Paulo';
  v_client_name TEXT;
  v_staff_name TEXT;
  v_services JSONB;
  v_services_text TEXT;
  v_service_ids UUID[];
  v_service_row RECORD;
  v_first_service_id UUID;
  v_first_service_name TEXT;
  v_total_price NUMERIC(10, 2) := 0;
  v_total_duration_minutes INTEGER := 0;
  v_duration_hours NUMERIC(4, 2) := 1;
  v_end_time TIMESTAMPTZ;
  v_appointment_id UUID;
  v_comanda_id UUID;
  v_comanda_status TEXT := 'open';
  v_sort_order INTEGER := 0;
  v_existing_result JSONB;
  v_discount_type TEXT := NULL;
  v_discount_value NUMERIC(10, 2) := NULL;
  v_discount_amount NUMERIC(10, 2) := 0;
  v_discount_reason TEXT := NULL;
  v_discount_applied_by UUID := NULL;
  v_discount_applied_at TIMESTAMPTZ := NULL;
  v_comanda_discount_origin TEXT := NULL;
  v_net_total NUMERIC(10, 2) := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Usuario nao autenticado';
  END IF;

  IF p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Tenant invalido';
  END IF;

  SELECT public.current_tenant_id_from_auth_uid(), public.current_is_super_admin_from_auth_uid()
  INTO v_current_tenant_id, v_is_super_admin;

  IF NOT COALESCE(v_is_super_admin, false) AND p_tenant_id <> v_current_tenant_id THEN
    RAISE EXCEPTION 'Tenant invalido';
  END IF;

  SELECT COALESCE(NULLIF(BTRIM(ts.timezone), ''), 'America/Sao_Paulo')
  INTO v_timezone
  FROM public.tenant_settings ts
  WHERE ts.tenant_id = p_tenant_id
  LIMIT 1;
  v_timezone := COALESCE(v_timezone, 'America/Sao_Paulo');

  IF p_services IS NULL THEN
    RAISE EXCEPTION 'Selecione pelo menos um servico';
  END IF;

  IF jsonb_typeof(p_services) = 'array' THEN
    v_services := p_services;
  ELSIF jsonb_typeof(p_services) = 'object' THEN
    v_services := jsonb_build_array(p_services);
  ELSIF jsonb_typeof(p_services) = 'string' THEN
    v_services_text := NULLIF(BTRIM(p_services #>> '{}'), '');

    IF v_services_text IS NULL THEN
      v_services := NULL;
    ELSIF left(v_services_text, 1) IN ('[', '{') THEN
      BEGIN
        v_services := v_services_text::jsonb;
        IF jsonb_typeof(v_services) = 'object' THEN
          v_services := jsonb_build_array(v_services);
        END IF;
      EXCEPTION WHEN others THEN
        v_services := jsonb_build_array(jsonb_build_object('service_name', v_services_text));
      END;
    ELSE
      v_services := jsonb_build_array(jsonb_build_object('service_name', v_services_text));
    END IF;
  ELSE
    v_services := NULL;
  END IF;

  IF v_services IS NULL OR jsonb_array_length(v_services) = 0 THEN
    RAISE EXCEPTION 'Selecione pelo menos um servico';
  END IF;

  IF p_staff_id IS NULL OR p_start_time IS NULL THEN
    RAISE EXCEPTION 'Profissional e horario sao obrigatorios';
  END IF;

  SELECT st.name INTO v_staff_name
  FROM public.staff st
  WHERE st.id = p_staff_id
    AND st.tenant_id = p_tenant_id
    AND lower(COALESCE(st.status, 'active')) = 'active'
  LIMIT 1;

  IF v_staff_name IS NULL THEN
    RAISE EXCEPTION 'Profissional invalido';
  END IF;

  IF p_client_id IS NOT NULL THEN
    SELECT c.name INTO v_client_name
    FROM public.clients c
    WHERE c.id = p_client_id AND c.tenant_id = p_tenant_id
    LIMIT 1;

    IF v_client_name IS NULL THEN
      RAISE EXCEPTION 'Cliente invalido';
    END IF;
  END IF;

  v_client_name := NULLIF(BTRIM(COALESCE(p_client_name, v_client_name)), '');
  IF v_client_name IS NULL THEN
    RAISE EXCEPTION 'Nome do cliente obrigatorio';
  END IF;

  IF p_idempotency_key IS NOT NULL AND p_idempotency_key <> '' THEN
    SELECT jsonb_build_object(
      'appointment_id', a.id,
      'comanda_id', c.id,
      'discount_amount', COALESCE(a.discount_amount, 0),
      'total_price', COALESCE(c.total, COALESCE(a.price, 0)),
      'total_duration_minutes', GREATEST(ROUND(COALESCE(a.duration, 0) * 60)::integer, 0),
      'idempotent', true
    )
    INTO v_existing_result
    FROM public.appointments a
    LEFT JOIN public.comandas c ON c.appointment_id = a.id AND c.tenant_id = a.tenant_id
    WHERE a.tenant_id = p_tenant_id
      AND a.idempotency_key = p_idempotency_key
    LIMIT 1;

    IF v_existing_result IS NOT NULL THEN
      RETURN v_existing_result;
    END IF;
  END IF;

  WITH requested AS (
    SELECT
      ordinality::integer AS sort_order,
      CASE
        WHEN jsonb_typeof(elem) = 'object' THEN NULLIF(elem->>'service_id', '')
        WHEN jsonb_typeof(elem) = 'string' THEN trim(both '"' from elem::text)
        ELSE NULL
      END AS service_key,
      CASE
        WHEN jsonb_typeof(elem) = 'object' THEN NULLIF(BTRIM(COALESCE(elem->>'service_name', elem->>'name')), '')
        WHEN jsonb_typeof(elem) = 'string' THEN trim(both '"' from elem::text)
        ELSE NULL
      END AS service_name
    FROM jsonb_array_elements(v_services) WITH ORDINALITY AS e(elem, ordinality)
  )
  SELECT array_agg(s.id ORDER BY requested.sort_order)
  INTO v_service_ids
  FROM requested
  JOIN public.services s
    ON s.tenant_id = p_tenant_id
   AND (
      (requested.service_key ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' AND s.id = requested.service_key::uuid)
      OR lower(s.name) = lower(COALESCE(requested.service_name, requested.service_key))
    )
   AND COALESCE(
      NULLIF(to_jsonb(s)->>'active', '')::boolean,
      NULLIF(to_jsonb(s)->>'is_active', '')::boolean,
      true
    ) = true;

  IF array_length(v_service_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'Nenhum servico valido encontrado para este tenant';
  END IF;

  v_total_price := 0;
  v_total_duration_minutes := 0;
  v_sort_order := 0;

  FOR v_service_row IN
    SELECT
      s.id,
      s.name,
      COALESCE(NULLIF(to_jsonb(s)->>'price', '')::numeric, 0) AS unit_price,
      COALESCE(
        NULLIF(to_jsonb(s)->>'duration', '')::numeric,
        NULLIF(to_jsonb(s)->>'duration_minutes', '')::numeric,
        30
      )::integer AS duration_minutes,
      COALESCE(NULLIF(to_jsonb(s)->>'buffer', '')::numeric, 0)::integer AS buffer_minutes
    FROM unnest(v_service_ids) WITH ORDINALITY AS ids(service_id, ordinality)
    JOIN public.services s ON s.id = ids.service_id
    WHERE s.tenant_id = p_tenant_id
    ORDER BY ids.ordinality
  LOOP
    IF v_sort_order = 0 THEN
      v_first_service_id := v_service_row.id;
      v_first_service_name := v_service_row.name;
    END IF;

    v_total_price := v_total_price + COALESCE(v_service_row.unit_price, 0);
    v_total_duration_minutes := v_total_duration_minutes
      + COALESCE(v_service_row.duration_minutes, 30)
      + COALESCE(v_service_row.buffer_minutes, 0);
    v_sort_order := v_sort_order + 1;
  END LOOP;

  IF v_first_service_id IS NULL THEN
    RAISE EXCEPTION 'Nenhum servico valido encontrado';
  END IF;

  -- Validacao e calculo do desconto previo (se informado > 0)
  IF COALESCE(p_discount_value, 0) > 0 THEN
    IF NOT public.is_current_user_manager_for_tenant(p_tenant_id) THEN
      RAISE EXCEPTION 'DISCOUNT_FORBIDDEN: Apenas gestores podem aplicar desconto no agendamento' USING ERRCODE = '42501';
    END IF;

    v_discount_reason := NULLIF(BTRIM(COALESCE(p_discount_reason, '')), '');
    IF v_discount_reason IS NULL THEN
      RAISE EXCEPTION 'DISCOUNT_REASON_REQUIRED: Motivo obrigatorio ao aplicar desconto' USING ERRCODE = '22023';
    END IF;

    v_discount_type := CASE WHEN LOWER(COALESCE(p_discount_type, 'fixed')) = 'percent' THEN 'percent' ELSE 'fixed' END;
    v_discount_value := CASE
      WHEN v_discount_type = 'percent' THEN ROUND(LEAST(GREATEST(p_discount_value, 0), 100), 2)
      ELSE ROUND(GREATEST(p_discount_value, 0), 2)
    END;
    v_discount_amount := CASE
      WHEN v_discount_type = 'percent' THEN ROUND(LEAST(v_total_price, v_total_price * v_discount_value / 100.0), 2)
      ELSE ROUND(LEAST(v_total_price, v_discount_value), 2)
    END;

    IF v_discount_amount > 0 THEN
      v_discount_applied_by := auth.uid();
      v_discount_applied_at := now();
      v_comanda_discount_origin := 'appointment';
    ELSE
      v_discount_type := NULL;
      v_discount_value := NULL;
      v_discount_reason := NULL;
    END IF;
  END IF;

  v_net_total := GREATEST(0, ROUND(v_total_price - v_discount_amount, 2));

  v_duration_hours := ROUND((GREATEST(v_total_duration_minutes, 15)::numeric / 60.0), 2);
  v_end_time := p_start_time + (v_total_duration_minutes || ' minutes')::interval;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant_id::text || ':' || p_staff_id::text, 0));

  IF EXISTS (
    SELECT 1 FROM public.appointments a
    WHERE a.tenant_id = p_tenant_id
      AND a.staff_id = p_staff_id
      AND lower(coalesce(a.status, 'pending')) NOT IN ('cancelled', 'no_show')
      AND a.end_time > a.start_time
      AND tstzrange(a.start_time, a.end_time, '[)') && tstzrange(p_start_time, v_end_time, '[)')
  ) THEN
    RAISE EXCEPTION 'Horário já ocupado para este profissional.' USING ERRCODE = '23P01';
  END IF;

  IF (p_start_time AT TIME ZONE v_timezone)::date > (CURRENT_TIMESTAMP AT TIME ZONE v_timezone)::date THEN
    v_comanda_status := 'blocked';
  END IF;

  INSERT INTO public.appointments (
    tenant_id,
    client_id,
    service_id,
    staff_id,
    client_name,
    client_phone,
    service_name,
    staff_name,
    start_time,
    end_time,
    duration,
    price,
    status,
    notes,
    idempotency_key,
    discount_type,
    discount_value,
    discount_amount,
    discount_reason,
    discount_applied_by,
    discount_applied_at
  )
  VALUES (
    p_tenant_id,
    p_client_id,
    v_first_service_id,
    p_staff_id,
    v_client_name,
    NULLIF(BTRIM(p_client_phone), ''),
    v_first_service_name,
    v_staff_name,
    p_start_time,
    v_end_time,
    v_duration_hours,
    v_total_price,
    'confirmed',
    NULLIF(BTRIM(p_notes), ''),
    p_idempotency_key,
    v_discount_type,
    v_discount_value,
    v_discount_amount,
    v_discount_reason,
    v_discount_applied_by,
    v_discount_applied_at
  )
  RETURNING id INTO v_appointment_id;

  INSERT INTO public.comandas (
    tenant_id,
    appointment_id,
    client_id,
    staff_id,
    status,
    total,
    discount,
    discount_origin,
    discount_reason,
    discount_applied_by,
    discount_applied_at,
    idempotency_key
  )
  VALUES (
    p_tenant_id,
    v_appointment_id,
    p_client_id,
    p_staff_id,
    v_comanda_status,
    v_net_total,
    v_discount_amount,
    v_comanda_discount_origin,
    v_discount_reason,
    v_discount_applied_by,
    v_discount_applied_at,
    p_idempotency_key
  )
  RETURNING id INTO v_comanda_id;

  v_sort_order := 0;

  FOR v_service_row IN
    SELECT
      s.id,
      s.name,
      COALESCE(NULLIF(to_jsonb(s)->>'price', '')::numeric, 0) AS unit_price,
      COALESCE(
        NULLIF(to_jsonb(s)->>'duration', '')::numeric,
        NULLIF(to_jsonb(s)->>'duration_minutes', '')::numeric,
        30
      )::integer AS duration_minutes
    FROM unnest(v_service_ids) WITH ORDINALITY AS ids(service_id, ordinality)
    JOIN public.services s ON s.id = ids.service_id
    WHERE s.tenant_id = p_tenant_id
    ORDER BY ids.ordinality
  LOOP
    INSERT INTO public.comanda_items (
      tenant_id,
      comanda_id,
      service_id,
      product_name,
      quantity,
      unit_price,
      staff_id
    )
    VALUES (
      p_tenant_id,
      v_comanda_id,
      v_service_row.id,
      v_service_row.name,
      1,
      v_service_row.unit_price,
      p_staff_id
    );

    IF to_regclass('public.appointment_services') IS NOT NULL THEN
      INSERT INTO public.appointment_services (
        tenant_id,
        appointment_id,
        service_id,
        unit_price,
        duration_minutes,
        quantity,
        sort_order
      )
      VALUES (
        p_tenant_id,
        v_appointment_id,
        v_service_row.id,
        v_service_row.unit_price,
        v_service_row.duration_minutes,
        1,
        v_sort_order
      );
    END IF;

    v_sort_order := v_sort_order + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'appointment_id', v_appointment_id,
    'comanda_id', v_comanda_id,
    'service_price', v_total_price,
    'discount_amount', v_discount_amount,
    'total_price', v_net_total,
    'total_duration_minutes', v_total_duration_minutes,
    'idempotent', false
  );
END;
$func$;

REVOKE ALL ON FUNCTION public.create_appointment_with_services(UUID, UUID, TEXT, TEXT, UUID, TIMESTAMPTZ, TEXT, TEXT, JSONB, TEXT, NUMERIC, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_appointment_with_services(UUID, UUID, TEXT, TEXT, UUID, TIMESTAMPTZ, TEXT, TEXT, JSONB, TEXT, NUMERIC, TEXT) TO authenticated;

-- 7. sync_comanda_from_appointment (com atualizacao/preservacao do desconto previo)
CREATE OR REPLACE FUNCTION public.sync_comanda_from_appointment(
  p_tenant_id UUID,
  p_appointment_id UUID,
  p_new_staff_id UUID,
  p_new_start_time TIMESTAMPTZ,
  p_new_end_time TIMESTAMPTZ,
  p_services JSONB DEFAULT '[]'::jsonb,
  p_notes TEXT DEFAULT NULL,
  p_sync_comanda BOOLEAN DEFAULT TRUE,
  p_discount_type TEXT DEFAULT NULL,
  p_discount_value NUMERIC DEFAULT NULL,
  p_discount_reason TEXT DEFAULT NULL,
  p_update_discount BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $func$
DECLARE
  v_auth_tenant_id UUID;
  v_is_super_admin BOOLEAN;
  v_appointment RECORD;
  v_comanda RECORD;
  v_staff_name TEXT;
  v_service_item JSONB;
  v_first_service_id UUID := NULL;
  v_first_service_name TEXT := '';
  v_services_label TEXT := '';
  v_services_total_price NUMERIC(10, 2) := 0;
  v_duration_hours NUMERIC(5, 2);
  v_duration_minutes INTEGER;
  v_new_subtotal NUMERIC(10, 2) := 0;
  v_preserved_products_count INTEGER := 0;
  v_has_club_credits BOOLEAN := FALSE;
  v_has_payments BOOLEAN := FALSE;
  v_discount_type TEXT := NULL;
  v_discount_value NUMERIC(10, 2) := NULL;
  v_discount_amount NUMERIC(10, 2) := 0;
  v_discount_reason TEXT := NULL;
  v_discount_applied_by UUID := NULL;
  v_discount_applied_at TIMESTAMPTZ := NULL;
  v_effective_discount NUMERIC(10, 2) := 0;
  v_effective_origin TEXT := NULL;
  v_effective_reason TEXT := NULL;
  v_effective_applied_by UUID := NULL;
  v_effective_applied_at TIMESTAMPTZ := NULL;
  v_net_total NUMERIC(10, 2) := 0;
BEGIN
  -- 1. Validar autenticacao e isolamento multi-tenant
  v_auth_tenant_id := public.current_tenant_id_from_auth_uid();
  v_is_super_admin := public.current_is_super_admin_from_auth_uid();

  IF NOT COALESCE(v_is_super_admin, false) AND (p_tenant_id IS NULL OR p_tenant_id <> v_auth_tenant_id) THEN
    RAISE EXCEPTION 'Tenant invalido ou nao autorizado' USING ERRCODE = 'P0001';
  END IF;

  IF p_appointment_id IS NULL OR p_new_staff_id IS NULL OR p_new_start_time IS NULL OR p_new_end_time IS NULL THEN
    RAISE EXCEPTION 'Parametros obrigatorios ausentes' USING ERRCODE = 'P0001';
  END IF;

  -- 2. Lock pessimista no agendamento
  SELECT * INTO v_appointment
  FROM public.appointments
  WHERE id = p_appointment_id AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF v_appointment.id IS NULL THEN
    RAISE EXCEPTION 'APPOINTMENT_NOT_FOUND: Agendamento nao encontrado' USING ERRCODE = 'P0002';
  END IF;

  -- 3. Obter nome do novo profissional
  SELECT name INTO v_staff_name
  FROM public.staff
  WHERE id = p_new_staff_id AND tenant_id = p_tenant_id;

  IF v_staff_name IS NULL THEN
    RAISE EXCEPTION 'Profissional nao encontrado' USING ERRCODE = 'P0001';
  END IF;

  -- 4. Parse e calculo dos servicos e duracao
  v_duration_hours := ROUND(EXTRACT(EPOCH FROM (p_new_end_time - p_new_start_time)) / 3600.0, 2);
  v_duration_minutes := ROUND(EXTRACT(EPOCH FROM (p_new_end_time - p_new_start_time)) / 60.0);

  IF jsonb_typeof(p_services) = 'array' AND jsonb_array_length(p_services) > 0 THEN
    FOR v_service_item IN SELECT * FROM jsonb_array_elements(p_services)
    LOOP
      IF v_first_service_id IS NULL THEN
        v_first_service_id := (v_service_item->>'service_id')::uuid;
        v_first_service_name := COALESCE(v_service_item->>'name', '');
      END IF;

      IF v_services_label = '' THEN
        v_services_label := COALESCE(v_service_item->>'name', 'Servico');
      ELSE
        v_services_label := v_services_label || ' + ' || COALESCE(v_service_item->>'name', 'Servico');
      END IF;

      v_services_total_price := v_services_total_price + COALESCE(
        (v_service_item->>'price')::numeric,
        (v_service_item->>'unit_price')::numeric,
        0
      );
    END LOOP;
  ELSE
    v_first_service_id := v_appointment.service_id;
    v_first_service_name := v_appointment.service_name;
    v_services_label := COALESCE(v_appointment.service_name, 'Servico');
    v_services_total_price := COALESCE(v_appointment.price, 0);
  END IF;

  -- 5. Resolver desconto do agendamento (atualizacao explicita ou preservacao)
  IF COALESCE(p_update_discount, FALSE) THEN
    IF NOT public.is_current_user_manager_for_tenant(p_tenant_id) THEN
      RAISE EXCEPTION 'DISCOUNT_FORBIDDEN: Apenas gestores podem aplicar ou alterar desconto no agendamento' USING ERRCODE = '42501';
    END IF;

    IF COALESCE(p_discount_value, 0) > 0 THEN
      v_discount_reason := NULLIF(BTRIM(COALESCE(p_discount_reason, '')), '');
      IF v_discount_reason IS NULL THEN
        RAISE EXCEPTION 'DISCOUNT_REASON_REQUIRED: Motivo obrigatorio ao aplicar desconto' USING ERRCODE = '22023';
      END IF;

      v_discount_type := CASE WHEN LOWER(COALESCE(p_discount_type, 'fixed')) = 'percent' THEN 'percent' ELSE 'fixed' END;
      v_discount_value := CASE
        WHEN v_discount_type = 'percent' THEN ROUND(LEAST(GREATEST(p_discount_value, 0), 100), 2)
        ELSE ROUND(GREATEST(p_discount_value, 0), 2)
      END;
      v_discount_amount := CASE
        WHEN v_discount_type = 'percent' THEN ROUND(LEAST(v_services_total_price, v_services_total_price * v_discount_value / 100.0), 2)
        ELSE ROUND(LEAST(v_services_total_price, v_discount_value), 2)
      END;
      v_discount_applied_by := auth.uid();
      v_discount_applied_at := now();
    ELSE
      -- Remocao do desconto previo
      v_discount_type := NULL;
      v_discount_value := NULL;
      v_discount_amount := 0;
      v_discount_reason := NULLIF(BTRIM(COALESCE(p_discount_reason, '')), '');
      v_discount_applied_by := auth.uid();
      v_discount_applied_at := now();
    END IF;
  ELSE
    -- Preserva desconto previo existente, recalculando % sobre novo total bruto
    v_discount_type := v_appointment.discount_type;
    v_discount_value := v_appointment.discount_value;
    v_discount_reason := v_appointment.discount_reason;
    v_discount_applied_by := v_appointment.discount_applied_by;
    v_discount_applied_at := v_appointment.discount_applied_at;

    IF v_discount_type = 'percent' AND COALESCE(v_discount_value, 0) > 0 THEN
      v_discount_amount := ROUND(LEAST(v_services_total_price, v_services_total_price * LEAST(GREATEST(v_discount_value, 0), 100) / 100.0), 2);
    ELSIF COALESCE(v_appointment.discount_amount, 0) > 0 THEN
      v_discount_amount := ROUND(LEAST(v_services_total_price, GREATEST(v_appointment.discount_amount, 0)), 2);
    ELSE
      v_discount_amount := 0;
    END IF;
  END IF;

  -- 6. Atualizar agendamento atomicamente
  UPDATE public.appointments
  SET
    staff_id = p_new_staff_id,
    staff_name = v_staff_name,
    start_time = p_new_start_time,
    end_time = p_new_end_time,
    duration = v_duration_hours,
    service_id = v_first_service_id,
    service_name = v_services_label,
    price = v_services_total_price,
    notes = COALESCE(p_notes, notes),
    discount_type = v_discount_type,
    discount_value = v_discount_value,
    discount_amount = v_discount_amount,
    discount_reason = v_discount_reason,
    discount_applied_by = v_discount_applied_by,
    discount_applied_at = v_discount_applied_at
  WHERE id = p_appointment_id AND tenant_id = p_tenant_id;

  -- 7. Atualizar appointment_services se a tabela existir
  IF to_regclass('public.appointment_services') IS NOT NULL AND jsonb_typeof(p_services) = 'array' AND jsonb_array_length(p_services) > 0 THEN
    DELETE FROM public.appointment_services
    WHERE appointment_id = p_appointment_id AND tenant_id = p_tenant_id;

    INSERT INTO public.appointment_services (
      tenant_id,
      appointment_id,
      service_id,
      unit_price,
      duration_minutes,
      quantity,
      sort_order
    )
    SELECT
      p_tenant_id,
      p_appointment_id,
      (item->>'service_id')::uuid,
      COALESCE((item->>'unit_price')::numeric, (item->>'price')::numeric, 0),
      COALESCE((item->>'duration_minutes')::integer, (item->>'duration')::integer, 30),
      COALESCE((item->>'quantity')::integer, 1),
      (ord.ordinality - 1)::integer
    FROM jsonb_array_elements(p_services) WITH ORDINALITY AS ord(item, ordinality);
  END IF;

  -- 8. Sincronizar comanda vinculada se solicitado
  IF COALESCE(p_sync_comanda, true) THEN
    SELECT * INTO v_comanda
    FROM public.comandas
    WHERE appointment_id = p_appointment_id
      AND tenant_id = p_tenant_id
      AND status <> 'cancelled'
    ORDER BY created_at DESC
    LIMIT 1
    FOR UPDATE;

    IF v_comanda.id IS NOT NULL THEN
      -- Hard Gate P0003: Comanda ja finalizada, fechada ou liquidada
      IF LOWER(COALESCE(v_comanda.status, '')) IN ('paid', 'closed', 'billed') THEN
        RAISE EXCEPTION 'COMANDA_ALREADY_SETTLED: Comanda ja liquidada ou fechada' USING ERRCODE = 'P0003';
      END IF;

      -- Hard Gate P0003: Comanda com pagamentos parciais registrados
      IF to_regclass('public.comanda_payments') IS NOT NULL THEN
        SELECT EXISTS (
          SELECT 1 FROM public.comanda_payments
          WHERE comanda_id = v_comanda.id AND tenant_id = p_tenant_id AND reversed_at IS NULL
        ) INTO v_has_payments;

        IF v_has_payments THEN
          RAISE EXCEPTION 'COMANDA_ALREADY_SETTLED: Comanda possui pagamentos registrados' USING ERRCODE = 'P0003';
        END IF;
      END IF;

      -- Hard Gate P0004: Comanda com creditos de clube / assinatura aplicados
      IF to_regclass('public.customer_plan_credit_usages') IS NOT NULL THEN
        EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.customer_plan_credit_usages WHERE comanda_id = $1 AND tenant_id = $2)'
        INTO v_has_club_credits
        USING v_comanda.id, p_tenant_id;

        IF v_has_club_credits THEN
          RAISE EXCEPTION 'COMANDA_HAS_CLUB_CREDITS: Comanda possui creditos de assinatura/clube aplicados' USING ERRCODE = 'P0004';
        END IF;
      END IF;

      -- Contar produtos avulsos de consumo preservados (onde service_id IS NULL)
      SELECT COUNT(*) INTO v_preserved_products_count
      FROM public.comanda_items
      WHERE comanda_id = v_comanda.id AND tenant_id = p_tenant_id AND service_id IS NULL;

      -- Remover estritamente servicos da comanda (preserva produtos de balcao)
      DELETE FROM public.comanda_items
      WHERE comanda_id = v_comanda.id AND tenant_id = p_tenant_id AND service_id IS NOT NULL;

      -- Inserir os novos servicos na comanda com o novo profissional (unit_price bruto)
      IF jsonb_typeof(p_services) = 'array' AND jsonb_array_length(p_services) > 0 THEN
        FOR v_service_item IN SELECT * FROM jsonb_array_elements(p_services)
        LOOP
          INSERT INTO public.comanda_items (
            tenant_id,
            comanda_id,
            service_id,
            product_name,
            quantity,
            unit_price,
            staff_id
          )
          VALUES (
            p_tenant_id,
            v_comanda.id,
            (v_service_item->>'service_id')::uuid,
            COALESCE(v_service_item->>'name', 'Servico'),
            COALESCE((v_service_item->>'quantity')::integer, 1),
            COALESCE((v_service_item->>'unit_price')::numeric, (v_service_item->>'price')::numeric, 0),
            p_new_staff_id
          );
        END LOOP;
      ELSE
        INSERT INTO public.comanda_items (
          tenant_id,
          comanda_id,
          service_id,
          product_name,
          quantity,
          unit_price,
          staff_id
        )
        VALUES (
          p_tenant_id,
          v_comanda.id,
          v_first_service_id,
          v_first_service_name,
          1,
          v_services_total_price,
          p_new_staff_id
        );
      END IF;

      -- Recalcular subtotal bruto e aplicar desconto efetivo
      SELECT COALESCE(SUM(quantity * unit_price), 0) INTO v_new_subtotal
      FROM public.comanda_items
      WHERE comanda_id = v_comanda.id AND tenant_id = p_tenant_id;

      IF NOT COALESCE(p_update_discount, FALSE)
        AND v_discount_amount = 0
        AND v_comanda.discount_origin = 'checkout'
        AND COALESCE(v_comanda.discount, 0) > 0
      THEN
        v_effective_discount := ROUND(LEAST(v_new_subtotal, GREATEST(v_comanda.discount, 0)), 2);
        v_effective_origin := 'checkout';
        v_effective_reason := v_comanda.discount_reason;
        v_effective_applied_by := v_comanda.discount_applied_by;
        v_effective_applied_at := v_comanda.discount_applied_at;
      ELSE
        v_effective_discount := ROUND(LEAST(v_new_subtotal, GREATEST(v_discount_amount, 0)), 2);
        IF v_effective_discount > 0 THEN
          v_effective_origin := 'appointment';
          v_effective_reason := v_discount_reason;
          v_effective_applied_by := v_discount_applied_by;
          v_effective_applied_at := v_discount_applied_at;
        ELSE
          v_effective_origin := NULL;
          v_effective_reason := CASE WHEN COALESCE(p_update_discount, FALSE) THEN v_discount_reason ELSE NULL END;
          v_effective_applied_by := CASE WHEN COALESCE(p_update_discount, FALSE) THEN v_discount_applied_by ELSE NULL END;
          v_effective_applied_at := CASE WHEN COALESCE(p_update_discount, FALSE) THEN v_discount_applied_at ELSE NULL END;
        END IF;
      END IF;

      v_net_total := GREATEST(0, ROUND(v_new_subtotal - v_effective_discount, 2));

      UPDATE public.comandas
      SET
        staff_id = p_new_staff_id,
        discount = v_effective_discount,
        total = v_net_total,
        discount_origin = v_effective_origin,
        discount_reason = v_effective_reason,
        discount_applied_by = v_effective_applied_by,
        discount_applied_at = v_effective_applied_at
      WHERE id = v_comanda.id AND tenant_id = p_tenant_id;

      RETURN jsonb_build_object(
        'success', true,
        'appointment_id', p_appointment_id,
        'comanda_id', v_comanda.id,
        'comanda_updated', true,
        'preserved_products_count', v_preserved_products_count,
        'discount_amount', v_effective_discount,
        'new_total', v_net_total,
        'appointment_status', v_appointment.status
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'appointment_id', p_appointment_id,
    'comanda_id', null,
    'comanda_updated', false,
    'preserved_products_count', 0,
    'discount_amount', v_discount_amount,
    'new_total', null,
    'appointment_status', v_appointment.status
  );
END;
$func$;

REVOKE ALL ON FUNCTION public.sync_comanda_from_appointment(UUID, UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ, JSONB, TEXT, BOOLEAN, TEXT, NUMERIC, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_comanda_from_appointment(UUID, UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ, JSONB, TEXT, BOOLEAN, TEXT, NUMERIC, TEXT, BOOLEAN) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
