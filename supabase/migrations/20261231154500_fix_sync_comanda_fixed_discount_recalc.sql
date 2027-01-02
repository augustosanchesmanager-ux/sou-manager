-- =============================================================================
-- Migration: 20261231154500_fix_sync_comanda_fixed_discount_recalc.sql
-- Objetivo:
--   Corrige apontamento P2 do PR #553 em public.sync_comanda_from_appointment:
--   quando p_update_discount = FALSE e o agendamento possui desconto fixo
--   (discount_type = 'fixed'), recalcular v_discount_amount a partir de
--   v_appointment.discount_value (limitado ao novo v_services_total_price)
--   em vez de reaproveitar v_appointment.discount_amount ja limitado antes.
-- =============================================================================

BEGIN;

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
    -- Preserva desconto previo existente, recalculando % ou R$ fixo a partir de discount_value
    v_discount_type := v_appointment.discount_type;
    v_discount_value := v_appointment.discount_value;
    v_discount_reason := v_appointment.discount_reason;
    v_discount_applied_by := v_appointment.discount_applied_by;
    v_discount_applied_at := v_appointment.discount_applied_at;

    IF v_discount_type = 'percent' AND COALESCE(v_discount_value, 0) > 0 THEN
      v_discount_amount := ROUND(LEAST(v_services_total_price, v_services_total_price * LEAST(GREATEST(v_discount_value, 0), 100) / 100.0), 2);
    ELSIF v_discount_type = 'fixed' AND COALESCE(v_discount_value, 0) > 0 THEN
      v_discount_amount := ROUND(LEAST(v_services_total_price, GREATEST(v_discount_value, 0)), 2);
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
      IF LOWER(COALESCE(v_comanda.status, '')) IN ('paid', 'closed', 'billed') THEN
        RAISE EXCEPTION 'COMANDA_ALREADY_SETTLED: Comanda ja liquidada ou fechada' USING ERRCODE = 'P0003';
      END IF;

      IF to_regclass('public.comanda_payments') IS NOT NULL THEN
        SELECT EXISTS (
          SELECT 1 FROM public.comanda_payments
          WHERE comanda_id = v_comanda.id AND tenant_id = p_tenant_id AND reversed_at IS NULL
        ) INTO v_has_payments;

        IF v_has_payments THEN
          RAISE EXCEPTION 'COMANDA_ALREADY_SETTLED: Comanda possui pagamentos registrados' USING ERRCODE = 'P0003';
        END IF;
      END IF;

      IF to_regclass('public.customer_plan_credit_usages') IS NOT NULL THEN
        EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.customer_plan_credit_usages WHERE comanda_id = $1 AND tenant_id = $2)'
        INTO v_has_club_credits
        USING v_comanda.id, p_tenant_id;

        IF v_has_club_credits THEN
          RAISE EXCEPTION 'COMANDA_HAS_CLUB_CREDITS: Comanda possui creditos de assinatura/clube aplicados' USING ERRCODE = 'P0004';
        END IF;
      END IF;

      SELECT COUNT(*) INTO v_preserved_products_count
      FROM public.comanda_items
      WHERE comanda_id = v_comanda.id AND tenant_id = p_tenant_id AND service_id IS NULL;

      DELETE FROM public.comanda_items
      WHERE comanda_id = v_comanda.id AND tenant_id = p_tenant_id AND service_id IS NOT NULL;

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
