import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const MIGRATION_PATH = path.join(
  ROOT,
  'supabase/migrations/20270102080000_f1_harden_audit_logs_rls_and_pii.sql',
);
const WAITLIST_FN_PATH = path.join(ROOT, 'supabase/functions/waitlist-notifier/index.ts');
const REMINDERS_FN_PATH = path.join(ROOT, 'supabase/functions/process-reminders/index.ts');
const HARNESS_SQL_PATH = path.join(
  ROOT,
  'tests/security/f1/harness/02_f1_audit_logs_negative_test.sql',
);

describe('Frente 1 — Audit Logs RLS Hardening & PII Redaction', () => {
  it('should_restrict_audit_logs_and_enterprise_audit_logs_select_to_managers_and_superadmin', () => {
    const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

    expect(sql).not.toMatch(/DISABLE ROW LEVEL SECURITY/i);
    expect(sql).toContain('ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;');
    expect(sql).toContain('ALTER TABLE public.enterprise_audit_logs ENABLE ROW LEVEL SECURITY;');

    // Both tables must enforce manager-or-superadmin via canonical helper
    expect(sql).toMatch(
      /CREATE POLICY "Managers can view tenant audit logs"[\s\S]*?public\.current_is_manager_from_auth_uid\(tenant_id\)/,
    );
    expect(sql).toMatch(
      /CREATE POLICY enterprise_audit_logs_select_policy[\s\S]*?public\.current_is_manager_from_auth_uid\(tenant_id\)/,
    );
  });

  it('should_block_direct_insert_update_delete_on_audit_tables_and_require_controlled_rpc', () => {
    const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

    expect(sql).toContain('REVOKE ALL ON TABLE public.audit_logs FROM PUBLIC, anon, authenticated;');
    expect(sql).toContain('GRANT SELECT ON TABLE public.audit_logs TO authenticated;');
    expect(sql).toContain(
      'REVOKE ALL ON TABLE public.enterprise_audit_logs FROM PUBLIC, anon, authenticated;',
    );
    expect(sql).toContain('GRANT SELECT ON TABLE public.enterprise_audit_logs TO authenticated;');
    expect(sql).toContain(
      'DROP POLICY IF EXISTS enterprise_audit_logs_insert_policy ON public.enterprise_audit_logs;',
    );
    expect(sql).not.toMatch(/CREATE POLICY[^\n]*enterprise_audit_logs[\s\S]*?FOR INSERT/i);
    expect(sql).toMatch(
      /CREATE OR REPLACE FUNCTION public\.record_enterprise_audit_event[\s\S]*?public\.current_is_manager_from_auth_uid\(p_tenant_id\)/,
    );
  });

  it('should_redact_cpf_phone_email_and_secrets_in_process_audit_log_with_locked_search_path', () => {
    const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.redact_audit_payload(p_data JSONB)');
    expect(sql).toContain("'cpf'");
    expect(sql).toContain("'phone'");
    expect(sql).toContain("'email'");
    expect(sql).toContain("'[REDACTED]'");
    expect(sql).toMatch(
      /CREATE OR REPLACE FUNCTION public\.process_audit_log\(\)[\s\S]*?SET search_path = public, pg_temp/,
    );
    expect(sql).toContain('public.redact_audit_payload(v_old_raw)');
    expect(sql).toContain('public.redact_audit_payload(v_new_raw)');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.process_audit_log() FROM PUBLIC, anon, authenticated;');
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION public.redact_audit_payload(JSONB) FROM PUBLIC, anon, authenticated;',
    );
  });

  it('should_not_log_client_name_or_client_phone_in_waitlist_notifier_or_process_reminders', () => {
    const waitlistSrc = fs.readFileSync(WAITLIST_FN_PATH, 'utf8');
    const remindersSrc = fs.readFileSync(REMINDERS_FN_PATH, 'utf8');

    // Ensure console calls never interpolate raw client_name or raw client_phone values
    const consoleCallsWaitlist = waitlistSrc.match(/console\.(log|info|warn|error)\([\s\S]*?\);/g) ?? [];
    for (const call of consoleCallsWaitlist) {
      expect(call).not.toContain('client_name');
      expect(call).not.toMatch(/phone\s*:\s*candidate\.client_phone/);
    }

    const consoleCallsReminders = remindersSrc.match(/console\.(log|info|warn|error)\([\s\S]*?\);/g) ?? [];
    for (const call of consoleCallsReminders) {
      expect(call).not.toContain('client_name');
      expect(call).not.toMatch(/\$\{reminder\.client_phone/);
    }
  });

  it('should_provide_transactional_staging_negative_test_harness', () => {
    const harness = fs.readFileSync(HARNESS_SQL_PATH, 'utf8');
    expect(harness).toContain('BEGIN;');
    expect(harness).toContain('ROLLBACK;');
    expect(harness).toContain('enterprise_audit_logs');
    expect(harness).toContain('[REDACTED]');
  });
});
