import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const MIGRATION_PATH = path.resolve(
  process.cwd(),
  'supabase/migrations/20261129044000_public_booking_shorter_slots_hint.sql',
);

describe('Public Booking — Shorter Slots Hint RPC Contract (Path B)', () => {
  const sql = fs.readFileSync(MIGRATION_PATH, 'utf-8');

  it('should_preserve_security_definer_search_path_and_grants', () => {
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.get_public_available_slots(');
    expect(sql).toContain('SECURITY DEFINER');
    expect(sql).toContain("SET search_path = 'public', 'extensions'");
    expect(sql).toContain(
      'REVOKE EXECUTE ON FUNCTION public.get_public_available_slots(TEXT, UUID, UUID[], DATE) FROM PUBLIC;',
    );
    expect(sql).toContain(
      'GRANT EXECUTE ON FUNCTION public.get_public_available_slots(TEXT, UUID, UUID[], DATE) TO anon, authenticated;',
    );
  });

  it('should_return_has_shorter_slots_boolean_in_all_jsonb_returns', () => {
    const returns = sql.match(/RETURN jsonb_build_object\([\s\S]*?\);/g) || [];
    expect(returns.length).toBeGreaterThanOrEqual(5);
    for (const ret of returns) {
      expect(ret).toContain("'has_shorter_slots'");
    }
  });

  it('should_only_scan_shorter_services_when_primary_slots_are_empty_and_exit_early', () => {
    expect(sql).toContain('IF jsonb_array_length(v_result) = 0 THEN');
    expect(sql).toContain('AND s.duration < v_total_duration');
    expect(sql).toContain('v_has_shorter_slots := true;');
    expect(sql).toContain('EXIT shorter_staff_loop;');
  });

  it('should_enforce_tenant_isolation_and_collision_checks_in_shorter_slot_check', () => {
    const shorterSection = sql.split('IF jsonb_array_length(v_result) = 0 THEN')[1] || '';
    expect(shorterSection).toContain('WHERE s.tenant_id = v_tenant_id');
    expect(shorterSection).toContain('FROM public.appointments a');
    expect(shorterSection).toContain('FROM public.schedule_blocks sb');
    expect(shorterSection).toContain('v_shorter_blocked_duration < v_blocked_duration');
  });
});
