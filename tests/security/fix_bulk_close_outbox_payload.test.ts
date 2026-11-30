import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const MIGRATION_PATH = path.resolve(
  process.cwd(),
  'supabase/migrations/20261129204000_fix_bulk_close_outbox_payload.sql',
);

describe('BulkCloseComandasWithCredits — Outbox Payload Contract', () => {
  const sql = fs.readFileSync(MIGRATION_PATH, 'utf-8');

  it('should_preserve_security_definer_search_path_and_grants_when_redefining_rpc', () => {
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.bulk_close_comandas_with_credits(');
    expect(sql).toContain('SECURITY DEFINER');
    expect(sql).toContain('SET search_path = public');
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION public.bulk_close_comandas_with_credits(UUID[], UUID, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon, service_role;',
    );
    expect(sql).toContain(
      'GRANT EXECUTE ON FUNCTION public.bulk_close_comandas_with_credits(UUID[], UUID, TEXT, TEXT, BOOLEAN) TO authenticated;',
    );
  });

  it('should_build_flat_outbox_payload_without_double_wrapping_when_enqueuing_commission', () => {
    const payloadMatch = sql.match(/v_outbox_payload\s*:=\s*jsonb_build_object\(([\s\S]*?)\);\s*\n\s*v_outbox_metadata/);
    expect(payloadMatch).not.toBeNull();
    const payloadBlock = payloadMatch?.[1] ?? '';

    expect(payloadBlock).toContain("'operationType', 'create_commission_record'");
    expect(payloadBlock).toContain("'operationData'");
    expect(payloadBlock).toContain("'sourceEvent', 'CheckoutCompleted'");
    expect(payloadBlock).toContain("'idempotencyKey', v_event_id || '_create_commission_record'");

    expect(payloadBlock).not.toContain("'eventId'");
    expect(payloadBlock).not.toContain("'eventType'");
    expect(payloadBlock).not.toContain("'payload'");
    expect(payloadBlock).not.toContain("'metadata'");
  });

  it('should_preserve_dependent_club_credit_and_tenant_isolation_guards_when_closing_comandas', () => {
    expect(sql).toContain('cl.parent_client_id');
    expect(sql).toContain('Tenant não autorizado');
    expect(sql).toContain('Uma ou mais comandas não pertencem ao seu tenant');
    expect(sql).toContain('SELECT public.finance_settle_comanda_and_enqueue(');
  });
});
