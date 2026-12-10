import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createClientRepository } from '../../domain/client/repository';

const ROOT = process.cwd();

describe('Frente I — Escala (Paginação >1000) & Segurança SQL', () => {
  it('should_paginate_clients_in_1000_row_chunks_via_range', async () => {
    const page1 = Array.from({ length: 1000 }, (_, i) => ({
      id: `c-${i}`,
      tenant_id: 't-1',
      name: `Cliente ${i}`,
    }));
    const page2 = [{ id: 'c-1000', tenant_id: 't-1', name: 'Cliente 1000' }];

    const rangeMock = vi
      .fn()
      .mockResolvedValueOnce({ data: page1, error: null })
      .mockResolvedValueOnce({ data: page2, error: null });

    const fakeDb = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        order: vi.fn(() => ({ range: rangeMock })),
      })),
    };

    const repo = createClientRepository(fakeDb as any);
    const result = await repo.list('t-1');

    expect(result).toHaveLength(1001);
    expect(rangeMock).toHaveBeenCalledTimes(2);
    expect(rangeMock).toHaveBeenNthCalledWith(1, 0, 999);
    expect(rangeMock).toHaveBeenNthCalledWith(2, 1000, 1999);
  });

  it('should_use_fetchAllPages_in_reportsDataService_and_smartReturnService', () => {
    const reportsSrc = fs.readFileSync(
      path.join(ROOT, 'src/modules/reports/reportsDataService.ts'),
      'utf8',
    );
    expect(reportsSrc).toContain('async function fetchAllPages<T>(');
    expect(reportsSrc).toContain('fetchAllPages<RawComandaQueryRow>');
    expect(reportsSrc).toContain('fetchAllPages<RawAppointmentQueryRow>');
    expect(reportsSrc).toContain('fetchAllPages<RawProductQueryRow>');

    const srSrc = fs.readFileSync(
      path.join(ROOT, 'src/modules/smartReturn/smartReturnService.ts'),
      'utf8',
    );
    expect(srSrc).toContain('const fetchAllSmartReturnPages = async');
  });

  it('should_validate_appointment_and_client_tenant_in_submit_public_review_and_secure_receive_purchase_order', () => {
    const migSrc = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/20261210004000_harden_public_review_and_receive_purchase_order.sql'),
      'utf8',
    );
    expect(migSrc).toContain("RAISE EXCEPTION 'appointment_not_found'");
    expect(migSrc).toContain("RAISE EXCEPTION 'client_not_found'");
    expect(migSrc).toContain('CREATE OR REPLACE FUNCTION public.receive_purchase_order(p_order_id uuid)');
    expect(migSrc).toContain('FOR UPDATE;');
    expect(migSrc).toContain("RAISE EXCEPTION 'forbidden_tenant_mismatch'");
    expect(migSrc).toContain("RAISE EXCEPTION 'forbidden_manager_required'");
    expect(migSrc).toContain('REVOKE ALL ON FUNCTION public.receive_purchase_order(uuid) FROM PUBLIC, anon;');
  });
});
