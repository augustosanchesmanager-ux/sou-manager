import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const MIGRATION_PATH = resolve(
  process.cwd(),
  'supabase/migrations/20261209023000_bloco_d_revoke_anon_public_internal_rpcs.sql'
);

const INTENTIONALLY_PUBLIC_RPCS = [
  'cancel_public_booking',
  'create_public_booking',
  'get_invite_by_token',
  'get_public_available_slots',
  'get_public_feedback_context',
  'get_public_showcase_products',
  'get_public_tenant_profile',
  'kiosk_get_staff',
  'lookup_public_booking_client',
  'prepare_invite_user',
  'register_public_booking_promo_lead',
  'resolve_public_booking_tenant_id',
  'submit_public_review',
];

const CRITICAL_INTERNAL_RPCS = [
  'public.apply_plan_credit_to_comanda_item(uuid, uuid, uuid, uuid, uuid, uuid)',
  'public.cancel_payout_settlement(uuid, uuid, text)',
  'public.import_bank_statement_transactions(uuid, uuid, text, text, jsonb, numeric, numeric, date, date)',
  'public.reconcile_bank_transaction(uuid, uuid, uuid, text)',
  'public.unreconcile_bank_transaction(uuid, uuid)',
  'public.register_barber_advance(uuid, uuid, numeric, text, text, text)',
  'public.reverse_barber_advance(uuid, uuid, text)',
  'public.claim_api_idempotency_key(uuid, text, text, text)',
  'public.complete_api_idempotency_key(uuid, text, integer, jsonb)',
  'public.record_webhook_event(text, text, text, jsonb)',
  'public.handle_processing_failure(uuid, uuid, text)',
  'public.get_financial_operation_context(uuid, uuid)',
  'public.fechar_comanda(uuid)',
  'public.fechar_comanda(uuid, text)',
];

describe('Bloco D (Q-11 / ADR-012) — RPC ACL Hardening Migration', () => {
  const sql = readFileSync(MIGRATION_PATH, 'utf-8');

  it('should_revoke_public_and_anon_execute_on_all_critical_internal_rpcs', () => {
    expect(sql).toContain('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC');
    expect(sql).toContain('REVOKE EXECUTE ON FUNCTION %s FROM anon');

    for (const signature of CRITICAL_INTERNAL_RPCS) {
      expect(sql).toContain(signature);
    }
  });

  it('should_preserve_all_intentionally_public_rpcs', () => {
    for (const publicRpc of INTENTIONALLY_PUBLIC_RPCS) {
      expect(sql).not.toContain(`public.${publicRpc}(`);
    }
  });

  it('should_guard_revokes_with_to_regprocedure_for_idempotency', () => {
    expect(sql).toContain('to_regprocedure(v_sig) IS NOT NULL');
    expect(sql).toContain("NOTIFY pgrst, 'reload schema';");
  });
});
