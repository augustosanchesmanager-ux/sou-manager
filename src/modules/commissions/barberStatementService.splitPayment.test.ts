import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = vi.hoisted(() => ({
  comandas: [] as unknown[],
  comanda_items: [] as unknown[],
  comanda_payments: [] as unknown[],
  commission_records: [] as unknown[],
  staffPolicy: 'split' as 'gross' | 'split' | 'deducted',
}));

vi.mock('../../../domain/paymentTerminal/cardFeeRepository', () => ({
  cardFeeRepository: {
    getStaffPolicy: vi.fn().mockImplementation(async () => mockState.staffPolicy),
  },
}));

vi.mock('../../../services/supabaseClient', () => {
  const createChain = (table: string) => {
    const proxy: unknown = new Proxy(
      {},
      {
        get(_t, prop) {
          if (prop === 'then') {
            return (resolve: (val: unknown) => void) => {
              const data = (mockState as Record<string, unknown>)[table] ?? [];
              resolve({ data, error: null });
            };
          }
          return () => proxy;
        },
      },
    );
    return proxy;
  };

  return {
    supabase: {
      from: (table: string) => createChain(table),
    },
  };
});

import {
  fetchBarberStatementData,
  resolveSplitPaymentCardFeeInput,
} from './barberStatementService';

describe('Issue #513 (Part 1) — Split Payment card fee allocation in barberStatementService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.staffPolicy = 'split';
    mockState.comandas = [];
    mockState.comanda_items = [];
    mockState.comanda_payments = [];
    mockState.commission_records = [];
  });

  it('should_weight_card_fee_proportionally_across_split_payment_rows', () => {
    const pixPlusCredit = resolveSplitPaymentCardFeeInput(
      [
        { comanda_id: 'c1', payment_method: 'PIX', amount: 50 },
        { comanda_id: 'c1', payment_method: 'Crédito', amount: 50 },
      ],
      true,
    );
    expect(pixPlusCredit.paymentMethod).toBe('PIX + Crédito');
    expect(pixPlusCredit.feePercentage).toBe(1.445);

    const creditPlusDebit = resolveSplitPaymentCardFeeInput(
      [
        { comanda_id: 'c2', payment_method: 'credit', amount: 60 },
        { comanda_id: 'c2', payment_method: 'debit', amount: 40 },
      ],
      true,
    );
    expect(creditPlusDebit.paymentMethod).toBe('credit + debit');
    expect(creditPlusDebit.feePercentage).toBe(2.234);
  });

  it('should_not_overwrite_prior_payments_when_fetching_statement_for_split_paid_comanda', async () => {
    mockState.comandas = [
      {
        id: 'cmd-split-1',
        client_id: 'cli-1',
        staff_id: 'barber-1',
        status: 'paid',
        total: 100,
        created_at: '2026-12-18T14:00:00.000-03:00',
        clients: { name: 'Joao Silva' },
      },
    ];
    mockState.comanda_items = [
      {
        id: 'item-1',
        comanda_id: 'cmd-split-1',
        service_id: 'svc-1',
        unit_price: 100,
        quantity: 1,
        staff_id: 'barber-1',
        services: { name: 'Corte + Barba' },
      },
    ];
    mockState.commission_records = [
      {
        id: 'cr-1',
        comanda_id: 'cmd-split-1',
        comanda_item_id: 'item-1',
        staff_id: 'barber-1',
        gross_value: 100,
        net_value: 100,
        commission_value: 50,
        status: 'active',
        record_type: 'commission',
      },
    ];
    // Payment 1 is Credit (50), Payment 2 is PIX (50) -> previously PIX overwrote Credit to 0% fee!
    mockState.comanda_payments = [
      { id: 'p1', comanda_id: 'cmd-split-1', payment_method: 'Crédito', amount: 50 },
      { id: 'p2', comanda_id: 'cmd-split-1', payment_method: 'PIX', amount: 50 },
    ];

    const items = await fetchBarberStatementData({
      tenantId: 'tenant-1',
      staffId: 'barber-1',
      startDate: '2026-12-18',
      endDate: '2026-12-18',
      commissionPercentage: 50,
      productCommissionPercentage: 10,
    });

    expect(items).toHaveLength(1);
    // 50% of gross (50) paid on Credit (2.89%) => 1.45 card fee; barber pays 50% split => 0.73 deduction
    expect(items[0].paymentMethod).toBe('Crédito + PIX');
    expect(items[0].cardFeePercentage).toBe(1.445);
    expect(items[0].cardFeeAmount).toBe(1.45);
    expect(items[0].barberFeeDeduction).toBe(0.73);
    expect(items[0].netCommissionValue).toBe(49.27);
  });
});
