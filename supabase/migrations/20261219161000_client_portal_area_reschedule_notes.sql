-- ============================================================================
-- Migration: 20261219161000_client_portal_area_reschedule_notes.sql
-- Purpose:
--   1. Adiciona clients.booking_preferences e tenant_settings.public_reschedule_window_minutes.
--   2. Endurece RLS de public.portal_sessions (revoga políticas públicas abertas).
--   3. Cria RPCs de Área do Cliente restritas estritamente a `service_role`
--      (invocadas exclusivamente pelas Edge Functions autenticadas `portal-auth`
--      e `client-portal-api` após validação de JWT/portal_sessions):
--      - public.portal_lookup_client_for_auth
--      - public.portal_get_client_overview
--      - public.portal_update_client_preferences
--      - public.portal_cancel_booking
--      - public.portal_reschedule_booking
--      - public.portal_submit_appointment_review
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. Evoluções incrementais de schema
-- ============================================================================

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS booking_preferences TEXT NULL;

ALTER TABLE public.tenant_settings
  ADD COLUMN IF NOT EXISTS public_reschedule_window_minutes INTEGER NOT NULL DEFAULT 120;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'tenant_settings_public_reschedule_window_check'
  ) THEN
    ALTER TABLE public.tenant_settings
      ADD CONSTRAINT tenant_settings_public_reschedule_window_check
      CHECK (public_reschedule_window_minutes >= 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_tenant_reviews_tenant_appointment
  ON public.tenant_reviews(tenant_id, appointment_id)
  WHERE appointment_id IS NOT NULL;

-- ============================================================================
-- 2. Hardening RLS de public.portal_sessions (fecha leitura/escrita anônima)
-- ============================================================================

ALTER TABLE public.portal_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can insert portal sessions upon auth" ON public.portal_sessions;
DROP POLICY IF EXISTS "Public can select portal sessions for validation" ON public.portal_sessions;
DROP POLICY IF EXISTS "Public can update active portal sessions" ON public.portal_sessions;
DROP POLICY IF EXISTS "Tenants can view and manage portal sessions" ON public.portal_sessions;

CREATE POLICY "portal_sessions_tenant_isolation"
  ON public.portal_sessions
  FOR ALL
  TO authenticated
  USING (
    public.current_is_super_admin_from_auth_uid()
    OR tenant_id = public.current_tenant_id_from_auth_uid()
  )
  WITH CHECK (
    public.current_is_super_admin_from_auth_uid()
    OR tenant_id = public.current_tenant_id_from_auth_uid()
  );

REVOKE ALL ON TABLE public.portal_sessions FROM PUBLIC, anon;
GRANT SELECT, DELETE ON TABLE public.portal_sessions TO authenticated;

-- ============================================================================
-- 3. RPC Auxiliar: Lookup normalizado de cliente para portal-auth
-- ============================================================================

CREATE OR REPLACE FUNCTION public.portal_lookup_client_for_auth(
  p_tenant_id UUID,
  p_phone TEXT
)
RETURNS TABLE (
  id UUID,
  name TEXT,
  phone TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public', 'extensions'
AS $$
DECLARE
  v_canon_phone TEXT;
BEGIN
  IF p_tenant_id IS NULL OR NULLIF(btrim(COALESCE(p_phone, '')), '') IS NULL THEN
    RETURN;
  END IF;

  v_canon_phone := public.normalize_br_phone(p_phone);
  IF v_canon_phone IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT c.id, c.name, c.phone
    FROM public.clients c
   WHERE c.tenant_id = p_tenant_id
     AND public.normalize_br_phone(c.phone) = v_canon_phone
   ORDER BY COALESCE(c.is_shared_phone, false) ASC, c.created_at ASC
   LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.portal_lookup_client_for_auth(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_lookup_client_for_auth(UUID, TEXT) TO service_role;

-- ============================================================================
-- 4. RPC: Overview completo da Área do Cliente (Atendimentos, Gastos, Compras)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.portal_get_client_overview(
  p_tenant_id UUID,
  p_client_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public', 'extensions'
AS $$
DECLARE
  v_client RECORD;
  v_settings RECORD;
  v_addon_limits JSONB := '{}'::jsonb;
  v_timezone TEXT;
  v_cancel_window INTEGER;
  v_reschedule_window INTEGER;
  v_upcoming JSONB := '[]'::jsonb;
  v_past JSONB := '[]'::jsonb;
  v_purchases JSONB := '[]'::jsonb;
  v_total_spent NUMERIC(12, 2) := 0;
  v_services_spent NUMERIC(12, 2) := 0;
  v_products_spent NUMERIC(12, 2) := 0;
  v_paid_orders_count INTEGER := 0;
  v_wallet JSONB;
  v_chef_club JSONB := NULL;
BEGIN
  IF p_tenant_id IS NULL OR p_client_id IS NULL THEN
    RAISE EXCEPTION 'invalid_client_context' USING ERRCODE = 'P0001';
  END IF;

  SELECT c.id, c.name, c.phone, c.email, c.booking_preferences
    INTO v_client
    FROM public.clients c
   WHERE c.id = p_client_id
     AND c.tenant_id = p_tenant_id;

  IF v_client.id IS NULL THEN
    RAISE EXCEPTION 'client_not_found' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_settings
    FROM public.tenant_settings ts
   WHERE ts.tenant_id = p_tenant_id;

  SELECT ta.limits INTO v_addon_limits
    FROM public.tenant_addons ta
   WHERE ta.tenant_id = p_tenant_id
     AND ta.addon_key = 'CLIENT_PORTAL'
   LIMIT 1;

  v_timezone := COALESCE(NULLIF(btrim(COALESCE(v_settings.timezone, '')), ''), 'America/Sao_Paulo');
  v_cancel_window := COALESCE(
    v_settings.public_cancel_window_minutes,
    NULLIF((v_addon_limits ->> 'cancellation_window_hours')::integer, 0) * 60,
    120
  );
  v_reschedule_window := COALESCE(
    v_settings.public_reschedule_window_minutes,
    NULLIF((v_addon_limits ->> 'reschedule_window_hours')::integer, 0) * 60,
    v_cancel_window,
    120
  );

  -- Próximos agendamentos
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', a.id,
      'start_time', a.start_time,
      'end_time', COALESCE(a.end_time, a.start_time + (GREATEST(COALESCE(a.duration, 1), 0.5) * interval '60 minutes')),
      'status', a.status,
      'staff_id', a.staff_id,
      'staff_name', COALESCE(st.name, a.staff_name, 'Profissional'),
      'service_name', COALESCE(
        (SELECT string_agg(s.name, ', ' ORDER BY aps.sort_order)
           FROM public.appointment_services aps
           JOIN public.services s ON s.id = aps.service_id
          WHERE aps.appointment_id = a.id),
        NULLIF(btrim(COALESCE(a.service_name, '')), ''),
        'Atendimento'
      ),
      'service_ids', COALESCE(
        (SELECT jsonb_agg(aps.service_id ORDER BY aps.sort_order)
           FROM public.appointment_services aps
          WHERE aps.appointment_id = a.id),
        CASE WHEN a.service_id IS NOT NULL THEN jsonb_build_array(a.service_id) ELSE '[]'::jsonb END
      ),
      'price', COALESCE(a.price, 0),
      'notes', a.notes,
      'can_cancel', (now() <= a.start_time - (v_cancel_window || ' minutes')::interval),
      'can_reschedule', (now() <= a.start_time - (v_reschedule_window || ' minutes')::interval)
    ) ORDER BY a.start_time ASC
  ), '[]'::jsonb) INTO v_upcoming
    FROM public.appointments a
    LEFT JOIN public.staff st ON st.id = a.staff_id AND st.tenant_id = p_tenant_id
   WHERE a.tenant_id = p_tenant_id
     AND a.client_id = p_client_id
     AND lower(COALESCE(a.status, 'pending')) NOT IN ('cancelled', 'no_show', 'completed')
     AND a.start_time >= now() - interval '2 hours';

  -- Histórico de atendimentos (últimos 30)
  SELECT COALESCE(jsonb_agg(sub.row_json), '[]'::jsonb) INTO v_past
  FROM (
    SELECT jsonb_build_object(
      'id', a.id,
      'start_time', a.start_time,
      'end_time', COALESCE(a.end_time, a.start_time),
      'status', a.status,
      'staff_id', a.staff_id,
      'staff_name', COALESCE(st.name, a.staff_name, 'Profissional'),
      'service_name', COALESCE(
        (SELECT string_agg(s.name, ', ' ORDER BY aps.sort_order)
           FROM public.appointment_services aps
           JOIN public.services s ON s.id = aps.service_id
          WHERE aps.appointment_id = a.id),
        NULLIF(btrim(COALESCE(a.service_name, '')), ''),
        'Atendimento'
      ),
      'price', COALESCE(a.price, 0),
      'notes', a.notes,
      'has_review', (tr.id IS NOT NULL),
      'review_rating', tr.rating,
      'review_comment', tr.comment,
      'can_review', (
        tr.id IS NULL
        AND (lower(COALESCE(a.status, '')) = 'completed' OR a.start_time <= now())
        AND lower(COALESCE(a.status, '')) NOT IN ('cancelled', 'no_show')
      )
    ) AS row_json
    FROM public.appointments a
    LEFT JOIN public.staff st ON st.id = a.staff_id AND st.tenant_id = p_tenant_id
    LEFT JOIN LATERAL (
      SELECT r.id, r.rating, r.comment
        FROM public.tenant_reviews r
       WHERE r.tenant_id = p_tenant_id
         AND r.appointment_id = a.id
       ORDER BY r.created_at DESC
       LIMIT 1
    ) tr ON true
    WHERE a.tenant_id = p_tenant_id
      AND a.client_id = p_client_id
      AND (
        lower(COALESCE(a.status, '')) IN ('completed', 'cancelled', 'no_show')
        OR a.start_time < now() - interval '2 hours'
      )
    ORDER BY a.start_time DESC
    LIMIT 30
  ) sub;

  -- Resumo financeiro (comandas pagas)
  SELECT
    COALESCE(SUM(c.total), 0),
    COUNT(*)
  INTO v_total_spent, v_paid_orders_count
  FROM public.comandas c
  WHERE c.tenant_id = p_tenant_id
    AND c.client_id = p_client_id
    AND lower(COALESCE(c.status, '')) = 'paid';

  SELECT
    COALESCE(SUM(CASE WHEN ci.product_id IS NULL THEN COALESCE(ci.quantity, 1) * COALESCE(ci.unit_price, 0) ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN ci.product_id IS NOT NULL THEN COALESCE(ci.quantity, 1) * COALESCE(ci.unit_price, 0) ELSE 0 END), 0)
  INTO v_services_spent, v_products_spent
  FROM public.comandas c
  JOIN public.comanda_items ci ON ci.comanda_id = c.id
  WHERE c.tenant_id = p_tenant_id
    AND c.client_id = p_client_id
    AND lower(COALESCE(c.status, '')) = 'paid';

  -- Extrato de compras / comandas pagas (últimas 30)
  SELECT COALESCE(jsonb_agg(cmd.row_json), '[]'::jsonb) INTO v_purchases
  FROM (
    SELECT jsonb_build_object(
      'comanda_id', c.id,
      'created_at', c.created_at,
      'total', COALESCE(c.total, 0),
      'staff_name', COALESCE(st.name, 'Equipe'),
      'items', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', ci.id,
            'name', COALESCE(NULLIF(btrim(COALESCE(ci.product_name, '')), ''), s.name, p.name, 'Item'),
            'kind', CASE WHEN ci.product_id IS NOT NULL THEN 'product' ELSE 'service' END,
            'quantity', COALESCE(ci.quantity, 1),
            'unit_price', COALESCE(ci.unit_price, 0),
            'subtotal', COALESCE(ci.quantity, 1) * COALESCE(ci.unit_price, 0)
          ) ORDER BY ci.created_at ASC
        )
        FROM public.comanda_items ci
        LEFT JOIN public.services s ON s.id = ci.service_id AND s.tenant_id = p_tenant_id
        LEFT JOIN public.products p ON p.id = ci.product_id AND p.tenant_id = p_tenant_id
        WHERE ci.comanda_id = c.id
      ), '[]'::jsonb)
    ) AS row_json
    FROM public.comandas c
    LEFT JOIN public.staff st ON st.id = c.staff_id AND st.tenant_id = p_tenant_id
    WHERE c.tenant_id = p_tenant_id
      AND c.client_id = p_client_id
      AND lower(COALESCE(c.status, '')) = 'paid'
    ORDER BY c.created_at DESC
    LIMIT 30
  ) cmd;

  -- Carteira / Créditos / Fiado
  SELECT jsonb_build_object(
    'balance', COALESCE(cw.balance, 0),
    'credit_limit', COALESCE(cw.credit_limit, 0),
    'last_movement_at', cw.last_movement_at
  ) INTO v_wallet
  FROM public.client_wallets cw
  WHERE cw.tenant_id = p_tenant_id
    AND cw.client_id = p_client_id
  LIMIT 1;

  IF v_wallet IS NULL THEN
    v_wallet := jsonb_build_object('balance', 0, 'credit_limit', 0, 'last_movement_at', NULL);
  END IF;

  -- Clube dos Chefes (assinatura ativa ou recente)
  SELECT jsonb_build_object(
    'subscription_id', cs.id,
    'plan_name', cp.name,
    'monthly_price', cp.monthly_price,
    'status', cs.status,
    'cycle_end', cs.cycle_end,
    'next_billing_date', cs.next_billing_date,
    'available_credits', COALESCE(cc.available_credits, 0),
    'used_credits', COALESCE(cc.used_credits, 0)
  ) INTO v_chef_club
  FROM public.customer_subscriptions cs
  JOIN public.customer_plans cp ON cp.id = cs.plan_id
  LEFT JOIN public.customer_credits cc ON cc.subscription_id = cs.id
  WHERE cs.tenant_id = p_tenant_id
    AND cs.client_id = p_client_id
    AND cs.status IN ('active', 'past_due', 'paused')
  ORDER BY cs.created_at DESC
  LIMIT 1;

  RETURN jsonb_build_object(
    'client', jsonb_build_object(
      'id', v_client.id,
      'name', v_client.name,
      'phone', v_client.phone,
      'email', v_client.email,
      'booking_preferences', v_client.booking_preferences
    ),
    'rules', jsonb_build_object(
      'timezone', v_timezone,
      'public_cancel_window_minutes', v_cancel_window,
      'public_reschedule_window_minutes', v_reschedule_window
    ),
    'upcoming_appointments', v_upcoming,
    'past_appointments', v_past,
    'spending_summary', jsonb_build_object(
      'total_spent', v_total_spent,
      'services_spent', v_services_spent,
      'products_spent', v_products_spent,
      'paid_orders_count', v_paid_orders_count,
      'average_ticket', CASE WHEN v_paid_orders_count > 0 THEN ROUND(v_total_spent / v_paid_orders_count, 2) ELSE 0 END,
      'wallet', v_wallet,
      'chef_club', v_chef_club
    ),
    'purchases', v_purchases
  );
END;
$$;

REVOKE ALL ON FUNCTION public.portal_get_client_overview(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_get_client_overview(UUID, UUID) TO service_role;

-- ============================================================================
-- 5. RPC: Atualizar preferências do cliente
-- ============================================================================

CREATE OR REPLACE FUNCTION public.portal_update_client_preferences(
  p_tenant_id UUID,
  p_client_id UUID,
  p_booking_preferences TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'extensions'
AS $$
DECLARE
  v_clean TEXT := NULLIF(left(btrim(COALESCE(p_booking_preferences, '')), 500), '');
BEGIN
  UPDATE public.clients
     SET booking_preferences = v_clean
   WHERE id = p_client_id
     AND tenant_id = p_tenant_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'client_not_found' USING ERRCODE = 'P0001';
  END IF;

  RETURN jsonb_build_object(
    'client_id', p_client_id,
    'booking_preferences', v_clean
  );
END;
$$;

REVOKE ALL ON FUNCTION public.portal_update_client_preferences(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_update_client_preferences(UUID, UUID, TEXT) TO service_role;

-- ============================================================================
-- 6. RPC: Cancelar agendamento diretamente pela Área do Cliente
-- ============================================================================

CREATE OR REPLACE FUNCTION public.portal_cancel_booking(
  p_tenant_id UUID,
  p_client_id UUID,
  p_appointment_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'extensions'
AS $$
DECLARE
  v_apt RECORD;
  v_settings RECORD;
  v_addon_limits JSONB := '{}'::jsonb;
  v_cancel_window INTEGER;
BEGIN
  SELECT a.*
    INTO v_apt
    FROM public.appointments a
   WHERE a.id = p_appointment_id
     AND a.tenant_id = p_tenant_id
     AND a.client_id = p_client_id;

  IF v_apt.id IS NULL THEN
    RAISE EXCEPTION 'appointment_not_found' USING ERRCODE = 'P0001';
  END IF;

  IF lower(COALESCE(v_apt.status, '')) = 'cancelled' THEN
    RETURN jsonb_build_object(
      'appointment_id', v_apt.id,
      'status', 'cancelled',
      'cancelled_at', v_apt.cancelled_at,
      'idempotent', true
    );
  END IF;

  IF lower(COALESCE(v_apt.status, '')) IN ('completed', 'no_show') THEN
    RAISE EXCEPTION 'appointment_already_finalized' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_settings FROM public.tenant_settings WHERE tenant_id = p_tenant_id;
  SELECT ta.limits INTO v_addon_limits
    FROM public.tenant_addons ta
   WHERE ta.tenant_id = p_tenant_id AND ta.addon_key = 'CLIENT_PORTAL' LIMIT 1;

  v_cancel_window := COALESCE(
    v_settings.public_cancel_window_minutes,
    NULLIF((v_addon_limits ->> 'cancellation_window_hours')::integer, 0) * 60,
    120
  );

  IF now() > v_apt.start_time - (v_cancel_window || ' minutes')::interval THEN
    RAISE EXCEPTION 'cancellation_window_closed' USING ERRCODE = 'P0001';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant_id::text || ':' || COALESCE(v_apt.staff_id::text, ''), 0));

  UPDATE public.appointments
     SET status = 'cancelled',
         cancelled_at = now(),
         cancellation_reason = 'Cancelado pelo cliente no Portal'
   WHERE id = v_apt.id
     AND tenant_id = p_tenant_id
     AND client_id = p_client_id
     AND lower(COALESCE(status, 'pending')) NOT IN ('cancelled', 'no_show', 'completed');

  UPDATE public.comandas
     SET status = 'cancelled'
   WHERE appointment_id = v_apt.id
     AND tenant_id = p_tenant_id
     AND status IN ('open', 'blocked');

  UPDATE public.public_booking_tokens
     SET revoked_at = now()
   WHERE appointment_id = v_apt.id
     AND tenant_id = p_tenant_id
     AND revoked_at IS NULL;

  RETURN jsonb_build_object(
    'appointment_id', v_apt.id,
    'status', 'cancelled',
    'cancelled_at', now(),
    'idempotent', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.portal_cancel_booking(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_cancel_booking(UUID, UUID, UUID) TO service_role;

-- ============================================================================
-- 7. RPC: Reagendar agendamento atomicamente pela Área do Cliente
-- ============================================================================

CREATE OR REPLACE FUNCTION public.portal_reschedule_booking(
  p_tenant_id UUID,
  p_client_id UUID,
  p_appointment_id UUID,
  p_new_start_time TIMESTAMPTZ,
  p_new_staff_id UUID DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'extensions'
AS $$
DECLARE
  v_apt RECORD;
  v_settings RECORD;
  v_obs RECORD;
  v_addon_limits JSONB := '{}'::jsonb;
  v_timezone TEXT;
  v_min_notice INTEGER;
  v_reschedule_window INTEGER;
  v_tenant_buffer INTEGER;
  v_target_staff_id UUID;
  v_staff_record RECORD;
  v_total_duration INTEGER := 0;
  v_service_max_buffer INTEGER := 0;
  v_buffer_minutes INTEGER := 0;
  v_blocked_duration INTEGER := 0;
  v_new_end_time TIMESTAMPTZ;
  v_target_day DATE;
  v_day_key TEXT;
  v_day_short_key TEXT;
  v_day_schedule JSONB := NULL;
  v_has_schedule_entry BOOLEAN := false;
  v_shop_closed_today BOOLEAN := false;
  v_shop_open TIME;
  v_shop_close TIME;
  v_barber_day JSONB := NULL;
  v_has_barber_day BOOLEAN := false;
  v_staff_open TIME;
  v_staff_close TIME;
  v_break_start TIME;
  v_break_end TIME;
  v_staff_open_tz TIMESTAMPTZ;
  v_staff_close_tz TIMESTAMPTZ;
  v_break_start_tz TIMESTAMPTZ;
  v_break_end_tz TIMESTAMPTZ;
  v_new_status TEXT;
  v_new_comanda_status TEXT;
  v_effective_notes TEXT;
BEGIN
  IF p_tenant_id IS NULL OR p_client_id IS NULL OR p_appointment_id IS NULL OR p_new_start_time IS NULL THEN
    RAISE EXCEPTION 'invalid_reschedule_payload' USING ERRCODE = 'P0001';
  END IF;

  SELECT a.*
    INTO v_apt
    FROM public.appointments a
   WHERE a.id = p_appointment_id
     AND a.tenant_id = p_tenant_id
     AND a.client_id = p_client_id;

  IF v_apt.id IS NULL THEN
    RAISE EXCEPTION 'appointment_not_found' USING ERRCODE = 'P0001';
  END IF;

  IF lower(COALESCE(v_apt.status, '')) IN ('cancelled', 'no_show', 'completed') THEN
    RAISE EXCEPTION 'appointment_already_finalized' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_settings FROM public.tenant_settings WHERE tenant_id = p_tenant_id;
  SELECT * INTO v_obs FROM public.online_booking_settings WHERE tenant_id = p_tenant_id;
  SELECT ta.limits INTO v_addon_limits
    FROM public.tenant_addons ta
   WHERE ta.tenant_id = p_tenant_id AND ta.addon_key = 'CLIENT_PORTAL' LIMIT 1;

  v_timezone := COALESCE(NULLIF(btrim(COALESCE(v_settings.timezone, '')), ''), 'America/Sao_Paulo');
  v_min_notice := GREATEST(COALESCE(v_settings.min_booking_notice_minutes, 30), 0);
  v_tenant_buffer := GREATEST(COALESCE(v_settings.booking_buffer_minutes, 0), 0);
  v_reschedule_window := COALESCE(
    v_settings.public_reschedule_window_minutes,
    NULLIF((v_addon_limits ->> 'reschedule_window_hours')::integer, 0) * 60,
    v_settings.public_cancel_window_minutes,
    120
  );

  IF now() > v_apt.start_time - (v_reschedule_window || ' minutes')::interval THEN
    RAISE EXCEPTION 'reschedule_window_closed' USING ERRCODE = 'P0001';
  END IF;

  IF p_new_start_time < (now() + (v_min_notice || ' minutes')::interval - interval '5 minutes') THEN
    RAISE EXCEPTION 'booking_too_soon' USING ERRCODE = 'P0001';
  END IF;

  v_target_day := (p_new_start_time AT TIME ZONE v_timezone)::date;
  IF v_target_day > (CURRENT_TIMESTAMP AT TIME ZONE v_timezone)::date + COALESCE(v_settings.booking_horizon_days, 30) THEN
    RAISE EXCEPTION 'booking_too_far' USING ERRCODE = 'P0001';
  END IF;

  v_target_staff_id := COALESCE(p_new_staff_id, v_apt.staff_id);
  IF v_target_staff_id IS NULL THEN
    RAISE EXCEPTION 'slot_occupied' USING ERRCODE = '23P01';
  END IF;

  SELECT * INTO v_staff_record
    FROM public.staff st
   WHERE st.id = v_target_staff_id
     AND st.tenant_id = p_tenant_id
     AND st.status = 'active'
     AND lower(st.role) IN ('barber', 'manager');

  IF v_staff_record.id IS NULL THEN
    RAISE EXCEPTION 'slot_occupied' USING ERRCODE = '23P01';
  END IF;

  SELECT
    COALESCE(SUM(COALESCE(aps.duration_minutes, s.duration)), 0),
    COALESCE(MAX(GREATEST(COALESCE(s.buffer, 0), 0)), 0)
  INTO v_total_duration, v_service_max_buffer
  FROM public.appointment_services aps
  JOIN public.services s ON s.id = aps.service_id AND s.tenant_id = p_tenant_id
  WHERE aps.appointment_id = v_apt.id;

  IF v_total_duration <= 0 THEN
    v_total_duration := GREATEST(ROUND(COALESCE(v_apt.duration, 0.5) * 60)::integer, 30);
  END IF;

  v_buffer_minutes := COALESCE(NULLIF(v_service_max_buffer, 0), v_tenant_buffer, 0);
  v_blocked_duration := v_total_duration + v_buffer_minutes;
  v_new_end_time := p_new_start_time + (v_blocked_duration || ' minutes')::interval;

  SELECT d.full_key, d.short_key
    INTO v_day_key, v_day_short_key
    FROM (
      VALUES
        (0, 'sunday', 'sun'),
        (1, 'monday', 'mon'),
        (2, 'tuesday', 'tue'),
        (3, 'wednesday', 'wed'),
        (4, 'thursday', 'thu'),
        (5, 'friday', 'fri'),
        (6, 'saturday', 'sat')
    ) AS d(dow, full_key, short_key)
   WHERE d.dow = EXTRACT(DOW FROM v_target_day)::integer;

  IF v_obs.id IS NOT NULL AND v_obs.weekly_schedule IS NOT NULL THEN
    IF v_obs.weekly_schedule ? v_day_key THEN
      v_has_schedule_entry := true;
      v_day_schedule := v_obs.weekly_schedule -> v_day_key;
    ELSIF v_obs.weekly_schedule ? v_day_short_key THEN
      v_has_schedule_entry := true;
      v_day_schedule := v_obs.weekly_schedule -> v_day_short_key;
    END IF;
  END IF;

  IF NOT v_has_schedule_entry AND v_settings.business_hours IS NOT NULL THEN
    IF v_settings.business_hours ? v_day_key THEN
      v_has_schedule_entry := true;
      v_day_schedule := v_settings.business_hours -> v_day_key;
    ELSIF v_settings.business_hours ? v_day_short_key THEN
      v_has_schedule_entry := true;
      v_day_schedule := v_settings.business_hours -> v_day_short_key;
    END IF;
  END IF;

  IF v_has_schedule_entry AND (v_day_schedule IS NULL OR jsonb_typeof(v_day_schedule) = 'null') THEN
    v_shop_closed_today := true;
  END IF;

  v_shop_open := CASE
    WHEN v_day_schedule IS NOT NULL AND jsonb_typeof(v_day_schedule) = 'object'
    THEN NULLIF(v_day_schedule ->> 'open', '')::time
    ELSE NULL
  END;
  v_shop_close := CASE
    WHEN v_day_schedule IS NOT NULL AND jsonb_typeof(v_day_schedule) = 'object'
    THEN NULLIF(v_day_schedule ->> 'close', '')::time
    ELSE NULL
  END;

  v_shop_open := COALESCE(v_shop_open, v_settings.work_start_time, '08:00:00'::time);
  v_shop_close := COALESCE(v_shop_close, v_settings.work_end_time, '20:00:00'::time);

  IF v_staff_record.working_hours IS NOT NULL THEN
    IF v_staff_record.working_hours ? v_day_key THEN
      v_has_barber_day := true;
      v_barber_day := v_staff_record.working_hours -> v_day_key;
    ELSIF v_staff_record.working_hours ? v_day_short_key THEN
      v_has_barber_day := true;
      v_barber_day := v_staff_record.working_hours -> v_day_short_key;
    END IF;
  END IF;

  IF v_has_barber_day THEN
    IF v_barber_day IS NULL OR jsonb_typeof(v_barber_day) = 'null' THEN
      RAISE EXCEPTION 'slot_occupied' USING ERRCODE = '23P01';
    END IF;
    v_staff_open := COALESCE(NULLIF(v_barber_day ->> 'open', '')::time, v_shop_open);
    v_staff_close := COALESCE(NULLIF(v_barber_day ->> 'close', '')::time, v_shop_close);
    v_break_start := NULLIF(v_barber_day ->> 'break_start', '')::time;
    v_break_end := NULLIF(v_barber_day ->> 'break_end', '')::time;
  ELSE
    IF v_shop_closed_today THEN
      RAISE EXCEPTION 'slot_occupied' USING ERRCODE = '23P01';
    END IF;
    v_staff_open := v_shop_open;
    v_staff_close := v_shop_close;
    v_break_start := NULL;
    v_break_end := NULL;
  END IF;

  IF v_staff_close <= v_staff_open THEN
    RAISE EXCEPTION 'slot_occupied' USING ERRCODE = '23P01';
  END IF;

  v_staff_open_tz := (v_target_day + v_staff_open) AT TIME ZONE v_timezone;
  v_staff_close_tz := (v_target_day + v_staff_close) AT TIME ZONE v_timezone;

  IF p_new_start_time < v_staff_open_tz OR v_new_end_time > v_staff_close_tz THEN
    RAISE EXCEPTION 'slot_occupied' USING ERRCODE = '23P01';
  END IF;

  IF v_break_start IS NOT NULL AND v_break_end IS NOT NULL AND v_break_end > v_break_start THEN
    v_break_start_tz := (v_target_day + v_break_start) AT TIME ZONE v_timezone;
    v_break_end_tz := (v_target_day + v_break_end) AT TIME ZONE v_timezone;
    IF p_new_start_time < v_break_end_tz AND v_new_end_time > v_break_start_tz THEN
      RAISE EXCEPTION 'slot_occupied' USING ERRCODE = '23P01';
    END IF;
  END IF;

  -- Lock determinístico (ordem crescente por UUID caso mude de profissional)
  IF v_apt.staff_id IS NOT NULL AND v_apt.staff_id <> v_target_staff_id THEN
    IF v_apt.staff_id::text < v_target_staff_id::text THEN
      PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant_id::text || ':' || v_apt.staff_id::text, 0));
      PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant_id::text || ':' || v_target_staff_id::text, 0));
    ELSE
      PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant_id::text || ':' || v_target_staff_id::text, 0));
      PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant_id::text || ':' || v_apt.staff_id::text, 0));
    END IF;
  ELSE
    PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant_id::text || ':' || v_target_staff_id::text, 0));
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.appointments a
     WHERE a.tenant_id = p_tenant_id
       AND a.id <> p_appointment_id
       AND a.staff_id = v_target_staff_id
       AND lower(COALESCE(a.status, 'pending')) NOT IN ('cancelled', 'no_show')
       AND a.end_time > a.start_time
       AND tstzrange(a.start_time, a.end_time, '[)') && tstzrange(p_new_start_time, v_new_end_time, '[)')
  ) THEN
    RAISE EXCEPTION 'slot_occupied' USING ERRCODE = '23P01';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.schedule_blocks sb
     WHERE sb.tenant_id = p_tenant_id
       AND (sb.professional_id IS NULL OR sb.professional_id = v_target_staff_id)
       AND public.schedule_block_applies_to_date(sb, v_target_day)
       AND (
         sb.block_type = 'full_day'
         OR (
           sb.start_time IS NOT NULL AND sb.end_time IS NOT NULL
           AND sb.end_time > sb.start_time
           AND ((v_target_day + sb.start_time) AT TIME ZONE v_timezone) < v_new_end_time
           AND ((v_target_day + sb.end_time) AT TIME ZONE v_timezone) > p_new_start_time
         )
       )
  ) THEN
    RAISE EXCEPTION 'slot_occupied' USING ERRCODE = '23P01';
  END IF;

  v_new_status := CASE WHEN COALESCE(v_settings.auto_confirm_online_bookings, true) THEN 'confirmed' ELSE 'pending' END;
  v_new_comanda_status := CASE
    WHEN v_target_day > (CURRENT_TIMESTAMP AT TIME ZONE v_timezone)::date THEN 'blocked'
    ELSE 'open'
  END;
  v_effective_notes := CASE
    WHEN p_notes IS NOT NULL THEN NULLIF(left(btrim(p_notes), 500), '')
    ELSE v_apt.notes
  END;

  UPDATE public.appointments
     SET staff_id = v_target_staff_id,
         staff_name = v_staff_record.name,
         start_time = p_new_start_time,
         end_time = v_new_end_time,
         status = v_new_status,
         notes = v_effective_notes
   WHERE id = v_apt.id
     AND tenant_id = p_tenant_id
     AND client_id = p_client_id;

  UPDATE public.comandas
     SET staff_id = v_target_staff_id,
         status = v_new_comanda_status
   WHERE appointment_id = v_apt.id
     AND tenant_id = p_tenant_id
     AND status IN ('open', 'blocked');

  RETURN jsonb_build_object(
    'appointment_id', v_apt.id,
    'staff_id', v_target_staff_id,
    'staff_name', v_staff_record.name,
    'start_time', p_new_start_time,
    'end_time', v_new_end_time,
    'status', v_new_status,
    'notes', v_effective_notes
  );
END;
$$;

REVOKE ALL ON FUNCTION public.portal_reschedule_booking(UUID, UUID, UUID, TIMESTAMPTZ, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_reschedule_booking(UUID, UUID, UUID, TIMESTAMPTZ, UUID, TEXT) TO service_role;

-- ============================================================================
-- 8. RPC: Avaliação pós-atendimento direto pela Área do Cliente
-- ============================================================================

CREATE OR REPLACE FUNCTION public.portal_submit_appointment_review(
  p_tenant_id UUID,
  p_client_id UUID,
  p_appointment_id UUID,
  p_rating INTEGER,
  p_comment TEXT DEFAULT NULL,
  p_redirected_to_google BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'extensions'
AS $$
DECLARE
  v_apt RECORD;
  v_staff_role TEXT := NULL;
  v_review_scope TEXT := 'establishment';
  v_existing_id UUID := NULL;
  v_review_id UUID;
  v_clean_comment TEXT := NULLIF(left(btrim(COALESCE(p_comment, '')), 1000), '');
  v_google_place_id TEXT;
  v_google_url TEXT := NULL;
BEGIN
  IF p_rating IS NULL OR p_rating < 1 OR p_rating > 5 THEN
    RAISE EXCEPTION 'invalid_rating' USING ERRCODE = 'P0001';
  END IF;

  SELECT a.id, a.staff_id, a.status, a.start_time
    INTO v_apt
    FROM public.appointments a
   WHERE a.id = p_appointment_id
     AND a.tenant_id = p_tenant_id
     AND a.client_id = p_client_id;

  IF v_apt.id IS NULL THEN
    RAISE EXCEPTION 'appointment_not_found' USING ERRCODE = 'P0001';
  END IF;

  IF lower(COALESCE(v_apt.status, '')) IN ('cancelled', 'no_show') THEN
    RAISE EXCEPTION 'appointment_not_reviewable' USING ERRCODE = 'P0001';
  END IF;

  IF lower(COALESCE(v_apt.status, '')) <> 'completed' AND v_apt.start_time > now() THEN
    RAISE EXCEPTION 'appointment_not_completed' USING ERRCODE = 'P0001';
  END IF;

  IF v_apt.staff_id IS NOT NULL THEN
    SELECT s.role INTO v_staff_role
      FROM public.staff s
     WHERE s.id = v_apt.staff_id
       AND s.tenant_id = p_tenant_id;
    IF v_staff_role IS NOT NULL THEN
      v_review_scope := 'staff';
    END IF;
  END IF;

  SELECT r.id INTO v_existing_id
    FROM public.tenant_reviews r
   WHERE r.tenant_id = p_tenant_id
     AND r.appointment_id = p_appointment_id
   ORDER BY r.created_at DESC
   LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.tenant_reviews
       SET rating = p_rating,
           comment = COALESCE(v_clean_comment, comment),
           redirected_to_google = (redirected_to_google OR COALESCE(p_redirected_to_google, false)),
           updated_at = now()
     WHERE id = v_existing_id
     RETURNING id INTO v_review_id;
  ELSE
    INSERT INTO public.tenant_reviews (
      tenant_id,
      appointment_id,
      client_id,
      review_scope,
      staff_id,
      staff_role_snapshot,
      rating,
      comment,
      status,
      source_channel,
      redirected_to_google
    ) VALUES (
      p_tenant_id,
      p_appointment_id,
      p_client_id,
      v_review_scope,
      v_apt.staff_id,
      v_staff_role,
      p_rating,
      v_clean_comment,
      'pending',
      'app',
      COALESCE(p_redirected_to_google, false)
    )
    RETURNING id INTO v_review_id;
  END IF;

  SELECT obs.google_place_id INTO v_google_place_id
    FROM public.online_booking_settings obs
   WHERE obs.tenant_id = p_tenant_id;

  IF p_rating >= 4 AND v_google_place_id IS NOT NULL AND btrim(v_google_place_id) <> '' THEN
    v_google_url := 'https://search.google.com/local/writereview?placeid=' || btrim(v_google_place_id);
  END IF;

  RETURN jsonb_build_object(
    'review_id', v_review_id,
    'appointment_id', p_appointment_id,
    'rating', p_rating,
    'google_review_url', v_google_url
  );
END;
$$;

REVOKE ALL ON FUNCTION public.portal_submit_appointment_review(UUID, UUID, UUID, INTEGER, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_submit_appointment_review(UUID, UUID, UUID, INTEGER, TEXT, BOOLEAN) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
