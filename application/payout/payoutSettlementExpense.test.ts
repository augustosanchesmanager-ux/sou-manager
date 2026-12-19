import { describe, expect, it, vi } from 'vitest';
import { PayoutService } from './payoutService';
import { PayoutRepository } from '../../domain/payout/payoutRepository';
import type { BarberPayoutSettlement } from '../../domain/payout/types';

const makeSettlement = (
  status: BarberPayoutSettlement['status'],
  overrides: Partial<BarberPayoutSettlement> = {},
): BarberPayoutSettlement => ({
  id: '11111111-1111-4111-8111-111111111111',
  tenantId: 'tenant-sanchez',
  staffId: 'staff-1',
  periodStart: '2026-12-08',
  periodEnd: '2026-12-14',
  grossCommission: 500,
  advancesDeducted: 100,
  bonusesAdded: 0,
  netPayout: 400,
  status,
  paidAt: null,
  paymentMethod: null,
  cancelReason: null,
  createdAt: '2026-12-15T10:00:00Z',
  ...overrides,
});

describe('Issue #513 (Part 2) — Payroll markSettlementAsPaid cashbox mirroring', () => {
  it('should_mirror_paid_expense_in_transactions_when_netPayout_is_positive', async () => {
    const approved = makeSettlement('approved', { netPayout: 400 });
    const paid = makeSettlement('paid', {
      netPayout: 400,
      paidAt: '2026-12-18T15:00:00.000Z',
      paymentMethod: 'PIX',
    });

    const repo = {
      getSettlementById: vi.fn().mockResolvedValue(approved),
      updateSettlementStatus: vi.fn().mockResolvedValue(paid),
      recordSettlementExpense: vi.fn().mockResolvedValue({ transactionId: 'tx-1', idempotent: false }),
    };

    const service = new PayoutService(repo as never);
    await service.markSettlementAsPaid('tenant-sanchez', approved.id, {
      paymentMethod: 'PIX',
      paidAt: '2026-12-18T15:00:00.000Z',
      staffName: 'Rubens Sanchez',
    });

    expect(repo.recordSettlementExpense).toHaveBeenCalledWith({
      tenantId: 'tenant-sanchez',
      settlementId: approved.id,
      staffId: 'staff-1',
      staffName: 'Rubens Sanchez',
      periodStart: '2026-12-08',
      periodEnd: '2026-12-14',
      amount: 400,
      paymentMethod: 'PIX',
      paidAt: '2026-12-18T15:00:00.000Z',
    });
  });

  it('should_skip_transaction_mirroring_when_netPayout_is_zero', async () => {
    const approved = makeSettlement('approved', { netPayout: 0, advancesDeducted: 500 });
    const paid = makeSettlement('paid', { netPayout: 0, advancesDeducted: 500 });

    const repo = {
      getSettlementById: vi.fn().mockResolvedValue(approved),
      updateSettlementStatus: vi.fn().mockResolvedValue(paid),
      recordSettlementExpense: vi.fn(),
    };

    const service = new PayoutService(repo as never);
    await service.markSettlementAsPaid('tenant-sanchez', approved.id, {
      paymentMethod: 'PIX',
    });

    expect(repo.recordSettlementExpense).not.toHaveBeenCalled();
  });

  it('should_be_idempotent_when_transaction_for_settlement_already_exists_in_PayoutRepository', async () => {
    const maybeSingleMock = vi.fn().mockResolvedValue({
      data: { id: 'existing-tx-1' },
      error: null,
    });
    const insertMock = vi.fn();

    const mockDb = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: maybeSingleMock,
            })),
          })),
        })),
        insert: insertMock,
      })),
    };

    const repo = new PayoutRepository(mockDb as never);
    const res = await repo.recordSettlementExpense({
      tenantId: 'tenant-sanchez',
      settlementId: '11111111-1111-4111-8111-111111111111',
      staffId: 'staff-1',
      staffName: 'Rubens Sanchez',
      periodStart: '2026-12-08',
      periodEnd: '2026-12-14',
      amount: 400,
      paymentMethod: 'PIX',
      paidAt: '2026-12-18T15:00:00.000Z',
    });

    expect(res).toEqual({ transactionId: 'existing-tx-1', idempotent: true });
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('should_insert_paid_expense_with_repasse_category_and_idempotency_key', async () => {
    const insertedPayloads: Record<string, unknown>[] = [];
    const lookupMaybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
    const insertSingle = vi.fn().mockResolvedValue({ data: { id: 'tx-new' }, error: null });

    const mockDb = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: lookupMaybeSingle,
            })),
          })),
        })),
        insert: vi.fn((payload: Record<string, unknown>) => {
          insertedPayloads.push(payload);
          return {
            select: vi.fn(() => ({
              single: insertSingle,
            })),
          };
        }),
      })),
    };

    const repo = new PayoutRepository(mockDb as never);
    const res = await repo.recordSettlementExpense({
      tenantId: 'tenant-sanchez',
      settlementId: '11111111-1111-4111-8111-111111111111',
      staffId: 'staff-1',
      staffName: 'Rubens Sanchez',
      periodStart: '2026-12-08',
      periodEnd: '2026-12-14',
      amount: 400,
      paymentMethod: 'PIX',
      paidAt: '2026-12-18T15:00:00.000Z',
    });

    expect(res).toEqual({ transactionId: 'tx-new', idempotent: false });
    expect(insertedPayloads[0]).toMatchObject({
      tenant_id: 'tenant-sanchez',
      type: 'expense',
      category: 'repasse_comissao',
      amount: 400,
      payment_method: 'PIX',
      date: '2026-12-18T15:00:00.000Z',
      source_type: 'barber_payout_settlement',
      source_id: '11111111-1111-4111-8111-111111111111',
      idempotency_key: 'payout-settlement:11111111-1111-4111-8111-111111111111',
      status: 'paid',
    });
  });

  it('should_treat_postgres_23505_unique_violation_as_idempotent_success', async () => {
    const mockDb = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
            })),
          })),
        })),
        insert: vi.fn(() => ({
          select: vi.fn(() => ({
            single: vi.fn().mockResolvedValue({
              data: null,
              error: { code: '23505', message: 'duplicate key value violates unique constraint' },
            }),
          })),
        })),
      })),
    };

    const repo = new PayoutRepository(mockDb as never);
    const res = await repo.recordSettlementExpense({
      tenantId: 'tenant-sanchez',
      settlementId: '11111111-1111-4111-8111-111111111111',
      staffId: 'staff-1',
      staffName: 'Rubens Sanchez',
      periodStart: '2026-12-08',
      periodEnd: '2026-12-14',
      amount: 400,
      paymentMethod: 'PIX',
      paidAt: '2026-12-18T15:00:00.000Z',
    });

    expect(res).toEqual({ transactionId: null, idempotent: true });
  });
});
