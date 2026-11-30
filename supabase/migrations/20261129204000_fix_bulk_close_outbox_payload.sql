-- ============================================================================
-- Migration: 20261129204000_fix_bulk_close_outbox_payload.sql
-- Purpose:   Fix double-wrapped v_outbox_payload in public.bulk_close_comandas_with_credits
--            so outbox_items.payload exposes operationType, operationData, sourceEvent
--            and idempotencyKey at the root level (matching financeProvider & D8 worker).
-- Safety:    Preserves all auth, tenant isolation, role checks, dependent club credit
--            resolution, zero-close validation, SECURITY DEFINER and GRANT/REVOKE rules
--            from 20261119200000_family_dependents_club_credits_and_public_booking.sql.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.bulk_close_comandas_with_credits(
  p_comanda_ids UUID[],
  p_tenant_id UUID DEFAULT NULL,
  p_closure_note TEXT DEFAULT NULL,
  p_payment_method TEXT DEFAULT 'Dinheiro',
  p_apply_credits BOOLEAN DEFAULT true
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auth_uid UUID := auth.uid();
  v_auth_tenant_id UUID;
  v_is_super_admin BOOLEAN := false;
  v_access_role TEXT;
  v_membership_role TEXT;
  v_has_authorized_membership BOOLEAN := false;
  v_eff_tenant_id UUID;

  v_ids UUID[];
  v_updated_count INTEGER := 0;
  v_credits_consumed JSONB := '[]'::jsonb;
  v_credits_by_service JSONB := '{}'::jsonb;
  v_subscription_id UUID;
  v_client_id UUID;
  v_parent_client_id UUID;
  v_credit_reference TEXT;
  v_service_id UUID;
  v_item_count INTEGER;
  v_credit_consumed INTEGER;
  v_service_key TEXT;
  v_current_service JSONB;
  v_comanda_id UUID;
  v_any_positive_total BOOLEAN := false;
BEGIN
  -- 1) Usuário autenticado obrigatório
  IF v_auth_uid IS NULL THEN
    RAISE EXCEPTION 'Usuário autenticado obrigatório';
  END IF;

  -- 2) Resolução segura do contexto do chamador
  SELECT public.current_tenant_id_from_auth_uid(), public.current_is_super_admin_from_auth_uid()
  INTO v_auth_tenant_id, v_is_super_admin;

  SELECT LOWER(BTRIM(COALESCE(p.role, ''))) INTO v_access_role
  FROM public.profiles p
  WHERE p.id = v_auth_uid
  LIMIT 1;
  IF v_access_role IS NULL THEN
    SELECT LOWER(BTRIM(COALESCE(s.role, ''))) INTO v_access_role
    FROM public.staff s
    WHERE s.id = v_auth_uid
    LIMIT 1;
  END IF;

  -- 3) p_tenant_id obrigatório para não-superadmin
  IF NOT COALESCE(v_is_super_admin, false) AND p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'tenant_id obrigatório';
  END IF;

  -- 4) Membership no tenant alvo
  SELECT LOWER(BTRIM(COALESCE(ut.role, ''))) INTO v_membership_role
  FROM public.user_tenants ut
  WHERE ut.user_id = v_auth_uid
    AND ut.tenant_id = p_tenant_id
  ORDER BY COALESCE(ut.is_primary, false) DESC
  LIMIT 1;

  v_has_authorized_membership :=
    COALESCE(v_membership_role IN ('owner', 'admin', 'adminmanager', 'gerente administrativo', 'manager', 'gerente', 'superadmin', 'super admin'), false);

  -- 5) Papel autorizado: gerencial OU recepcionista quando está aplicando crédito do Clube em comanda individual
  IF NOT COALESCE(v_is_super_admin, false)
     AND COALESCE(v_access_role, '') NOT IN ('owner', 'admin', 'adminmanager', 'gerente administrativo', 'manager', 'gerente', 'superadmin', 'super admin')
     AND NOT COALESCE(v_has_authorized_membership, false) THEN
    IF NOT (COALESCE(v_access_role, '') = 'receptionist' AND COALESCE(p_apply_credits, false) = true AND COALESCE(array_length(p_comanda_ids, 1), 0) = 1) THEN
      RAISE EXCEPTION 'Usuário sem permissão para baixa em massa';
    END IF;
  END IF;

  -- 6) Isolamento de tenant
  IF NOT COALESCE(v_is_super_admin, false)
     AND v_auth_tenant_id IS DISTINCT FROM p_tenant_id THEN
    RAISE EXCEPTION 'Tenant não autorizado';
  END IF;

  v_eff_tenant_id := p_tenant_id;

  -- 7) IDs obrigatórios
  SELECT COALESCE(array_agg(DISTINCT id), ARRAY[]::UUID[])
  INTO v_ids
  FROM unnest(COALESCE(p_comanda_ids, ARRAY[]::UUID[])) AS id;

  IF COALESCE(array_length(v_ids, 1), 0) = 0 THEN
    RAISE EXCEPTION 'Selecione ao menos uma comanda';
  END IF;

  -- 7b) Validação de pertencimento de ID (fail-closed)
  IF NOT COALESCE(v_is_super_admin, false)
     AND v_eff_tenant_id IS NOT NULL
     AND EXISTS (
       SELECT 1
       FROM public.comandas c
       WHERE c.id = ANY(v_ids)
         AND c.tenant_id IS DISTINCT FROM v_eff_tenant_id
     ) THEN
    RAISE EXCEPTION 'Uma ou mais comandas não pertencem ao seu tenant';
  END IF;

  -- 8) Consumo de créditos do Clube (suporta assinatura própria ou herdada do responsável parent_client_id)
  IF p_apply_credits THEN
    FOR v_client_id IN
      SELECT DISTINCT c.client_id
      FROM public.comandas c
      WHERE c.id = ANY(v_ids)
        AND c.status = 'open'
        AND (v_eff_tenant_id IS NULL OR c.tenant_id = v_eff_tenant_id)
        AND c.client_id IS NOT NULL
    LOOP
      v_subscription_id := NULL;
      v_parent_client_id := NULL;
      v_credit_reference := 'Baixa com créditos - Club dos Chefes';

      -- 8a) Tenta assinatura ativa do próprio cliente
      SELECT cs.id
      INTO v_subscription_id
      FROM public.customer_subscriptions cs
      WHERE cs.client_id = v_client_id
        AND cs.status = 'active'
        AND (v_eff_tenant_id IS NULL OR cs.tenant_id = v_eff_tenant_id)
      ORDER BY cs.created_at DESC
      LIMIT 1;

      -- 8b) Fallback: se o cliente é filho/dependente, verifica assinatura ativa do responsável
      IF v_subscription_id IS NULL THEN
        SELECT cl.parent_client_id
        INTO v_parent_client_id
        FROM public.clients cl
        WHERE cl.id = v_client_id
          AND (v_eff_tenant_id IS NULL OR cl.tenant_id = v_eff_tenant_id)
        LIMIT 1;

        IF v_parent_client_id IS NOT NULL THEN
          SELECT cs.id
          INTO v_subscription_id
          FROM public.customer_subscriptions cs
          WHERE cs.client_id = v_parent_client_id
            AND cs.status = 'active'
            AND (v_eff_tenant_id IS NULL OR cs.tenant_id = v_eff_tenant_id)
          ORDER BY cs.created_at DESC
          LIMIT 1;

          IF v_subscription_id IS NOT NULL THEN
            v_credit_reference := 'Baixa com créditos - Club dos Chefes (Dependente: ' || v_client_id::text || ')';
          END IF;
        END IF;
      END IF;

      IF v_subscription_id IS NOT NULL THEN
        FOR v_service_id, v_item_count IN
          SELECT ci.service_id, SUM(GREATEST(1, COALESCE(ci.quantity, 1)))::INTEGER
          FROM public.comanda_items ci
          JOIN public.comandas c ON c.id = ci.comanda_id
          WHERE c.id = ANY(v_ids)
            AND c.client_id = v_client_id
            AND c.status = 'open'
            AND (v_eff_tenant_id IS NULL OR c.tenant_id = v_eff_tenant_id)
            AND ci.service_id IS NOT NULL
          GROUP BY ci.service_id
        LOOP
          IF v_service_id IS NOT NULL THEN
            v_service_key := v_service_id::text;
            v_credit_consumed := 0;

            PERFORM public.deduct_chef_club_credits(
                v_subscription_id,
                v_service_id,
                v_item_count,
                v_credit_reference
            );

            v_credit_consumed := v_item_count;

            v_current_service := COALESCE(
                (v_credits_by_service -> v_service_key)::jsonb,
                ('{"service_id": "' || v_service_key || '", "consumed": 0}')::jsonb
            );

            v_current_service := jsonb_set(
                v_current_service,
                '{consumed}',
                to_jsonb((v_current_service ->> 'consumed')::integer + v_credit_consumed)
            );

            v_credits_by_service := jsonb_set(
                v_credits_by_service,
                ARRAY[v_service_key],
                v_current_service,
                true
            );

            v_credits_consumed := v_credits_consumed || jsonb_build_object(
                'subscription_id', v_subscription_id,
                'service_id', v_service_id,
                'consumed', v_credit_consumed,
                'beneficiary_client_id', v_client_id
            );
          END IF;
        END LOOP;
      END IF;
    END LOOP;
  END IF;

  -- 9) Fechamento por comanda
  v_updated_count := 0;

  FOREACH v_comanda_id IN ARRAY v_ids LOOP
    DECLARE
      v_comanda_total NUMERIC;
      v_comanda_payment_method TEXT;
      v_comanda_appointment_id UUID;
      v_comanda_tenant_id UUID;
      v_comanda_client_id UUID;
      v_has_effective_subscription BOOLEAN := false;
      v_settlement JSONB;
      v_idempotency_key TEXT;
      v_event_id TEXT;
      v_outbox_payload JSONB;
      v_outbox_metadata JSONB;
    BEGIN
      SELECT total, payment_method, appointment_id, tenant_id, client_id
      INTO v_comanda_total, v_comanda_payment_method, v_comanda_appointment_id, v_comanda_tenant_id, v_comanda_client_id
      FROM public.comandas
      WHERE id = v_comanda_id
        AND status = 'open'
        AND (v_eff_tenant_id IS NULL OR tenant_id = v_eff_tenant_id);

      IF v_comanda_total IS NULL THEN
        CONTINUE;
      END IF;

      IF v_comanda_total < 0 OR (v_comanda_total = 0 AND NOT COALESCE(p_apply_credits, false)) THEN
        RAISE EXCEPTION 'Comanda % com total inválido (<= 0): %', v_comanda_id, v_comanda_total;
      END IF;

      IF v_comanda_total = 0 AND COALESCE(p_apply_credits, false) THEN
        -- Valida que o cliente (ou seu responsável) possui assinatura ativa no Clube
        SELECT EXISTS (
          SELECT 1
            FROM public.customer_subscriptions cs
           WHERE cs.tenant_id = v_comanda_tenant_id
             AND cs.status = 'active'
             AND (
               cs.client_id = v_comanda_client_id
               OR cs.client_id = (
                 SELECT cl.parent_client_id
                   FROM public.clients cl
                  WHERE cl.id = v_comanda_client_id
                    AND cl.tenant_id = v_comanda_tenant_id
               )
             )
        ) INTO v_has_effective_subscription;

        IF NOT COALESCE(v_has_effective_subscription, false) THEN
          RAISE EXCEPTION 'Comanda % zerada não possui assinatura ativa do Club dos Chefes vinculada ao cliente ou responsável', v_comanda_id;
        END IF;

        -- Fechamento zero legítimo via Club dos Chefes (sem nova entrada de caixa)
        UPDATE public.comandas
        SET
          status = 'paid',
          closure_mode = 'standard',
          closure_note = COALESCE(NULLIF(BTRIM(p_closure_note), ''), closure_note),
          financial_effect = false,
          membership_credit_effect = true,
          payment_method = COALESCE(NULLIF(BTRIM(v_comanda_payment_method), ''), NULLIF(BTRIM(p_payment_method), ''), 'Club dos Chefes'),
          payment_date_real = NULL,
          settled_at = NOW(),
          settled_by_user_id = v_auth_uid,
          closed_at = NOW()
        WHERE id = v_comanda_id
          AND tenant_id = v_comanda_tenant_id
          AND status = 'open';

        IF v_comanda_appointment_id IS NOT NULL THEN
          UPDATE public.appointments
          SET status = 'completed'
          WHERE id = v_comanda_appointment_id
            AND tenant_id = v_comanda_tenant_id
            AND status <> 'completed';
        END IF;

        v_updated_count := v_updated_count + 1;
      ELSE
        -- Settlement financeiro padrão (v_comanda_total > 0)
        v_any_positive_total := true;
        v_idempotency_key := 'bulk-close-credits:' || v_comanda_tenant_id || ':' || v_comanda_id;
        v_event_id := 'evt-bulk-close-credits:' || v_comanda_id;

        -- Flat outbox payload matching financeProvider & D8 worker contract
        v_outbox_payload := jsonb_build_object(
          'operationType', 'create_commission_record',
          'operationData', jsonb_build_object(
            'tenantId', v_comanda_tenant_id,
            'comandaId', v_comanda_id,
            'clientId', v_comanda_client_id,
            'staffId', (SELECT staff_id FROM public.comanda_items WHERE comanda_id = v_comanda_id LIMIT 1),
            'receivedValue', v_comanda_total,
            'paymentMethod', COALESCE(v_comanda_payment_method, p_payment_method),
            'hasClubCredit', p_apply_credits
          ),
          'sourceEvent', 'CheckoutCompleted',
          'idempotencyKey', v_event_id || '_create_commission_record'
        );

        v_outbox_metadata := jsonb_build_object(
          'tenantId', v_comanda_tenant_id,
          'userId', auth.uid(),
          'correlationId', v_idempotency_key,
          'causationId', v_event_id,
          'source', 'BulkCloseComandasWithCredits'
        );

        SELECT public.finance_settle_comanda_and_enqueue(
          v_comanda_tenant_id,
          v_comanda_id,
          COALESCE(v_comanda_payment_method, p_payment_method),
          v_comanda_total,
          NOW(),
          'checkout',
          NULLIF(BTRIM(p_closure_note), ''),
          v_idempotency_key,
          v_event_id,
          'CheckoutCompleted',
          v_outbox_payload,
          v_outbox_metadata,
          '[{"provider":"finance","config":{}}]'::jsonb
        ) INTO v_settlement;

        IF v_settlement IS NULL THEN
          RAISE EXCEPTION 'finance_settle_comanda_and_enqueue retornou NULL para comanda %', v_comanda_id;
        END IF;

        IF NOT (v_settlement->>'success')::boolean THEN
          RAISE EXCEPTION 'Settlement falhou para comanda %: %', v_comanda_id, v_settlement->>'message';
        END IF;

        v_updated_count := v_updated_count + 1;
      END IF;
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'updated_count', v_updated_count,
    'closure_mode', 'standard',
    'financial_effect', v_any_positive_total,
    'membership_credit_effect', p_apply_credits,
    'credits_consumed', jsonb_build_object(
      'total', jsonb_array_length(v_credits_consumed),
      'by_service', v_credits_by_service
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.bulk_close_comandas_with_credits(UUID[], UUID, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.bulk_close_comandas_with_credits(UUID[], UUID, TEXT, TEXT, BOOLEAN) TO authenticated;
