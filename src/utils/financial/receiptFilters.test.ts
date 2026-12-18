import { describe, expect, it } from 'vitest';
import {
  getDefaultReceiptsPeriod,
  getSaoPauloMonthBounds,
  mapTransactionStatusToReceiptStatus,
} from './receiptFilters';

describe('Issue #514 — receiptFilters & AccountsReceivable BRT bounds', () => {
  it('should_map_cancelled_and_recurring_statuses_without_falling_back_to_pago', () => {
    expect(mapTransactionStatusToReceiptStatus('paid')).toBe('Pago');
    expect(mapTransactionStatusToReceiptStatus('Pago')).toBe('Pago');
    expect(mapTransactionStatusToReceiptStatus('completed')).toBe('Pago');
    expect(mapTransactionStatusToReceiptStatus('settled')).toBe('Pago');

    expect(mapTransactionStatusToReceiptStatus('cancelled')).toBe('Cancelado');
    expect(mapTransactionStatusToReceiptStatus('canceled')).toBe('Cancelado');
    expect(mapTransactionStatusToReceiptStatus('Cancelado')).toBe('Cancelado');
    expect(mapTransactionStatusToReceiptStatus('reversed')).toBe('Cancelado');

    expect(mapTransactionStatusToReceiptStatus('recurring')).toBe('Recorrente');
    expect(mapTransactionStatusToReceiptStatus('Recorrente')).toBe('Recorrente');

    expect(mapTransactionStatusToReceiptStatus('pending')).toBe('Pendente');
    expect(mapTransactionStatusToReceiptStatus('unknown_status')).toBe('Pendente');
  });

  it('should_build_monthly_bounds_with_explicit_sao_paulo_offset_and_last_day', () => {
    const dec = getSaoPauloMonthBounds('2026-12');
    expect(dec.dateFrom).toBe('2026-12-01T00:00:00.000-03:00');
    expect(dec.dateTo).toBe('2026-12-31T23:59:59.999-03:00');
    expect(dec.startMs).toBe(new Date('2026-12-01T00:00:00.000-03:00').getTime());
    expect(dec.endMs).toBe(new Date('2026-12-31T23:59:59.999-03:00').getTime());

    const febLeap = getSaoPauloMonthBounds('2024-02');
    expect(febLeap.dateTo).toBe('2024-02-29T23:59:59.999-03:00');

    const febNonLeap = getSaoPauloMonthBounds('2026-02');
    expect(febNonLeap.dateTo).toBe('2026-02-28T23:59:59.999-03:00');
  });

  it('should_compute_default_receipts_period_in_brt_even_across_utc_midnight', () => {
    const lateNightBrt = new Date('2026-12-18T22:30:00-03:00');
    expect(getDefaultReceiptsPeriod(lateNightBrt)).toEqual({
      start: '2026-12-01',
      end: '2026-12-18',
    });
  });
});
