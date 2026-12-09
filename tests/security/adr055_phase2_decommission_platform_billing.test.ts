import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('ADR-055 Fase 2 — Descomissionamento do Stack B Legado (platform_*)', () => {
  const migrationPath = resolve(
    process.cwd(),
    'supabase/migrations/20261209102000_adr055_phase2_drop_legacy_platform_billing.sql'
  );

  it('should_have_removed_legacy_platform_billing_service', () => {
    expect(existsSync(resolve(process.cwd(), 'services/platformBillingService.ts'))).toBe(false);
    expect(existsSync(resolve(process.cwd(), 'domain/billing/supabaseBillingRepository.ts'))).toBe(true);
  });

  it('should_drop_legacy_platform_tables_and_orphan_rpcs_idempotently', () => {
    const sql = readFileSync(migrationPath, 'utf-8');
    expect(sql).toContain('DROP FUNCTION IF EXISTS public.settle_platform_invoice(UUID, TEXT);');
    expect(sql).toContain('DROP FUNCTION IF EXISTS public.get_saas_executive_metrics();');
    expect(sql).toContain('DROP TABLE IF EXISTS public.platform_invoices CASCADE;');
    expect(sql).toContain('DROP TABLE IF EXISTS public.platform_subscriptions CASCADE;');
    expect(sql).toContain('DROP TABLE IF EXISTS public.platform_plans CASCADE;');
    expect(sql).toContain("NOTIFY pgrst, 'reload schema';");
  });
});
