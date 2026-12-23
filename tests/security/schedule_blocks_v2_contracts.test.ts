import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scheduleBlocksApi } from '../../services/scheduleBlocksApi';
import { supabase } from '../../services/supabaseClient';

vi.mock('../../services/supabaseClient', () => ({
  supabase: {
    from: vi.fn(),
    rpc: vi.fn(),
  },
  getScopedClient: vi.fn(),
}));

const MIGRATION_PATH = resolve(
  process.cwd(),
  'supabase/migrations/20261219123000_schedule_blocks_v2_approvals_recurrence.sql',
);
const sql = readFileSync(MIGRATION_PATH, 'utf-8');

describe('Schedule Blocks v2 Contracts & Tenant Security', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should_enforce_rls_and_approved_recurrence_checks_in_v2_migration', () => {
    expect(sql).not.toMatch(/DISABLE\s+ROW\s+LEVEL\s+SECURITY/i);
    expect(sql).not.toMatch(/FROM\s+auth\.users/i);
    expect(sql).toContain('CREATE POLICY tenant_isolation_schedule_blocks');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.schedule_block_applies_to_date');
    expect(sql).toContain("COALESCE(p_block.approval_status, 'approved') <> 'approved'");
    expect(sql).toContain('public.schedule_block_applies_to_date(sb, v_date)');
    expect(sql).toContain('public.schedule_block_applies_to_date(sb, v_target_day)');
    expect(sql).toContain('pg_advisory_xact_lock');
    expect(sql).toContain('REVOKE EXECUTE ON FUNCTION public.get_public_available_slots');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.create_public_booking');
  });

  it('should_require_and_filter_by_tenant_id_on_approval_and_conflict_resolution_mutations', async () => {
    const eqMock = vi.fn();
    const singleMock = vi.fn().mockResolvedValue({
      data: {
        id: 'blk-1',
        tenant_id: 'tenant-1',
        professional_id: 's1',
        block_type: 'full_day',
        start_date: '2026-12-20',
        end_date: '2026-12-20',
        reason: 'Folga',
        recurrence_type: 'none',
        existing_appointments_action: 'review',
        status: 'active',
        created_at: '',
        updated_at: '',
      },
      error: null,
    });
    const chain: Record<string, unknown> = {
      eq: eqMock,
      select: vi.fn(() => ({ single: singleMock })),
    };
    eqMock.mockReturnValue(chain);

    (supabase.from as ReturnType<typeof vi.fn>).mockReturnValue({
      update: vi.fn(() => chain),
    });

    await scheduleBlocksApi.approveRequest('tenant-1', 'blk-1', 'mgr-1', 'review');
    await scheduleBlocksApi.rejectRequest('tenant-1', 'blk-1', 'mgr-1', 'Equipe reduzida');
    await scheduleBlocksApi.resolveConflictAppointment('tenant-1', 'blk-1', 'apt-1', []);

    const tenantCalls = eqMock.mock.calls.filter(
      ([column, value]) => column === 'tenant_id' && value === 'tenant-1',
    );
    expect(tenantCalls).toHaveLength(3);

    await expect(scheduleBlocksApi.approveRequest('', 'blk-1', 'mgr-1')).rejects.toThrow(/tenantId/);
    await expect(scheduleBlocksApi.rejectRequest('', 'blk-1', 'mgr-1')).rejects.toThrow(/tenantId/);
    await expect(scheduleBlocksApi.resolveConflictAppointment('', 'blk-1', 'apt-1')).rejects.toThrow(/tenantId/);
  });
});
