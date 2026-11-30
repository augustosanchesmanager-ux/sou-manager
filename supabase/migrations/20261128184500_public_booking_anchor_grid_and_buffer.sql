-- ============================================================================
-- Migration: 20261128184500_public_booking_anchor_grid_and_buffer.sql
-- Description:
--   1. Adiciona coluna idempotente `booking_buffer_minutes` em `public.tenant_settings`
--      para Buffer Automático Invisível (Padding Time) no agendamento online público.
--   2. Atualiza `public.get_public_available_slots`:
--      - Grade âncora fixa baseada em `tenant_settings.appointment_interval_minutes`
--        (remove injeção de `a.end_time`, slot imediato de 5 min e tolerância de 5 min).
--      - Calcula buffer híbrido 1x ao final do bloco total:
--          v_buffer := COALESCE(NULLIF(MAX(s.buffer), 0), tenant_settings.booking_buffer_minutes, 0)
--          v_blocked_duration := SUM(s.duration) + v_buffer
--      - Validação estrita de bloco contínuo [slot_start, slot_start + v_blocked_duration)
--        contra agendamentos ativos, bloqueios parciais e intervalo de almoço.
--   3. Atualiza `public.create_public_booking` (assinatura canônica de 12 parâmetros):
--      - Aplica o mesmo buffer híbrido 1x ao final no cálculo de `end_time` e `duration`,
--        mantendo `appointment_services.duration_minutes` com a duração real de execução.
--      - Hardening defensivo sob `pg_advisory_xact_lock` contra conflitos de
--        agendamentos ativos, `schedule_blocks` (dia inteiro e parcial), jornada
--        do profissional e pausa de almoço (`break_start`/`break_end`).
--   4. Preserva isolamento multi-tenant, RLS e grants ADR-012.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. Coluna `booking_buffer_minutes` em `public.tenant_settings` (idempotente)
-- ============================================================================
ALTER TABLE public.tenant_settings
  ADD COLUMN IF NOT EXISTS booking_buffer_minutes INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'tenant_settings_booking_buffer_minutes_check'
       AND conrelid = 'public.tenant_settings'::regclass
  ) THEN
    ALTER TABLE public.tenant_settings
      ADD CONSTRAINT tenant_settings_booking_buffer_minutes_check
      CHECK (booking_buffer_minutes >= 0 AND booking_buffer_minutes <= 120);
  END IF;
END $$;

-- ============================================================================
-- 2. RPC `public.get_public_available_slots` (Grade Âncora + Buffer 1x)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_public_available_slots(
  p_tenant_identifier TEXT,
  p_staff_id UUID DEFAULT NULL,
  p_service_ids UUID[] DEFAULT NULL,
  p_date DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public', 'extensions'
AS $$
DECLARE
  v_tenant_id UUID;
  v_settings RECORD;
  v_obs RECORD;
  v_is_active BOOLEAN;
  v_date DATE := COALESCE(p_date, (now() AT TIME ZONE 'America/Sao_Paulo')::date);
  v_timezone TEXT := 'America/Sao_Paulo';
  v_horizon_days INTEGER;
  v_min_notice INTEGER;
  v_interval INTEGER;
  v_tenant_buffer INTEGER := 0;
  v_service_max_buffer INTEGER := 0;
  v_buffer_minutes INTEGER := 0;
  v_day_key TEXT;
  v_day_short_key TEXT;
  v_day_schedule JSONB;
  v_has_schedule_entry BOOLEAN := false;
  v_shop_closed_today BOOLEAN := false;
  v_shop_open TIME;
  v_shop_close TIME;
  v_staff_open TIME;
  v_staff_close TIME;
  v_break_start TIME;
  v_break_end TIME;
  v_staff_open_tz TIMESTAMPTZ;
  v_staff_close_tz TIMESTAMPTZ;
  v_break_start_tz TIMESTAMPTZ;
  v_break_end_tz TIMESTAMPTZ;
  v_staff_list UUID[];
  v_staff_id UUID;
  v_staff_record RECORD;
  v_barber_day JSONB;
  v_has_barber_day BOOLEAN := false;
  v_cand_record RECORD;
  v_slot_start TIMESTAMPTZ;
  v_slot_end TIMESTAMPTZ;
  v_total_duration INTEGER := 0;
  v_blocked_duration INTEGER := 0;
  v_now TIMESTAMPTZ := now();
  v_notice_target TIMESTAMPTZ;
  v_result JSONB := '[]'::jsonb;
  v_seen_slots JSONB := '{}'::jsonb;
BEGIN
  -- 1. Resolver Tenant via resolve_public_booking_tenant_id (obs.slug, tenants.slug ou UUID)
  v_tenant_id := public.resolve_public_booking_tenant_id(p_tenant_identifier);

  IF v_tenant_id IS NULL THEN
    RETURN jsonb_build_object('date', v_date, 'timezone', v_timezone, 'interval_minutes', 30, 'slots', '[]'::jsonb);
  END IF;

  -- 2. Carregar configurações da Barbearia
  SELECT * INTO v_settings FROM public.tenant_settings WHERE tenant_id = v_tenant_id;
  SELECT * INTO v_obs FROM public.online_booking_settings WHERE tenant_id = v_tenant_id;

  v_is_active := COALESCE(v_obs.is_active, v_settings.booking_enabled, false);
  v_timezone := COALESCE(NULLIF(btrim(COALESCE(v_settings.timezone, '')), ''), 'America/Sao_Paulo');
  v_horizon_days := COALESCE(v_settings.booking_horizon_days, 30);
  v_min_notice := GREATEST(COALESCE(v_settings.min_booking_notice_minutes, 30), 0);
  v_interval := COALESCE(v_settings.appointment_interval_minutes, 30);
  IF v_interval <= 0 THEN v_interval := 30; END IF;
  v_tenant_buffer := GREATEST(COALESCE(v_settings.booking_buffer_minutes, 0), 0);

  IF NOT v_is_active THEN
    RETURN jsonb_build_object('date', v_date, 'timezone', v_timezone, 'interval_minutes', v_interval, 'slots', '[]'::jsonb);
  END IF;

  -- Se a data solicitada estiver fora do horizonte permitido no fuso da barbearia
  IF v_date < (v_now AT TIME ZONE v_timezone)::date OR v_date > ((v_now AT TIME ZONE v_timezone)::date + v_horizon_days) THEN
    RETURN jsonb_build_object('date', v_date, 'timezone', v_timezone, 'interval_minutes', v_interval, 'slots', '[]'::jsonb);
  END IF;

  v_notice_target := v_now + (v_min_notice || ' minutes')::interval;

  -- Identificar dia da semana (completo e abreviado para compatibilidade com onboarding)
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
   WHERE d.dow = EXTRACT(DOW FROM v_date)::integer;

  -- Resolver grade da loja priorizando weekly_schedule e fallback para business_hours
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

  IF v_shop_open IS NULL THEN
    v_shop_open := COALESCE(v_settings.work_start_time, '08:00:00'::time);
  END IF;
  IF v_shop_close IS NULL THEN
    v_shop_close := COALESCE(v_settings.work_end_time, '20:00:00'::time);
  END IF;

  -- Duração total dos serviços selecionados + Buffer híbrido aplicado 1x ao final (isolado por tenant_id)
  IF p_service_ids IS NOT NULL AND array_length(p_service_ids, 1) > 0 THEN
    SELECT
      COALESCE(SUM(s.duration), 0),
      COALESCE(MAX(GREATEST(COALESCE(s.buffer, 0), 0)), 0)
      INTO v_total_duration, v_service_max_buffer
      FROM public.services s
      JOIN unnest(p_service_ids) AS ord(val) ON s.id = ord.val
     WHERE s.tenant_id = v_tenant_id
       AND s.active = true;
  END IF;

  IF v_total_duration = 0 THEN
    SELECT
      COALESCE(s.duration, 60),
      GREATEST(COALESCE(s.buffer, 0), 0)
      INTO v_total_duration, v_service_max_buffer
      FROM public.services s
     WHERE s.tenant_id = v_tenant_id AND s.active = true
     ORDER BY s.name LIMIT 1;
    v_total_duration := COALESCE(v_total_duration, 60);
    v_service_max_buffer := COALESCE(v_service_max_buffer, 0);
  END IF;

  v_buffer_minutes := COALESCE(NULLIF(v_service_max_buffer, 0), v_tenant_buffer, 0);
  v_blocked_duration := v_total_duration + v_buffer_minutes;

  -- Resolver lista de profissionais elegíveis
  IF p_staff_id IS NOT NULL THEN
    SELECT st.id INTO v_staff_id
      FROM public.staff st
     WHERE st.id = p_staff_id
       AND st.tenant_id = v_tenant_id
       AND st.status = 'active'
       AND lower(st.role) IN ('barber', 'manager');

    IF v_staff_id IS NOT NULL THEN
      v_staff_list := ARRAY[v_staff_id];
    ELSE
      v_staff_list := ARRAY[]::uuid[];
    END IF;
  ELSE
    SELECT ARRAY_AGG(st.id) INTO v_staff_list
      FROM public.staff st
     WHERE st.tenant_id = v_tenant_id
       AND st.status = 'active'
       AND lower(st.role) IN ('barber', 'manager');
  END IF;

  IF v_staff_list IS NULL OR array_length(v_staff_list, 1) IS NULL THEN
    RETURN jsonb_build_object('date', v_date, 'timezone', v_timezone, 'interval_minutes', v_interval, 'slots', '[]'::jsonb);
  END IF;

  -- Processar cada profissional
  FOREACH v_staff_id IN ARRAY v_staff_list LOOP
    -- Ignorar profissional se houver bloqueio de dia inteiro na data
    IF EXISTS (
      SELECT 1 FROM public.schedule_blocks sb
       WHERE sb.tenant_id = v_tenant_id
         AND sb.status = 'active'
         AND sb.start_date <= v_date AND sb.end_date >= v_date
         AND (sb.professional_id IS NULL OR sb.professional_id = v_staff_id)
         AND sb.block_type = 'full_day'
    ) THEN
      CONTINUE;
    END IF;

    SELECT * INTO v_staff_record FROM public.staff WHERE id = v_staff_id AND tenant_id = v_tenant_id;

    -- Verificar jornada própria do profissional (full key ou short key)
    v_has_barber_day := false;
    v_barber_day := NULL;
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
      -- Se configurado como folga (null) para o barbeiro, pula este profissional
      IF v_barber_day IS NULL OR jsonb_typeof(v_barber_day) = 'null' THEN
        CONTINUE;
      END IF;

      v_staff_open := COALESCE(NULLIF(v_barber_day ->> 'open', '')::time, v_shop_open);
      v_staff_close := COALESCE(NULLIF(v_barber_day ->> 'close', '')::time, v_shop_close);
      v_break_start := NULLIF(v_barber_day ->> 'break_start', '')::time;
      v_break_end := NULLIF(v_barber_day ->> 'break_end', '')::time;
    ELSE
      -- Se a barbearia está explicitamente fechada neste dia e o barbeiro não tem jornada própria, pula
      IF v_shop_closed_today THEN
        CONTINUE;
      END IF;

      v_staff_open := v_shop_open;
      v_staff_close := v_shop_close;
      v_break_start := NULL;
      v_break_end := NULL;
    END IF;

    IF v_staff_close <= v_staff_open THEN
      CONTINUE;
    END IF;

    v_staff_open_tz := (v_date + v_staff_open) AT TIME ZONE v_timezone;
    v_staff_close_tz := (v_date + v_staff_close) AT TIME ZONE v_timezone;

    IF v_break_start IS NOT NULL AND v_break_end IS NOT NULL AND v_break_end > v_break_start THEN
      v_break_start_tz := (v_date + v_break_start) AT TIME ZONE v_timezone;
      v_break_end_tz := (v_date + v_break_end) AT TIME ZONE v_timezone;
    ELSE
      v_break_start_tz := NULL;
      v_break_end_tz := NULL;
    END IF;

    -- Grade âncora fixa baseada exclusivamente em v_staff_open + n * v_interval
    FOR v_cand_record IN
      SELECT ((v_date + (v_staff_open + (n || ' minutes')::interval)) AT TIME ZONE v_timezone) AS start_at
        FROM generate_series(0, 24 * 60, v_interval) n
       WHERE (v_staff_open + (n || ' minutes')::interval) < v_staff_close
       ORDER BY start_at ASC
    LOOP
      v_slot_start := v_cand_record.start_at;

      -- Respeitar expediente e antecedência mínima no fuso local
      IF v_slot_start < v_staff_open_tz OR v_slot_start >= v_staff_close_tz OR v_slot_start < v_notice_target THEN
        CONTINUE;
      END IF;

      -- Bloco contínuo total incluindo buffer 1x ao final
      v_slot_end := v_slot_start + (v_blocked_duration || ' minutes')::interval;

      -- Não pode ultrapassar o encerramento da jornada
      IF v_slot_end > v_staff_close_tz THEN
        CONTINUE;
      END IF;

      -- Não pode colidir com o intervalo de almoço do profissional
      IF v_break_start_tz IS NOT NULL AND v_slot_start < v_break_end_tz AND v_slot_end > v_break_start_tz THEN
        CONTINUE;
      END IF;

      -- Detecção estrita de colisão: !(slot_start < existing_end && slot_end > existing_start)
      IF EXISTS (
        SELECT 1 FROM public.appointments a
         WHERE a.tenant_id = v_tenant_id
           AND a.staff_id = v_staff_id
           AND lower(coalesce(a.status, 'pending')) NOT IN ('cancelled', 'no_show')
           AND a.end_time > a.start_time
           AND a.start_time < v_slot_end
           AND a.end_time > v_slot_start
      ) THEN
        CONTINUE;
      END IF;

      -- Detecção estrita de colisão com bloqueios parciais ativos
      IF EXISTS (
        SELECT 1 FROM public.schedule_blocks sb
         WHERE sb.tenant_id = v_tenant_id
           AND sb.status = 'active'
           AND sb.start_date <= v_date AND sb.end_date >= v_date
           AND (sb.professional_id IS NULL OR sb.professional_id = v_staff_id)
           AND sb.block_type <> 'full_day'
           AND sb.start_time IS NOT NULL AND sb.end_time IS NOT NULL
           AND sb.end_time > sb.start_time
           AND ((v_date + sb.start_time) AT TIME ZONE v_timezone) < v_slot_end
           AND ((v_date + sb.end_time) AT TIME ZONE v_timezone) > v_slot_start
      ) THEN
        CONTINUE;
      END IF;

      IF NOT v_seen_slots ? (v_staff_id::text || ':' || v_slot_start::text) THEN
        v_result := v_result || jsonb_build_object(
          'staff_id', v_staff_id,
          'start_time', v_slot_start,
          'end_time', v_slot_end,
          'start_time_display', to_char(v_slot_start AT TIME ZONE v_timezone, 'HH24:MI'),
          'end_time_display', to_char(v_slot_end AT TIME ZONE v_timezone, 'HH24:MI'),
          'available', true
        );
        v_seen_slots := jsonb_set(v_seen_slots, ARRAY[v_staff_id::text || ':' || v_slot_start::text], 'true'::jsonb);
      END IF;
    END LOOP;
  END LOOP;

  -- Ordenar o resultado final cronologicamente
  IF jsonb_array_length(v_result) > 1 THEN
    SELECT COALESCE(
      jsonb_agg(elem ORDER BY (elem->>'start_time') ASC, (elem->>'staff_id') ASC),
      '[]'::jsonb
    )
      INTO v_result
      FROM jsonb_array_elements(v_result) elem;
  END IF;

  RETURN jsonb_build_object(
    'date', v_date,
    'timezone', v_timezone,
    'interval_minutes', v_interval,
    'slots', v_result
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_public_available_slots(TEXT, UUID, UUID[], DATE) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_public_available_slots(TEXT, UUID, UUID[], DATE) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_public_available_slots(TEXT, UUID, UUID[], DATE) TO anon, authenticated;

-- ============================================================================
-- 3. RPC `public.create_public_booking` (Buffer 1x + Hardening de Colisão)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.create_public_booking(
  p_tenant_identifier TEXT,
  p_staff_id UUID,
  p_service_ids UUID[],
  p_start_time TIMESTAMPTZ,
  p_client_name TEXT,
  p_client_phone TEXT,
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL,
  p_is_for_other BOOLEAN DEFAULT FALSE,
  p_beneficiary_name TEXT DEFAULT NULL,
  p_dependent_client_id UUID DEFAULT NULL,
  p_link_as_dependent BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'extensions'
AS $$
DECLARE
  v_tenant_id UUID;
  v_settings RECORD;
  v_obs RECORD;
  v_timezone TEXT := 'America/Sao_Paulo';
  v_appointment_id UUID;
  v_holder_client_id UUID;
  v_client_id UUID;
  v_existing_client_name TEXT;
  v_resolved_client_name TEXT;
  v_dependent_record RECORD;
  v_is_unlinked_guest BOOLEAN := FALSE;
  v_clean_phone TEXT := regexp_replace(coalesce(p_client_phone, ''), '\D', '', 'g');
  v_canon_phone TEXT := public.normalize_br_phone(p_client_phone);
  v_target_day DATE;
  v_day_key TEXT;
  v_day_short_key TEXT;
  v_day_schedule JSONB;
  v_has_schedule_entry BOOLEAN := false;
  v_shop_closed_today BOOLEAN := false;
  v_shop_open TIME;
  v_shop_close TIME;
  v_staff_record RECORD;
  v_barber_day JSONB;
  v_has_barber_day BOOLEAN := false;
  v_staff_open TIME;
  v_staff_close TIME;
  v_break_start TIME;
  v_break_end TIME;
  v_staff_open_tz TIMESTAMPTZ;
  v_staff_close_tz TIMESTAMPTZ;
  v_break_start_tz TIMESTAMPTZ;
  v_break_end_tz TIMESTAMPTZ;
  v_same_day_apt_id UUID;
  v_same_day_time TEXT;
  v_same_day_staff TEXT;
  v_end_time TIMESTAMPTZ;
  v_total_duration INTEGER := 0;
  v_service_max_buffer INTEGER := 0;
  v_tenant_buffer INTEGER := 0;
  v_buffer_minutes INTEGER := 0;
  v_blocked_duration INTEGER := 0;
  v_duration_hours NUMERIC(4, 2) := 1;
  v_total_price NUMERIC(10, 2) := 0;
  v_service_names TEXT;
  v_first_service_id UUID;
  v_staff_name TEXT;
  v_comanda_id UUID;
  v_comanda_status TEXT := 'open';
  v_existing_idempotent RECORD;
  v_public_token TEXT;
  v_token_hash VARCHAR(255);
  v_token_id UUID;
  v_token_expires_at TIMESTAMPTZ;
  v_min_notice INTEGER;
  v_effective_notes TEXT := p_notes;
BEGIN
  IF p_tenant_identifier IS NULL OR btrim(p_tenant_identifier) = '' THEN
    RAISE EXCEPTION 'tenant_required' USING ERRCODE = 'P0001';
  END IF;

  v_tenant_id := public.resolve_public_booking_tenant_id(p_tenant_identifier);

  IF v_tenant_id IS NULL THEN
    RAISE EXCEPTION 'invalid_token' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_settings FROM public.tenant_settings WHERE tenant_id = v_tenant_id;
  SELECT * INTO v_obs FROM public.online_booking_settings WHERE tenant_id = v_tenant_id;
  v_timezone := COALESCE(NULLIF(btrim(COALESCE(v_settings.timezone, '')), ''), 'America/Sao_Paulo');
  v_min_notice := GREATEST(COALESCE(v_settings.min_booking_notice_minutes, 30), 0);
  v_tenant_buffer := GREATEST(COALESCE(v_settings.booking_buffer_minutes, 0), 0);

  IF NOT COALESCE(v_obs.is_active, v_settings.booking_enabled, true) THEN
    RAISE EXCEPTION 'booking_disabled' USING ERRCODE = 'P0001';
  END IF;

  -- Checagem de idempotência
  IF p_idempotency_key IS NOT NULL THEN
    SELECT a.id, a.client_id, a.staff_id, a.start_time, a.end_time, a.status, a.notes
      INTO v_existing_idempotent
      FROM public.appointments a
     WHERE a.tenant_id = v_tenant_id
       AND a.idempotency_key = p_idempotency_key
     LIMIT 1;

    IF v_existing_idempotent.id IS NOT NULL THEN
      SELECT t.id, t.expires_at INTO v_token_id, v_token_expires_at
        FROM public.public_booking_tokens t
       WHERE t.appointment_id = v_existing_idempotent.id
       ORDER BY t.created_at DESC LIMIT 1;

      RETURN jsonb_build_object(
        'appointment_id', v_existing_idempotent.id,
        'client_id', v_existing_idempotent.client_id,
        'status', v_existing_idempotent.status,
        'public_token', NULL,
        'public_token_id', v_token_id,
        'expires_at', v_token_expires_at,
        'services', (
          SELECT COALESCE(jsonb_agg(jsonb_build_object('service_id', s.id, 'name', s.name, 'duration', aps.duration_minutes, 'price', aps.unit_price) ORDER BY aps.sort_order), '[]'::jsonb)
            FROM public.appointment_services aps
            JOIN public.services s ON s.id = aps.service_id
           WHERE aps.appointment_id = v_existing_idempotent.id
        ),
        'staff', (SELECT jsonb_build_object('id', st.id, 'name', st.name) FROM public.staff st WHERE st.id = v_existing_idempotent.staff_id),
        'start_time', v_existing_idempotent.start_time,
        'end_time', v_existing_idempotent.end_time,
        'idempotent', true
      );
    END IF;
  END IF;

  IF p_staff_id IS NULL OR p_service_ids IS NULL OR array_length(p_service_ids, 1) = 0 THEN
    RAISE EXCEPTION 'slot_occupied' USING ERRCODE = '23P01';
  END IF;

  IF btrim(COALESCE(p_client_name, '')) = '' THEN
    RAISE EXCEPTION 'slot_occupied' USING ERRCODE = '23P01';
  END IF;

  IF v_clean_phone !~ '^\d{10,13}$' THEN
    RAISE EXCEPTION 'slot_occupied' USING ERRCODE = '23P01';
  END IF;

  IF v_canon_phone IS NULL THEN
    RAISE EXCEPTION 'invalid_phone' USING ERRCODE = 'P0001';
  END IF;

  IF p_start_time < (now() + (v_min_notice || ' minutes')::interval - interval '5 minutes') THEN
    RAISE EXCEPTION 'booking_too_soon' USING ERRCODE = 'P0001';
  END IF;

  v_target_day := (p_start_time AT TIME ZONE v_timezone)::date;

  IF v_target_day > (CURRENT_TIMESTAMP AT TIME ZONE v_timezone)::date + COALESCE(v_settings.booking_horizon_days, 30) THEN
    RAISE EXCEPTION 'booking_too_far' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_staff_record
    FROM public.staff st
   WHERE st.id = p_staff_id
     AND st.tenant_id = v_tenant_id
     AND st.status = 'active'
     AND lower(st.role) IN ('barber', 'manager');

  IF v_staff_record.id IS NULL THEN
    RAISE EXCEPTION 'slot_occupied' USING ERRCODE = '23P01';
  END IF;

  v_staff_name := v_staff_record.name;

  SELECT
    COALESCE(SUM(s.duration), 0),
    COALESCE(MAX(GREATEST(COALESCE(s.buffer, 0), 0)), 0),
    COALESCE(SUM(s.price), 0),
    string_agg(s.name, ', ' ORDER BY ord.ordinality),
    (ARRAY_AGG(s.id ORDER BY ord.ordinality))[1]
  INTO v_total_duration, v_service_max_buffer, v_total_price, v_service_names, v_first_service_id
  FROM public.services s
  JOIN unnest(p_service_ids) WITH ORDINALITY AS ord(val, ordinality) ON s.id = ord.val
  WHERE s.tenant_id = v_tenant_id
    AND s.active = true;

  IF v_total_duration = 0 THEN
    RAISE EXCEPTION 'slot_occupied' USING ERRCODE = '23P01';
  END IF;

  -- Buffer híbrido aplicado estritamente 1x ao final do bloco total
  v_buffer_minutes := COALESCE(NULLIF(v_service_max_buffer, 0), v_tenant_buffer, 0);
  v_blocked_duration := v_total_duration + v_buffer_minutes;
  v_duration_hours := ROUND((v_blocked_duration::numeric / 60.0), 2);
  v_end_time := p_start_time + (v_blocked_duration || ' minutes')::interval;

  -- Resolver jornada do profissional e pausa de almoço para validação defensiva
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

  IF v_shop_open IS NULL THEN
    v_shop_open := COALESCE(v_settings.work_start_time, '08:00:00'::time);
  END IF;
  IF v_shop_close IS NULL THEN
    v_shop_close := COALESCE(v_settings.work_end_time, '20:00:00'::time);
  END IF;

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

  IF p_start_time < v_staff_open_tz OR v_end_time > v_staff_close_tz THEN
    RAISE EXCEPTION 'slot_occupied' USING ERRCODE = '23P01';
  END IF;

  IF v_break_start IS NOT NULL AND v_break_end IS NOT NULL AND v_break_end > v_break_start THEN
    v_break_start_tz := (v_target_day + v_break_start) AT TIME ZONE v_timezone;
    v_break_end_tz := (v_target_day + v_break_end) AT TIME ZONE v_timezone;
    IF p_start_time < v_break_end_tz AND v_end_time > v_break_start_tz THEN
      RAISE EXCEPTION 'slot_occupied' USING ERRCODE = '23P01';
    END IF;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_tenant_id::text || ':' || p_staff_id::text, 0));

  -- Hardening 1: Conflito estrito com agendamentos existentes (inclui confirmados, pendentes e concluídos no mesmo bloco)
  IF EXISTS (
    SELECT 1 FROM public.appointments a
     WHERE a.tenant_id = v_tenant_id
       AND a.staff_id = p_staff_id
       AND lower(coalesce(a.status, 'pending')) NOT IN ('cancelled', 'no_show')
       AND a.end_time > a.start_time
       AND tstzrange(a.start_time, a.end_time, '[)') && tstzrange(p_start_time, v_end_time, '[)')
  ) THEN
    RAISE EXCEPTION 'slot_occupied' USING ERRCODE = '23P01';
  END IF;

  -- Hardening 2: Conflito com schedule_blocks ativos (dia inteiro ou parcial)
  IF EXISTS (
    SELECT 1 FROM public.schedule_blocks sb
     WHERE sb.tenant_id = v_tenant_id
       AND sb.status = 'active'
       AND sb.start_date <= v_target_day AND sb.end_date >= v_target_day
       AND (sb.professional_id IS NULL OR sb.professional_id = p_staff_id)
       AND (
         sb.block_type = 'full_day'
         OR (
           sb.start_time IS NOT NULL AND sb.end_time IS NOT NULL
           AND sb.end_time > sb.start_time
           AND ((v_target_day + sb.start_time) AT TIME ZONE v_timezone) < v_end_time
           AND ((v_target_day + sb.end_time) AT TIME ZONE v_timezone) > p_start_time
         )
       )
  ) THEN
    RAISE EXCEPTION 'slot_occupied' USING ERRCODE = '23P01';
  END IF;

  -- Obter ou criar cliente titular pelo telefone canônico
  SELECT c.id, c.name INTO v_holder_client_id, v_existing_client_name
    FROM public.clients c
   WHERE c.tenant_id = v_tenant_id
     AND public.normalize_br_phone(c.phone) = v_canon_phone
   ORDER BY COALESCE(c.is_shared_phone, false) ASC, c.created_at ASC
   LIMIT 1;

  IF v_holder_client_id IS NULL THEN
    BEGIN
      INSERT INTO public.clients (tenant_id, name, phone)
      VALUES (v_tenant_id, btrim(p_client_name), v_canon_phone)
      RETURNING id, name INTO v_holder_client_id, v_existing_client_name;
    EXCEPTION WHEN unique_violation THEN
      SELECT c.id, c.name INTO v_holder_client_id, v_existing_client_name
        FROM public.clients c
       WHERE c.tenant_id = v_tenant_id
         AND public.normalize_br_phone(c.phone) = v_canon_phone
       ORDER BY COALESCE(c.is_shared_phone, false) ASC, c.created_at ASC
       LIMIT 1;
    END;
  END IF;

  -- Resolução do cliente atendido (Titular vs Filho/Dependente vs Convidado Pontual)
  v_client_id := v_holder_client_id;
  v_resolved_client_name := COALESCE(NULLIF(btrim(v_existing_client_name), ''), btrim(p_client_name));

  IF COALESCE(p_is_for_other, false) OR p_dependent_client_id IS NOT NULL THEN
    IF p_dependent_client_id IS NOT NULL THEN
      SELECT d.id, d.name
        INTO v_dependent_record
        FROM public.clients d
       WHERE d.id = p_dependent_client_id
         AND d.tenant_id = v_tenant_id
         AND d.parent_client_id = v_holder_client_id
       LIMIT 1;

      IF v_dependent_record.id IS NOT NULL THEN
        v_client_id := v_dependent_record.id;
        v_resolved_client_name := v_dependent_record.name;
      END IF;
    END IF;

    IF v_client_id = v_holder_client_id THEN
      IF btrim(COALESCE(p_beneficiary_name, '')) = '' OR
         lower(btrim(p_beneficiary_name)) = lower(btrim(COALESCE(v_existing_client_name, p_client_name))) THEN
        RAISE EXCEPTION 'same_day_beneficiary_required'
          USING ERRCODE = 'P0001',
                DETAIL = 'Informe o nome de quem será atendido (filho, parente ou amigo)';
      END IF;

      -- Verifica se já existe dependente vinculado com esse nome
      SELECT d.id, d.name
        INTO v_dependent_record
        FROM public.clients d
       WHERE d.tenant_id = v_tenant_id
         AND d.parent_client_id = v_holder_client_id
         AND lower(btrim(d.name)) = lower(btrim(p_beneficiary_name))
       ORDER BY d.created_at ASC
       LIMIT 1;

      IF v_dependent_record.id IS NOT NULL THEN
        v_client_id := v_dependent_record.id;
        v_resolved_client_name := v_dependent_record.name;
      ELSIF COALESCE(p_link_as_dependent, true) THEN
        -- Cria e vincula o perfil de dependente ao responsável
        INSERT INTO public.clients (
          tenant_id,
          name,
          phone,
          parent_client_id,
          is_shared_phone
        ) VALUES (
          v_tenant_id,
          btrim(p_beneficiary_name),
          v_canon_phone,
          v_holder_client_id,
          true
        )
        RETURNING id, name INTO v_client_id, v_resolved_client_name;
      ELSE
        -- Agendamento pontual para amigo/parente sem criar vínculo de dependente
        v_is_unlinked_guest := TRUE;
        v_client_id := v_holder_client_id;
        v_resolved_client_name := btrim(p_beneficiary_name);
      END IF;
    END IF;

    v_effective_notes := concat_ws(' | ',
      NULLIF(btrim(v_effective_notes), ''),
      'Agendado por ' || COALESCE(v_existing_client_name, p_client_name) || ' para ' || v_resolved_client_name
    );
  END IF;

  -- ==========================================================================
  -- REGRA DO MESMO DIA: Impede 2 agendamentos no mesmo dia para a MESMA pessoa
  -- ==========================================================================
  SELECT a.id,
         to_char(a.start_time AT TIME ZONE v_timezone, 'HH24:MI'),
         COALESCE(a.staff_name, (SELECT s.name FROM public.staff s WHERE s.id = a.staff_id))
    INTO v_same_day_apt_id, v_same_day_time, v_same_day_staff
    FROM public.appointments a
   WHERE a.tenant_id = v_tenant_id
     AND (
       (
         NOT v_is_unlinked_guest
         AND a.client_id = v_client_id
       )
       OR (
         public.normalize_br_phone(a.client_phone) = v_canon_phone
         AND lower(btrim(COALESCE(a.client_name, ''))) = lower(btrim(v_resolved_client_name))
       )
     )
     AND lower(COALESCE(a.status, 'pending')) NOT IN ('cancelled', 'no_show')
     AND (a.start_time AT TIME ZONE v_timezone)::date = v_target_day
   ORDER BY a.start_time ASC
   LIMIT 1;

  IF v_same_day_apt_id IS NOT NULL THEN
    RAISE EXCEPTION 'same_day_booking_limit'
      USING ERRCODE = 'P0001',
            DETAIL = 'Cliente já possui agendamento neste dia (' || COALESCE(v_same_day_time, '') || ' com ' || COALESCE(v_same_day_staff, '') || ')';
  END IF;

  -- Rate limit por telefone normalizado (máx 1 agendamento a cada 2 minutos para a mesma pessoa)
  IF NOT COALESCE(p_is_for_other, false) AND p_dependent_client_id IS NULL AND EXISTS (
    SELECT 1 FROM public.appointments a
     WHERE a.tenant_id = v_tenant_id
       AND a.client_id = v_client_id
       AND a.source = 'booking_web'
       AND lower(coalesce(a.status, 'pending')) NOT IN ('cancelled', 'no_show')
       AND a.created_at > now() - interval '2 minutes'
  ) THEN
    RAISE EXCEPTION 'rate_limit_exceeded' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.appointments (
    tenant_id, client_id, service_id, staff_id, client_name, client_phone,
    service_name, staff_name, start_time, end_time, duration, price,
    status, source, channel, notes, idempotency_key
  ) VALUES (
    v_tenant_id, v_client_id, v_first_service_id, p_staff_id, v_resolved_client_name, v_canon_phone,
    COALESCE(v_service_names, ''), COALESCE(v_staff_name, ''), p_start_time, v_end_time, v_duration_hours, v_total_price,
    CASE WHEN COALESCE(v_settings.auto_confirm_online_bookings, true) THEN 'confirmed' ELSE 'pending' END,
    'booking_web', 'site', v_effective_notes, p_idempotency_key
  ) RETURNING id INTO v_appointment_id;

  INSERT INTO public.appointment_services (
    tenant_id, appointment_id, service_id, unit_price, duration_minutes, quantity, sort_order
  )
  SELECT
    v_tenant_id, v_appointment_id, s.id, s.price, s.duration, 1, ord.ordinality
  FROM public.services s
  JOIN unnest(p_service_ids) WITH ORDINALITY AS ord(val, ordinality) ON s.id = ord.val
  WHERE s.tenant_id = v_tenant_id
    AND s.active = true;

  IF v_target_day > (CURRENT_TIMESTAMP AT TIME ZONE v_timezone)::date THEN
    v_comanda_status := 'blocked';
  ELSE
    v_comanda_status := 'open';
  END IF;

  INSERT INTO public.comandas (
    tenant_id, appointment_id, client_id, staff_id, status, total, idempotency_key
  ) VALUES (
    v_tenant_id, v_appointment_id, v_client_id, p_staff_id, v_comanda_status, v_total_price, p_idempotency_key
  ) RETURNING id INTO v_comanda_id;

  INSERT INTO public.comanda_items (
    tenant_id, comanda_id, service_id, product_name, quantity, unit_price, staff_id
  )
  SELECT
    v_tenant_id,
    v_comanda_id,
    s.id,
    s.name,
    1,
    s.price,
    p_staff_id
  FROM public.services s
  JOIN unnest(p_service_ids) WITH ORDINALITY AS ord(val, ordinality) ON s.id = ord.val
  WHERE s.tenant_id = v_tenant_id
    AND s.active = true;

  v_public_token := encode(extensions.gen_random_bytes(32), 'base64');
  v_token_hash := encode(extensions.digest(btrim(v_public_token), 'sha256'), 'hex');
  v_token_expires_at := v_end_time + interval '30 days';

  INSERT INTO public.public_booking_tokens (
    tenant_id, appointment_id, token_hash, expires_at
  ) VALUES (
    v_tenant_id, v_appointment_id, v_token_hash, v_token_expires_at
  ) RETURNING id INTO v_token_id;

  RETURN jsonb_build_object(
    'appointment_id', v_appointment_id,
    'client_id', v_client_id,
    'status', CASE WHEN COALESCE(v_settings.auto_confirm_online_bookings, true) THEN 'confirmed' ELSE 'pending' END,
    'public_token', v_public_token,
    'public_token_id', v_token_id,
    'expires_at', v_token_expires_at,
    'services', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('service_id', s.id, 'name', s.name, 'duration', aps.duration_minutes, 'price', aps.unit_price) ORDER BY aps.sort_order), '[]'::jsonb)
        FROM public.appointment_services aps
        JOIN public.services s ON s.id = aps.service_id
       WHERE aps.appointment_id = v_appointment_id
    ),
    'staff', (SELECT jsonb_build_object('id', st.id, 'name', st.name) FROM public.staff st WHERE st.id = p_staff_id),
    'start_time', p_start_time,
    'end_time', v_end_time,
    'idempotent', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_public_booking(TEXT, UUID, UUID[], TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, UUID, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_public_booking(TEXT, UUID, UUID[], TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, UUID, BOOLEAN) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
