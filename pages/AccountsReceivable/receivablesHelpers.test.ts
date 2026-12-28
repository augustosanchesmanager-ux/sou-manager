import { describe, it, expect } from 'vitest';
import {
  CLIENT_FALLBACK_LABEL,
  createFiadoOutboxData,
  extractClientNameFromTransactionDescription,
  getAppointmentStartTime,
  getClientData,
  getDaysOverdue,
  isOpenOrOverdueComandaStatus,
  isSettleableComandaEntry,
  matchesAgingFilter,
  normalizePaymentMethod,
  computeClubReceivablesSummary,
} from './receivablesHelpers';

describe('pages/AccountsReceivable/receivablesHelpers (UXQ-007 #397)', () => {
  it('should_extract_appointment_start_time_from_object_or_array', () => {
    expect(getAppointmentStartTime({ start_time: '2026-11-25T12:00:00Z' })).toBe('2026-11-25T12:00:00Z');
    expect(getAppointmentStartTime([{ start_time: '2026-11-25T14:00:00Z' }])).toBe('2026-11-25T14:00:00Z');
    expect(getAppointmentStartTime(null)).toBeNull();
  });

  it('should_normalize_payment_methods_consistently', () => {
    expect(normalizePaymentMethod('Dinheiro')).toBe('cash');
    expect(normalizePaymentMethod('Cartao Credito')).toBe('credit');
    expect(normalizePaymentMethod('Debito')).toBe('debit');
    expect(normalizePaymentMethod('PIX')).toBe('pix');
    expect(normalizePaymentMethod('')).toBe('pix');
  });

  it('should_extract_client_data_and_description_fallback', () => {
    expect(getClientData([{ name: 'João', phone: '11999999999' }])).toEqual({ name: 'João', phone: '11999999999' });
    expect(getClientData(null)).toEqual({ name: CLIENT_FALLBACK_LABEL, phone: null });
    expect(extractClientNameFromTransactionDescription('Baixa Fiado | Cliente: Carlos Silva (PIX)')).toBe('Carlos Silva');
    expect(extractClientNameFromTransactionDescription('Sem nome')).toBe(CLIENT_FALLBACK_LABEL);
  });

  it('should_build_fiado_outbox_payload_with_idempotency_key', () => {
    const outbox = createFiadoOutboxData('t1', 'cmd-1', 'c1', 's1', 80, 'pix', 'manual');
    expect(outbox.eventType).toBe('CheckoutCompleted');
    expect(outbox.payload.operationType).toBe('create_commission_record');
    expect(outbox.payload.idempotencyKey).toContain('cmd-1');
  });

  it('should_compute_days_overdue_safely_for_valid_and_invalid_dates', () => {
    const today = '2026-11-26';
    expect(getDaysOverdue('2026-11-26T15:00:00Z', today)).toBe(0);
    expect(getDaysOverdue('2026-11-23', today)).toBe(3);
    expect(getDaysOverdue('2026-10-20', today)).toBe(37);
    expect(getDaysOverdue('2026-11-30', today)).toBe(-4);
    expect(getDaysOverdue(null, today)).toBe(0);
    expect(getDaysOverdue('invalid-date', today)).toBe(0);
  });

  it('should_filter_aging_buckets_without_throwing', () => {
    const today = '2026-11-26';
    expect(matchesAgingFilter('2026-11-26', 'all', today)).toBe(true);
    expect(matchesAgingFilter('2026-11-26', '1_7', today)).toBe(false);
    expect(matchesAgingFilter('2026-11-21', '1_7', today)).toBe(true);
    expect(matchesAgingFilter('2026-11-10', '1_7', today)).toBe(false);
    expect(matchesAgingFilter('2026-11-10', '8_30', today)).toBe(true);
    expect(matchesAgingFilter('2026-10-20', '8_30', today)).toBe(false);
    expect(matchesAgingFilter('2026-10-20', '30_plus', today)).toBe(true);
    expect(matchesAgingFilter(null, '30_plus', today)).toBe(false);
  });

  it('should_treat_open_and_overdue_statuses_as_eligible_comanda_statuses', () => {
    expect(isOpenOrOverdueComandaStatus('open')).toBe(true);
    expect(isOpenOrOverdueComandaStatus('overdue')).toBe(true);
    expect(isOpenOrOverdueComandaStatus('settled')).toBe(false);
    expect(isOpenOrOverdueComandaStatus('paid')).toBe(false);
    expect(isOpenOrOverdueComandaStatus('cancelled')).toBe(false);
    expect(isOpenOrOverdueComandaStatus('reversed')).toBe(false);
    expect(isOpenOrOverdueComandaStatus(null)).toBe(false);
  });

  it('should_allow_settling_open_and_overdue_comanda_entries_only', () => {
    expect(isSettleableComandaEntry({ source: 'comanda', status: 'open' })).toBe(true);
    expect(isSettleableComandaEntry({ source: 'comanda', status: 'overdue' })).toBe(true);
    expect(isSettleableComandaEntry({ source: 'comanda', status: 'settled' })).toBe(false);
    expect(isSettleableComandaEntry({ source: 'comanda', status: 'reversed' })).toBe(false);
    expect(isSettleableComandaEntry({ source: 'clube', status: 'overdue' })).toBe(false);
    expect(isSettleableComandaEntry({ source: 'recibo', status: 'pending' })).toBe(false);
  });

  it('should_count_overdue_club_receivables_when_due_date_is_past_even_if_status_is_pending', () => {
    const summary = computeClubReceivablesSummary(
      [
        { status: 'pending', amount: 100, due_date: '2026-12-26', transaction_id: null },
        { status: 'pending', amount: 50, due_date: '2027-01-10', transaction_id: null },
        { status: 'paid', amount: 100, due_date: '2026-12-20', transaction_id: 'tx-1' },
        { status: 'refunded', amount: 100, due_date: '2026-12-22', transaction_id: null },
      ],
      '2026-12-28',
    );

    expect(summary).toEqual({
      count: 2,
      total: 150,
      overdueCount: 1,
      overdueTotal: 100,
    });
  });
});
