import { describe, it, expect } from 'vitest';
import {
  computePaymentFeeSnapshot,
  parseLocalizedPercent,
  parseSettlementDays,
  resolvePaymentTerms,
} from './paymentTerms';

describe('domain/paymentTerminal/paymentTerms', () => {
  describe('parseLocalizedPercent', () => {
    it('should_parse_comma_and_dot_decimals_cleanly', () => {
      expect(parseLocalizedPercent('3,05')).toEqual({ value: 3.05, valid: true });
      expect(parseLocalizedPercent('1.25')).toEqual({ value: 1.25, valid: true });
      expect(parseLocalizedPercent(' 2,5% ')).toEqual({ value: 2.5, valid: true });
      expect(parseLocalizedPercent('')).toEqual({ value: 0, valid: true });
    });

    it('should_reject_negative_nan_and_over_100_percent', () => {
      expect(parseLocalizedPercent('-1,5').valid).toBe(false);
      expect(parseLocalizedPercent('abc').valid).toBe(false);
      expect(parseLocalizedPercent('105').valid).toBe(false);
      expect(parseLocalizedPercent(Number.NaN).valid).toBe(false);
    });
  });

  describe('parseSettlementDays', () => {
    it('should_parse_valid_non_negative_integers_and_d_plus_prefix', () => {
      expect(parseSettlementDays('0')).toEqual({ value: 0, valid: true });
      expect(parseSettlementDays('1')).toEqual({ value: 1, valid: true });
      expect(parseSettlementDays('D+30')).toEqual({ value: 30, valid: true });
      expect(parseSettlementDays(14)).toEqual({ value: 14, valid: true });
    });

    it('should_reject_negative_decimal_or_above_365', () => {
      expect(parseSettlementDays('-1').valid).toBe(false);
      expect(parseSettlementDays('1.5').valid).toBe(false);
      expect(parseSettlementDays('400').valid).toBe(false);
      expect(parseSettlementDays('xyz').valid).toBe(false);
    });
  });

  describe('resolvePaymentTerms', () => {
    it('should_resolve_configured_rates_for_all_methods_including_pix_and_payment_link', () => {
      const machine = {
        rates: [
          { id: '1', tenant_id: 't1', terminal_id: 'm1', method: 'debit' as const, installments_min: 1, installments_max: 1, rate_percentage: 1.25, fixed_fee: 0, settlement_days: 2 },
          { id: '2', tenant_id: 't1', terminal_id: 'm1', method: 'credit_sight' as const, installments_min: 1, installments_max: 1, rate_percentage: 2.89, fixed_fee: 0, settlement_days: 14 },
          { id: '3', tenant_id: 't1', terminal_id: 'm1', method: 'credit_installment' as const, installments_min: 2, installments_max: 12, rate_percentage: 4.49, fixed_fee: 0, settlement_days: 30 },
          { id: '4', tenant_id: 't1', terminal_id: 'm1', method: 'pix' as const, installments_min: 1, installments_max: 1, rate_percentage: 0.99, fixed_fee: 0, settlement_days: 0 },
          { id: '5', tenant_id: 't1', terminal_id: 'm1', method: 'payment_link' as const, installments_min: 1, installments_max: 1, rate_percentage: 3.5, fixed_fee: 0, settlement_days: 15 },
        ],
      };

      expect(resolvePaymentTerms(machine, 'debit')).toMatchObject({ feePercent: 1.25, settlementDays: 2, fromLegacyFallback: false });
      expect(resolvePaymentTerms(machine, 'credit_sight')).toMatchObject({ feePercent: 2.89, settlementDays: 14, fromLegacyFallback: false });
      expect(resolvePaymentTerms(machine, 'credit_installment')).toMatchObject({ feePercent: 4.49, settlementDays: 30, fromLegacyFallback: false });
      expect(resolvePaymentTerms(machine, 'pix')).toMatchObject({ feePercent: 0.99, settlementDays: 0, fromLegacyFallback: false });
      expect(resolvePaymentTerms(machine, 'payment_link')).toMatchObject({ feePercent: 3.5, settlementDays: 15, fromLegacyFallback: false });
    });

    it('should_fallback_safely_for_legacy_machine_without_pix_or_link_rows', () => {
      const legacyMachine = {
        rates: [
          { id: '1', tenant_id: 't1', terminal_id: 'm1', method: 'debit' as const, installments_min: 1, installments_max: 1, rate_percentage: 1.5, fixed_fee: 0, settlement_days: 1 },
        ],
      };

      expect(resolvePaymentTerms(legacyMachine, 'pix')).toEqual({
        method: 'pix',
        feePercent: 0,
        fixedFee: 0,
        settlementDays: 0,
        fromLegacyFallback: true,
      });
      expect(resolvePaymentTerms(legacyMachine, 'payment_link')).toEqual({
        method: 'payment_link',
        feePercent: 0,
        fixedFee: 0,
        settlementDays: 30,
        fromLegacyFallback: true,
      });
    });
  });

  describe('computePaymentFeeSnapshot', () => {
    it('should_compute_cents_and_settlement_date_in_sao_paulo_timezone', () => {
      // 2026-11-30T23:30:00-03:00 is still 2026-11-30 in America/Sao_Paulo (even though UTC is Dec 1)
      const paidAt = '2026-11-30T23:30:00-03:00';

      const d0 = computePaymentFeeSnapshot(100, { feePercent: 0, settlementDays: 0 }, paidAt);
      expect(d0).toEqual({
        grossAmount: 100,
        feePercent: 0,
        feeAmount: 0,
        netAmount: 100,
        settlementDays: 0,
        expectedSettlementDate: '2026-11-30',
      });

      const d1 = computePaymentFeeSnapshot(100, { feePercent: 1.25, settlementDays: 1 }, paidAt);
      expect(d1).toEqual({
        grossAmount: 100,
        feePercent: 1.25,
        feeAmount: 1.25,
        netAmount: 98.75,
        settlementDays: 1,
        expectedSettlementDate: '2026-12-01',
      });

      const d30 = computePaymentFeeSnapshot(150, { feePercent: 3.05, settlementDays: 30 }, paidAt);
      expect(d30.feeAmount).toBe(4.58);
      expect(d30.netAmount).toBe(145.42);
      expect(d30.expectedSettlementDate).toBe('2026-12-30');
    });
  });
});
