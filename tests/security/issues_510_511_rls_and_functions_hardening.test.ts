import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const MIGRATION_510_PATH = resolve(
  process.cwd(),
  'supabase/migrations/20261218100000_sec_issue510_rls_and_anon_table_hardening.sql',
);
const MIGRATION_511_PATH = resolve(
  process.cwd(),
  'supabase/migrations/20261218101000_sec_issue511_search_path_and_rpc_hardening.sql',
);

const sql510 = readFileSync(MIGRATION_510_PATH, 'utf8');
const sql511 = readFileSync(MIGRATION_511_PATH, 'utf8');

describe('Issue #510 — RLS & Anon Table Grants Hardening', () => {
  it('should_lock_down_otp_requests_against_direct_client_access', () => {
    expect(sql510).toContain('ALTER TABLE public.otp_requests ENABLE ROW LEVEL SECURITY;');
    expect(sql510).toContain('DROP POLICY IF EXISTS "Public can insert OTP requests" ON public.otp_requests;');
    expect(sql510).toContain('DROP POLICY IF EXISTS "Public can update open OTP requests" ON public.otp_requests;');
    expect(sql510).toContain('DROP POLICY IF EXISTS "Tenants can view their otp_requests" ON public.otp_requests;');
    expect(sql510).toContain('REVOKE ALL ON TABLE public.otp_requests FROM PUBLIC, anon, authenticated;');
  });

  it('should_remove_anon_direct_select_from_tenants_tenant_settings_and_schedule_blocks', () => {
    expect(sql510).toContain('DROP POLICY IF EXISTS "anon_select_active_tenants" ON public.tenants;');
    expect(sql510).toContain('REVOKE ALL ON TABLE public.tenants FROM PUBLIC, anon;');

    expect(sql510).toContain('DROP POLICY IF EXISTS "tenant_settings_select_anon_public_booking" ON public.tenant_settings;');
    expect(sql510).toContain('REVOKE ALL ON TABLE public.tenant_settings FROM PUBLIC, anon;');

    expect(sql510).toContain('DROP POLICY IF EXISTS public_select_schedule_blocks ON public.schedule_blocks;');
    expect(sql510).toContain('REVOKE ALL ON TABLE public.schedule_blocks FROM PUBLIC, anon;');
  });

  it('should_provide_minimal_security_definer_rpc_resolve_public_tenant', () => {
    expect(sql510).toContain('CREATE OR REPLACE FUNCTION public.resolve_public_tenant(p_identifier TEXT)');
    expect(sql510).toContain("SET search_path = 'public', 'extensions'");
    expect(sql510).toContain('REVOKE ALL ON FUNCTION public.resolve_public_tenant(TEXT) FROM PUBLIC;');
    expect(sql510).toContain('GRANT EXECUTE ON FUNCTION public.resolve_public_tenant(TEXT) TO anon, authenticated;');
  });

  it('should_drop_legacy_user_id_and_current_setting_policies_and_restrict_extension_reviews', () => {
    expect(sql510).toContain('DROP POLICY IF EXISTS "Users can view own appointments" ON public.appointments;');
    expect(sql510).toContain('DROP POLICY IF EXISTS "Users can insert own appointments" ON public.appointments;');
    expect(sql510).toContain('DROP POLICY IF EXISTS "Users can update own appointments" ON public.appointments;');
    expect(sql510).toContain('REVOKE ALL ON TABLE public.appointments FROM PUBLIC, anon;');

    expect(sql510).toContain('DROP POLICY IF EXISTS customer_plans_tenant_access ON public.customer_plans;');
    expect(sql510).toContain('REVOKE ALL ON TABLE public.customer_plans FROM PUBLIC, anon;');

    expect(sql510).toContain('REVOKE ALL ON TABLE public.extension_reviews FROM PUBLIC, anon;');
    expect(sql510).toContain('CREATE POLICY extension_reviews_select_policy ON public.extension_reviews');
    expect(sql510).toContain('FOR SELECT TO authenticated');
  });

  it('should_route_portal_and_kiosk_slug_resolution_through_resolve_public_tenant_rpc', () => {
    const portalApiSrc = readFileSync(resolve(process.cwd(), 'services/portalApi.ts'), 'utf8');
    const kioskRepoSrc = readFileSync(resolve(process.cwd(), 'domain/kiosk/repository.ts'), 'utf8');

    expect(portalApiSrc).toContain(".rpc('resolve_public_tenant'");
    expect(portalApiSrc).not.toContain(".from('tenants')");
    expect(kioskRepoSrc).toContain("'resolve_public_tenant'");
  });
});

describe('Issue #511 — Search Path Fix & Trigger/RPC Grant Hardening', () => {
  it('should_drop_dummy_test_dead_function', () => {
    expect(sql511).toContain('DROP FUNCTION IF EXISTS public.dummy_test();');
  });

  it('should_lock_search_path_on_all_remaining_mutable_functions', () => {
    const expectedFunctions = [
      'public.fechar_comanda(uuid)',
      'public.waitlist_cancel_handler()',
      'public.normalize_br_phone(text)',
      'public.normalize_br_cpf(text)',
      'public.mask_public_client_name(text)',
      'public.set_updated_at_managers()',
      'public.notification_type_catalog()',
      'public.touch_updated_at()',
      'public.handle_barber_closings_updated_at()',
      'public.update_cash_closing_updated_at()',
      'public.update_role_permissions_updated_at()',
      'control.update_import_job_timestamp()',
      'control.set_updated_at()',
      'control.increment_template_version()',
      'varejo.create_order_varejo(uuid, uuid, jsonb)',
    ];

    for (const sig of expectedFunctions) {
      expect(sql511).toContain(sig);
    }
    expect(sql511).toContain('ALTER FUNCTION %s SET search_path = %s');
  });

  it('should_revoke_public_and_anon_execute_on_internal_secdef_triggers_and_get_role_permissions', () => {
    const expectedRevoked = [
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
      'public.get_role_permissions(uuid, text)',
    ];

    for (const sig of expectedRevoked) {
      expect(sql511).toContain(sig);
    }
    expect(sql511).toContain('GRANT EXECUTE ON FUNCTION public.get_role_permissions(uuid, text) TO authenticated;');
  });
});
