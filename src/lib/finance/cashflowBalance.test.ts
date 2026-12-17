import { describe, it, expect, vi } from 'vitest';
import {
  computePreviousCashflowBalance,
  matchesPaymentOriginFilter,
} from './cashflowBalance';
import { resolveTenantBusinessRules } from './businessRules';
import { TransactionRepository } from '../../../domain/transaction/repository';

describe('cashflowBalance & opening cutoff rules', () => {
  it('should_return_zero_when_no_opening_balance_date_is_configured', () => {
    const result = computePreviousCashflowBalance({
      openingBalanceDate: null,
      openingBalanceAmount: 5000,
      filterStartDate: '2026-12-01',
      paymentOriginFilter: 'all',
      rowsBetweenCutoffAndPeriod: [
        { type: 'income', amount: 115902.03, payment_method: 'pix' },
        { type: 'expense', amount: 9014.65, payment_method: 'Dinheiro' },
      ],
    });

    expect(result).toBe(0);
  });

  it('should_return_zero_when_period_starts_before_opening_balance_date', () => {
    const result = computePreviousCashflowBalance({
      openingBalanceDate: '2026-12-01',
      openingBalanceAmount: 1500,
      filterStartDate: '2026-11-01',
      paymentOriginFilter: 'all',
      rowsBetweenCutoffAndPeriod: [{ type: 'income', amount: 500, payment_method: 'pix' }],
    });

    expect(result).toBe(0);
  });

  it('should_return_opening_balance_plus_net_movements_since_cutoff_date', () => {
    const result = computePreviousCashflowBalance({
      openingBalanceDate: '2026-12-01',
      openingBalanceAmount: 1200.5,
      filterStartDate: '2027-01-01',
      paymentOriginFilter: 'all',
      rowsBetweenCutoffAndPeriod: [
        { type: 'income', amount: 8185, payment_method: 'pix' },
        { type: 'expense', amount: 530, payment_method: 'Dinheiro' },
      ],
    });

    expect(result).toBe(8855.5);
  });

  it('should_filter_previous_movements_by_payment_origin_when_origin_is_selected', () => {
    const rows = [
      { type: 'income', amount: 1000, payment_method: 'pix' },
      { type: 'income', amount: 400, payment_method: 'cash' },
      { type: 'expense', amount: 150, payment_method: 'Dinheiro' },
      { type: 'income', amount: 300, payment_method: 'debit' },
      { type: 'income', amount: 200, payment_method: 'credit' },
    ];

    expect(
      computePreviousCashflowBalance({
        openingBalanceDate: '2026-12-01',
        openingBalanceAmount: 500,
        filterStartDate: '2027-01-01',
        paymentOriginFilter: 'cash',
        rowsBetweenCutoffAndPeriod: rows,
      }),
    ).toBe(250);

    expect(
      computePreviousCashflowBalance({
        openingBalanceDate: '2026-12-01',
        openingBalanceAmount: 500,
        filterStartDate: '2027-01-01',
        paymentOriginFilter: 'pix',
        rowsBetweenCutoffAndPeriod: rows,
      }),
    ).toBe(1000);

    expect(
      computePreviousCashflowBalance({
        openingBalanceDate: '2026-12-01',
        openingBalanceAmount: 500,
        filterStartDate: '2027-01-01',
        paymentOriginFilter: 'cards',
        rowsBetweenCutoffAndPeriod: rows,
      }),
    ).toBe(500);
  });

  it('should_match_payment_origins_case_insensitively', () => {
    expect(matchesPaymentOriginFilter('Dinheiro', 'cash')).toBe(true);
    expect(matchesPaymentOriginFilter('PIX', 'pix')).toBe(true);
    expect(matchesPaymentOriginFilter('Cartão de Crédito', 'cards')).toBe(true);
    expect(matchesPaymentOriginFilter('debit', 'cards')).toBe(true);
    expect(matchesPaymentOriginFilter('pix', 'cash')).toBe(false);
  });

  it('should_sanitize_cashflow_opening_balance_date_and_amount_in_business_rules', () => {
    const valid = resolveTenantBusinessRules({
      cashflow_opening_balance_date: '2026-12-01',
      cashflow_opening_balance_amount: 1234.567,
    });
    expect(valid.cashflow_opening_balance_date).toBe('2026-12-01');
    expect(valid.cashflow_opening_balance_amount).toBe(1234.57);

    const invalidDate = resolveTenantBusinessRules({
      cashflow_opening_balance_date: '2026-02-31',
      cashflow_opening_balance_amount: 999,
    });
    expect(invalidDate.cashflow_opening_balance_date).toBeNull();
    expect(invalidDate.cashflow_opening_balance_amount).toBe(0);
  });

  it('should_apply_fromDate_and_deterministic_ordering_in_listTypeAmountsBefore', async () => {
    const rangeMock = vi.fn().mockResolvedValue({
      data: [{ type: 'income', amount: 100, payment_method: 'pix' }],
      error: null,
    });
    const orderIdMock = vi.fn().mockReturnValue({ range: rangeMock });
    const orderDateMock = vi.fn().mockReturnValue({ order: orderIdMock });
    const eqStatusMock = vi.fn().mockReturnValue({ order: orderDateMock });
    const gteMock = vi.fn().mockReturnValue({ eq: eqStatusMock });
    const ltMock = vi.fn().mockReturnValue({ gte: gteMock });
    const eqTenantMock = vi.fn().mockReturnValue({ lt: ltMock });
    const selectMock = vi.fn().mockReturnValue({ eq: eqTenantMock });
    const fromMock = vi.fn().mockReturnValue({ select: selectMock });

    const repo = new TransactionRepository({ from: fromMock } as any);
    const rows = await repo.listTypeAmountsBefore(
      'tenant-1',
      '2027-01-01T00:00:00.000-03:00',
      'paid',
      '2026-12-01T00:00:00.000-03:00',
    );

    expect(rows).toHaveLength(1);
    expect(gteMock).toHaveBeenCalledWith('date', '2026-12-01T00:00:00.000-03:00');
    expect(orderDateMock).toHaveBeenCalledWith('date', { ascending: true });
    expect(orderIdMock).toHaveBeenCalledWith('id', { ascending: true });
  });
});
