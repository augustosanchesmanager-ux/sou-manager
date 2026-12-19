import { beforeEach, describe, expect, it, vi } from 'vitest';

interface QueryCall {
  table: string;
  ops: Array<{ method: string; args: unknown[] }>;
}

const mockState = vi.hoisted(() => ({
  calls: [] as QueryCall[],
  tableResponder: (_table: string, _ops: QueryCall['ops']) => ({
    data: [] as unknown[],
    error: null as unknown,
  }),
}));

vi.mock('./supabaseClient', () => {
  const createFrom = (table: string) => {
    const ops: QueryCall['ops'] = [];
    const callRecord: QueryCall = { table, ops };
    mockState.calls.push(callRecord);

    const proxy: unknown = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === 'then') {
            return (resolve: (val: unknown) => void) => {
              resolve(mockState.tableResponder(table, ops));
            };
          }
          return (...args: unknown[]) => {
            ops.push({ method: String(prop), args });
            return proxy;
          };
        },
      },
    );
    return proxy;
  };

  const client = {
    from: (table: string) => createFrom(table),
  };

  return {
    supabase: client,
    getClientForTable: () => client,
    getScopedClient: () => client,
  };
});

import { biService, toSaoPauloIsoBoundary } from './biService';
import { dailySummaryService } from './dailySummaryService';
import { computeCanonicalStaffProductivity } from '../src/modules/bi/biAnalyticsHelpers';

describe('Issue #512 — dailySummaryService, biService & canonical BI productivity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.calls = [];
    mockState.tableResponder = () => ({ data: [], error: null });
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
      clear: () => store.clear(),
    });
  });

  it('should_filter_paid_expenses_with_brt_bounds_and_exclude_zero_financial_effect_in_staffClosing', async () => {
    mockState.tableResponder = (table, ops) => {
      if (table === 'staff') {
        return {
          data: [{ id: 'barber-1', name: 'Rubens', role: 'barber', commission_rate: 50 }],
          error: null,
        };
      }
      if (table === 'comandas') {
        const isClosedQuery = ops.some(
          (op) => op.method === 'in' && op.args[0] === 'status',
        );
        if (isClosedQuery) {
          return {
            data: [
              { id: 'c-cash', status: 'paid', total: 100, financial_effect: true, staff_id: 'barber-1' },
              { id: 'c-club', status: 'paid', total: 80, financial_effect: false, staff_id: 'barber-1' },
            ],
            error: null,
          };
        }
      }
      if (table === 'commission_records') {
        return {
          data: [{ staff_id: 'barber-1', commission_value: 45, status: 'active' }],
          error: null,
        };
      }
      return { data: [], error: null };
    };

    const summary = await dailySummaryService.getDailySummary('tenant-1', '2026-12-18', 'Sanchez');

    const expenseQuery = mockState.calls.find(
      (c) =>
        c.table === 'transactions' &&
        c.ops.some((op) => op.method === 'eq' && op.args[0] === 'type' && op.args[1] === 'expense'),
    );
    expect(expenseQuery).toBeDefined();
    expect(expenseQuery?.ops).toContainEqual({ method: 'eq', args: ['status', 'paid'] });
    expect(expenseQuery?.ops).toContainEqual({
      method: 'gte',
      args: ['date', '2026-12-18T00:00:00.000-03:00'],
    });
    expect(expenseQuery?.ops).toContainEqual({
      method: 'lte',
      args: ['date', '2026-12-18T23:59:59.999-03:00'],
    });

    const barberClosing = summary.evening.staffClosing.find((s) => s.staffId === 'barber-1');
    expect(barberClosing?.cashRevenue).toBe(100);
    expect(barberClosing?.commissionAmount).toBe(45);
  });

  it('should_normalize_dates_to_sao_paulo_offset_without_utc_truncation', () => {
    expect(toSaoPauloIsoBoundary('2026-12-18', 'start')).toBe('2026-12-18T00:00:00.000-03:00');
    expect(toSaoPauloIsoBoundary('2026-12-18', 'end')).toBe('2026-12-18T23:59:59.999-03:00');
    expect(toSaoPauloIsoBoundary('2026-12-19T01:30:00.000Z', 'end')).toBe('2026-12-18T22:30:00.000-03:00');
  });

  it('should_paginate_beyond_1000_rows_in_fetchBiTransactions_and_filter_period_in_fetchBiExpenses', async () => {
    mockState.tableResponder = (table, ops) => {
      if (table === 'transactions') {
        const rangeOp = ops.find((op) => op.method === 'range');
        const from = Number(rangeOp?.args[0] ?? 0);
        if (from === 0) {
          return {
            data: Array.from({ length: 1000 }, (_, i) => ({ id: `tx-${i}`, type: 'income', amount: 10, status: 'paid' })),
            error: null,
          };
        }
        return {
          data: Array.from({ length: 250 }, (_, i) => ({ id: `tx-${1000 + i}`, type: 'income', amount: 10, status: 'paid' })),
          error: null,
        };
      }
      return { data: [], error: null };
    };

    const txs = await biService.fetchBiTransactions('tenant-1', '2026-11-18', '2026-12-18');
    expect(txs).toHaveLength(1250);

    mockState.calls = [];
    mockState.tableResponder = () => ({
      data: [{ id: 'exp-1', category: 'Aluguel', amount: 500, status: 'paid' }],
      error: null,
    });

    const expenses = await biService.fetchBiExpenses('tenant-1', '2026-12-01', '2026-12-18');
    expect(expenses).toHaveLength(1);

    const expCall = mockState.calls.find((c) => c.table === 'transactions');
    expect(expCall?.ops).toContainEqual({ method: 'eq', args: ['type', 'expense'] });
    expect(expCall?.ops).toContainEqual({ method: 'eq', args: ['status', 'paid'] });
    expect(expCall?.ops).toContainEqual({ method: 'gte', args: ['date', '2026-12-01T00:00:00.000-03:00'] });
    expect(expCall?.ops).toContainEqual({ method: 'lte', args: ['date', '2026-12-18T23:59:59.999-03:00'] });
  });

  it('should_filter_paid_transactions_and_use_brt_bounds_in_fetchStrategicDashboardRaw', async () => {
    await biService.fetchStrategicDashboardRaw('tenant-1', {
      currentStart: '2026-12-01T00:00:00.000-03:00',
      currentEnd: '2026-12-19T01:30:00.000Z',
      previousStart: '2026-11-01T00:00:00.000-03:00',
      previousEnd: '2026-12-01T00:00:00.000-03:00',
    });

    const txCalls = mockState.calls.filter((c) => c.table === 'transactions');
    expect(txCalls).toHaveLength(2);
    for (const call of txCalls) {
      expect(call.ops).toContainEqual({ method: 'eq', args: ['status', 'paid'] });
    }
    expect(txCalls[0].ops).toContainEqual({
      method: 'lte',
      args: ['date', '2026-12-18T22:30:00.000-03:00'],
    });
  });

  it('should_compute_staff_productivity_and_commissions_from_canonical_records_and_paid_comandas', () => {
    const result = computeCanonicalStaffProductivity({
      staffList: [
        { id: 'barber-1', name: 'Rubens' },
        { id: 'barber-2', name: 'Diego' },
        { id: 'owner-1', name: 'Augusto' },
      ],
      commissionRecords: [
        // Co-executed comanda (split between barber-1 and barber-2) + product discount applied
        { staff_id: 'barber-1', comanda_id: 'cmd-1', gross_value: 80, net_value: 70, commission_value: 35, status: 'active', record_type: 'commission' },
        { staff_id: 'barber-2', comanda_id: 'cmd-1', gross_value: 50, net_value: 50, commission_value: 15, status: 'active', record_type: 'commission' },
        // Reversed / cancelled / reversal entries must be excluded
        { staff_id: 'barber-1', comanda_id: 'cmd-rev', gross_value: 60, net_value: 60, commission_value: 30, status: 'reversed', record_type: 'commission' },
        { staff_id: 'barber-1', comanda_id: 'cmd-rev', gross_value: -60, net_value: -60, commission_value: -30, status: 'active', record_type: 'reversal' },
        { staff_id: 'barber-2', comanda_id: 'cmd-can', gross_value: 40, net_value: 40, commission_value: 20, status: 'cancelled', record_type: 'commission' },
      ],
      paidComandas: [
        { id: 'cmd-1', staff_id: 'barber-1', total: 120, status: 'paid', financial_effect: true },
        // Owner comanda without commission_records counts revenue with 0 commission
        { id: 'cmd-owner', staff_id: 'owner-1', total: 90, status: 'paid', financial_effect: true },
        // Club comanda without financial effect and without commission_record must not inflate cash revenue
        { id: 'cmd-club', staff_id: 'barber-2', total: 75, status: 'paid', financial_effect: false },
      ],
    });

    expect(result.totalCommissions).toBe(50);

    const rubens = result.staffDetails.find((s) => s.staffId === 'barber-1');
    expect(rubens).toMatchObject({
      appointmentsCount: 1,
      totalGrossRevenue: 70,
      totalCommission: 35,
      netShopMargin: 35,
    });

    const diego = result.staffDetails.find((s) => s.staffId === 'barber-2');
    expect(diego).toMatchObject({
      appointmentsCount: 1,
      totalGrossRevenue: 50,
      totalCommission: 15,
      netShopMargin: 35,
    });

    const owner = result.staffDetails.find((s) => s.staffId === 'owner-1');
    expect(owner).toMatchObject({
      appointmentsCount: 1,
      totalGrossRevenue: 90,
      totalCommission: 0,
      netShopMargin: 90,
    });
  });
});
