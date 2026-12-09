BEGIN;

-- ============================================================================
-- Bloco D (Q-11 / ADR-012 — RPC Function ACL Hardening):
--   Revokes residual EXECUTE privileges from PUBLIC and anon on internal,
--   financial, banking, payout, subscription, and worker SECURITY DEFINER RPCs
--   identified during live read-only PROD audit (2026-12-09).
--
--   - Zero logic changes; preserves authenticated, service_role, worker_dispatcher.
--   - Explicitly preserves all 13 intentionally public RPCs (public booking,
--     invite lookup/preparation, public feedback/reviews, public showcase,
--     kiosk_get_staff).
--   - Idempotent via to_regprocedure() guards.
-- ============================================================================

DO $$
DECLARE
  v_sig TEXT;
  v_targets TEXT[] := ARRAY[
    -- Financial / Comanda / Payout / Advances
    'public.apply_plan_credit_to_comanda_item(uuid, uuid, uuid, uuid, uuid, uuid)',
    'public.cancel_payout_settlement(uuid, uuid, text)',
    'public.fechar_comanda(uuid)',
    'public.fechar_comanda(uuid, text)',
    'public.link_advance_to_settlement(uuid, uuid, uuid)',
    'public.register_barber_advance(uuid, uuid, numeric, text, text, text)',
    'public.reverse_barber_advance(uuid, uuid, text)',

    -- Banking / Reconciliation
    'public.import_bank_statement_transactions(uuid, uuid, text, text, jsonb, numeric, numeric, date, date)',
    'public.reconcile_bank_transaction(uuid, uuid, uuid, text)',
    'public.unreconcile_bank_transaction(uuid, uuid)',

    -- Subscriptions / Credits / Scheduling Maintenance
    'public.create_customer_subscription_with_credits(uuid, uuid, uuid, timestamp with time zone, uuid)',
    'public.evict_overdue_subscription_appointments(uuid, integer)',
    'public.generate_subscription_recurring_appointments(uuid, integer)',
    'public.get_credit_usage_history(uuid, uuid, uuid, integer)',
    'public.get_current_subscription_credits(uuid, uuid)',
    'public.get_customer_plan_status(uuid, uuid)',
    'public.pause_customer_subscription(uuid, uuid, text)',
    'public.reactivate_customer_subscription(uuid, uuid)',
    'public.renew_subscription_cycle(uuid, uuid, timestamp with time zone)',

    -- Internal API Gateway / Webhooks / Outbox Worker
    'public.claim_api_idempotency_key(uuid, text, text, text)',
    'public.complete_api_idempotency_key(uuid, text, integer, jsonb)',
    'public.get_financial_operation_context(uuid, uuid)',
    'public.get_outbox_queue_health()',
    'public.get_worker_heartbeat(text)',
    'public.handle_processing_failure(uuid, uuid, text)',
    'public.record_webhook_event(text, text, text, jsonb)',

    -- Tenant Metrics / Reviews / Onboarding / Auth Helpers
    'public.current_effective_tenant_id()',
    'public.current_is_manager_from_auth_uid(uuid)',
    'public.current_tenant_id_managers()',
    'public.f1_caller_role()',
    'public.generate_unique_slug(text)',
    'public.get_daily_summary(date, text)',
    'public.get_quality_dashboard_metrics(uuid, integer)',
    'public.get_tenant_weekly_metrics(uuid)',
    'public.resolve_tenant_review(uuid, text, text)',
    'public.save_onboarding_step(uuid, text, jsonb)'
  ];
BEGIN
  FOREACH v_sig IN ARRAY v_targets
  LOOP
    IF to_regprocedure(v_sig) IS NOT NULL THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', v_sig);
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM anon', v_sig);
    END IF;
  END LOOP;
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
