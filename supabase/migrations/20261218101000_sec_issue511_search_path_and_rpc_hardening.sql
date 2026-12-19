BEGIN;

-- ============================================================================
-- Issue #511 (P1 · Segurança): search_path Fixo, Remoção de dummy_test()
-- e Revogação de EXECUTE Anônimo em Triggers / RPCs Internos (ADR-012)
-- ============================================================================

-- 1. Remover função morta de teste
DROP FUNCTION IF EXISTS public.dummy_test();

-- 2. Travar search_path em todas as funções mutáveis restantes (public, control, varejo)
DO $$
DECLARE
  v_item RECORD;
BEGIN
  FOR v_item IN
    SELECT * FROM (VALUES
      ('public.fechar_comanda(uuid)', 'public, pg_temp'),
      ('public.waitlist_cancel_handler()', 'public, pg_temp'),
      ('public.normalize_br_phone(text)', 'public, pg_temp'),
      ('public.normalize_br_cpf(text)', 'public, pg_temp'),
      ('public.mask_public_client_name(text)', 'public, pg_temp'),
      ('public.set_updated_at_managers()', 'public, pg_temp'),
      ('public.notification_type_catalog()', 'public, pg_temp'),
      ('public.touch_updated_at()', 'public, pg_temp'),
      ('public.handle_barber_closings_updated_at()', 'public, pg_temp'),
      ('public.update_cash_closing_updated_at()', 'public, pg_temp'),
      ('public.update_role_permissions_updated_at()', 'public, pg_temp'),
      ('control.update_import_job_timestamp()', 'control, pg_temp'),
      ('control.set_updated_at()', 'control, pg_temp'),
      ('control.increment_template_version()', 'control, pg_temp'),
      ('varejo.create_order_varejo(uuid, uuid, jsonb)', 'varejo, public, pg_temp')
    ) AS t(sig, sp)
  LOOP
    IF to_regprocedure(v_item.sig) IS NOT NULL THEN
      EXECUTE format('ALTER FUNCTION %s SET search_path = %s', v_item.sig, v_item.sp);
    END IF;
  END LOOP;
END;
$$;

-- 3. Revogar EXECUTE de PUBLIC e anon em funções de trigger SECURITY DEFINER
--    e na RPC autenticada `public.get_role_permissions(uuid, text)`
DO $$
DECLARE
  v_sig TEXT;
  v_internal_secdef_fns TEXT[] := ARRAY[
    'public.audit_role_permissions_changes()',
    'public.f1_enforce_profiles_role_hierarchy()',
    'public.f1_enforce_staff_role_hierarchy()',
    'public.fn_clients_guard_and_sync_dependent()',
    'public.fn_clients_propagate_parent_phone()',
    'public.fn_low_rating_alert()',
    'public.fn_sync_client_ltv()',
    'public.handle_customer_subscription_recurring_sync()',
    'public.notify_comanda_open()',
    'public.notify_low_stock_product()',
    'public.set_tenant_first_appointment_at()',
    'public.waitlist_cancel_handler()',
    'public.get_role_permissions(uuid, text)'
  ];
BEGIN
  FOREACH v_sig IN ARRAY v_internal_secdef_fns
  LOOP
    IF to_regprocedure(v_sig) IS NOT NULL THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', v_sig);
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM anon', v_sig);
    END IF;
  END LOOP;

  IF to_regprocedure('public.get_role_permissions(uuid, text)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.get_role_permissions(uuid, text) TO authenticated;
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
