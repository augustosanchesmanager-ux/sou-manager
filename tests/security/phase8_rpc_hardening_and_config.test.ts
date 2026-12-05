/**
 * Phase 8 P0 Hardening & Edge Config — Security Regression Tests
 *
 * Ensures all 8 Phase 8 SECURITY DEFINER RPCs:
 * - Revoke EXECUTE from PUBLIC and anon, granting only to authenticated
 * - Fail closed on auth.uid() IS NULL
 * - Eliminate NULL <> uuid bypasses via IS DISTINCT FROM or strict Super-Admin gate
 * - Aggregate by_plan via subquery in get_saas_executive_metrics()
 * - Register api-gateway and webhook-dispatcher in supabase/config.toml
 */

import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';

const HARDENING_MIGRATION_PATH = resolve(
  process.cwd(),
  'supabase/migrations/20261204133000_phase_8_rpc_hardening_and_grants.sql',
);
const CONFIG_TOML_PATH = resolve(process.cwd(), 'supabase/config.toml');

const migrationSql = existsSync(HARDENING_MIGRATION_PATH)
  ? readFileSync(HARDENING_MIGRATION_PATH, 'utf-8')
  : '';
const configToml = readFileSync(CONFIG_TOML_PATH, 'utf-8');

const extractFunctionBody = (sql: string, fnName: string): string => {
  const escaped = fnName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = sql.match(
    new RegExp(
      `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${escaped}\\b([\\s\\S]*?)\\$\\$;`,
      'i',
    ),
  );
  return match ? match[0] : '';
};

describe('Phase 8 P0 Hardening — RPC Security, Grants & Config Alignment', () => {
  it('should_exist_hardening_migration_with_all_8_phase8_rpcs', () => {
    expect(existsSync(HARDENING_MIGRATION_PATH)).toBe(true);

    const expectedRpcs = [
      'create_api_key',
      'revoke_api_key',
      'install_marketplace_extension',
      'record_integration_sync_event',
      'settle_platform_invoice',
      'get_saas_executive_metrics',
      'record_enterprise_audit_event',
      'request_enterprise_data_export',
    ];

    for (const rpc of expectedRpcs) {
      expect(migrationSql).toContain(`CREATE OR REPLACE FUNCTION public.${rpc}`);
    }
  });

  it('should_revoke_public_and_anon_and_grant_authenticated_for_all_8_rpcs', () => {
    const signatures = [
      'public.create_api_key(text, text[], timestamptz)',
      'public.revoke_api_key(uuid)',
      'public.install_marketplace_extension(uuid, jsonb)',
      'public.record_integration_sync_event(uuid, text, text, text, text, integer, jsonb, text)',
      'public.settle_platform_invoice(uuid, text)',
      'public.get_saas_executive_metrics()',
      'public.record_enterprise_audit_event(\n  uuid, text, text, text, text, text, jsonb, text, text, text, text\n)',
      'public.request_enterprise_data_export(uuid, text, integer)',
    ];

    for (const sig of signatures) {
      expect(migrationSql).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC, anon;`);
      expect(migrationSql).toContain(`GRANT EXECUTE ON FUNCTION ${sig} TO authenticated;`);
    }
  });

  it('should_fail_closed_on_null_auth_uid_in_all_8_rpcs', () => {
    const expectedRpcs = [
      'create_api_key',
      'revoke_api_key',
      'install_marketplace_extension',
      'record_integration_sync_event',
      'settle_platform_invoice',
      'get_saas_executive_metrics',
      'record_enterprise_audit_event',
      'request_enterprise_data_export',
    ];

    for (const rpc of expectedRpcs) {
      const fnDef = extractFunctionBody(migrationSql, rpc);
      expect(fnDef).toContain('auth.uid() IS NULL');
      expect(fnDef).toContain("USING ERRCODE = '42501'");
    }
  });

  it('should_eliminate_nullable_inequality_bypass_and_enforce_distinct_from_checks', () => {
    expect(migrationSql).not.toMatch(/<>\s*v_effective_tenant/i);
    expect(migrationSql).not.toMatch(/v_effective_tenant\s*<>/i);

    const auditFn = extractFunctionBody(migrationSql, 'record_enterprise_audit_event');
    expect(auditFn).toContain('p_tenant_id IS DISTINCT FROM v_effective_tenant');

    const exportFn = extractFunctionBody(migrationSql, 'request_enterprise_data_export');
    expect(exportFn).toContain('p_tenant_id IS DISTINCT FROM v_effective_tenant');
    expect(exportFn).toContain('current_is_manager_from_auth_uid(p_tenant_id)');
  });

  it('should_restrict_settle_platform_invoice_strictly_to_super_admin', () => {
    const settleFn = extractFunctionBody(migrationSql, 'settle_platform_invoice');
    expect(settleFn).toContain('current_is_super_admin_from_auth_uid()');
    expect(settleFn).toContain('IF NOT v_is_super_admin THEN');
    expect(settleFn).not.toContain('current_effective_tenant_id()');
  });

  it('should_aggregate_by_plan_via_subquery_in_get_saas_executive_metrics', () => {
    const metricsFn = extractFunctionBody(migrationSql, 'get_saas_executive_metrics');
    expect(metricsFn).toContain('INTO v_by_plan');
    expect(metricsFn).toMatch(/INTO\s+v_by_plan\s+FROM\s*\(/i);
    expect(metricsFn).toContain('GROUP BY p.id, p.slug, p.name, p.price_cents');
  });

  it('should_declare_api_gateway_and_webhook_dispatcher_in_supabase_config_toml', () => {
    expect(configToml).toMatch(/\[functions\.api-gateway\][\s\S]*?verify_jwt\s*=\s*false/);
    expect(configToml).toMatch(/\[functions\.webhook-dispatcher\][\s\S]*?verify_jwt\s*=\s*false/);
  });

  it('should_return_zero_mrr_per_plan_when_no_subscribers_in_get_saas_executive_metrics', () => {
    const metricsFn = extractFunctionBody(migrationSql, 'get_saas_executive_metrics');
    expect(metricsFn).toContain('WHEN s.id IS NULL THEN 0');
  });

  it('should_use_is_active_column_on_webhook_subscriptions_in_webhook_dispatcher', () => {
    const indexPath = resolve(process.cwd(), 'supabase/functions/webhook-dispatcher/index.ts');
    const typesPath = resolve(process.cwd(), 'supabase/functions/webhook-dispatcher/types.ts');
    const dispatcherIndex = readFileSync(indexPath, 'utf-8');
    const dispatcherTypes = readFileSync(typesPath, 'utf-8');

    expect(dispatcherTypes).toContain('is_active: boolean;');
    expect(dispatcherTypes).not.toMatch(/^\s*active:\s*boolean;/m);
    expect(dispatcherIndex).toContain('is_active');
    expect(dispatcherIndex).toContain('!sub.is_active');
    expect(dispatcherIndex).not.toContain(', active,');
    expect(dispatcherIndex).not.toContain('sub.active');
  });

  it('should_use_duration_column_on_services_and_fallback_product_price_in_api_gateway', () => {
    const gatewayIndexPath = resolve(process.cwd(), 'supabase/functions/api-gateway/index.ts');
    const gatewayIndex = readFileSync(gatewayIndexPath, 'utf-8');

    expect(gatewayIndex).toContain(".select('id, name, price, duration')");
    expect(gatewayIndex).not.toMatch(/\.select\([^)]*duration_minutes[^)]*\)/);
    expect(gatewayIndex).toContain('p.sale_price ?? p.price');
  });

  it('should_configure_zero_idle_vault_backed_cron_for_webhook_dispatcher', () => {
    const cronMigrationPath = resolve(
      process.cwd(),
      'supabase/migrations/20261205001000_phase_8_webhook_dispatcher_cron.sql',
    );
    expect(existsSync(cronMigrationPath)).toBe(true);

    const cronSql = readFileSync(cronMigrationPath, 'utf-8');
    expect(cronSql).toContain('CREATE OR REPLACE FUNCTION public.dispatch_pending_webhooks_cron()');
    expect(cronSql).toContain("FROM public.webhook_deliveries");
    expect(cronSql).toContain("WHERE status = 'pending'");
    expect(cronSql).toContain('IF NOT v_has_pending THEN');
    expect(cronSql).toContain('FROM vault.decrypted_secrets');
    expect(cronSql).toContain("name = 'webhook_dispatcher_url'");
    expect(cronSql).toContain("name = 'webhook_dispatcher_secret'");
    expect(cronSql).toContain('REVOKE ALL ON FUNCTION public.dispatch_pending_webhooks_cron() FROM PUBLIC;');
    expect(cronSql).toContain('REVOKE ALL ON FUNCTION public.dispatch_pending_webhooks_cron() FROM anon, authenticated;');
    expect(cronSql).toContain("cron.unschedule('phase8-webhook-dispatcher')");
    expect(cronSql).toContain("cron.schedule(");
    expect(cronSql).not.toMatch(/UPDATE\s+cron\.job/i);
    expect(cronSql).not.toMatch(/https:\/\/[a-z0-9]+\.supabase\.co/i);
    expect(cronSql).not.toMatch(/Bearer\s+eyJ/i);
  });

  it('should_authorize_webhook_dispatcher_with_constant_time_scheduler_secret', () => {
    const indexPath = resolve(process.cwd(), 'supabase/functions/webhook-dispatcher/index.ts');
    const dispatcherIndex = readFileSync(indexPath, 'utf-8');

    expect(dispatcherIndex).toContain("import { constantTimeCompare } from './crypto.ts';");
    expect(dispatcherIndex).toContain("req.headers.get('x-worker-secret')");
    expect(dispatcherIndex).toContain("Deno.env.get('WEBHOOK_DISPATCH_SECRET')");
    expect(dispatcherIndex).toContain("Deno.env.get('WORKER_DISPATCH_SECRET')");
    expect(dispatcherIndex).toContain('constantTimeCompare(workerSecretHeader, dispatchSecret)');
  });
});
