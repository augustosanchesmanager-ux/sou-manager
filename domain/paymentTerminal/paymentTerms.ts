/**
 * [SMG][DOMAIN][PAYMENT_TERMINAL] paymentTerms
 *
 * Funções puras de normalização de taxas, prazos D+N e cálculo de snapshot
 * contábil imutável em America/Sao_Paulo.
 */

import { roundCents } from '../payout/money';
import { businessDateInTimeZone } from '../../shared/dates/timezone';
import type { PaymentTerminalWithRates, TerminalRateMethod } from './types';

export interface ParseNumberResult {
  value: number;
  valid: boolean;
  error?: string;
}

export interface ResolvedPaymentTerms {
  method: TerminalRateMethod;
  feePercent: number;
  fixedFee: number;
  settlementDays: number;
  fromLegacyFallback: boolean;
}

export interface PaymentFeeSnapshot {
  grossAmount: number;
  feePercent: number;
  feeAmount: number;
  netAmount: number;
  settlementDays: number;
  expectedSettlementDate: string;
}

export const DEFAULT_TERMS_BY_METHOD: Record<
  TerminalRateMethod,
  { feePercent: number; settlementDays: number }
> = {
  debit: { feePercent: 0, settlementDays: 1 },
  credit_sight: { feePercent: 0, settlementDays: 30 },
  credit_installment: { feePercent: 0, settlementDays: 30 },
  pix: { feePercent: 0, settlementDays: 0 },
  payment_link: { feePercent: 0, settlementDays: 30 },
};

export const SETTLEMENT_DAY_PRESETS = [0, 1, 2, 14, 30] as const;

/**
 * Normalizes localized percentage inputs ("3,05", "1.25", " 2,5% "),
 * rejecting negative values, NaN, and values > 100%.
 */
export function parseLocalizedPercent(value: string | number): ParseNumberResult {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return { value: 0, valid: false, error: 'Taxa inválida.' };
    }
    if (value < 0 || value > 100) {
      return { value: 0, valid: false, error: 'A taxa deve estar entre 0% e 100%.' };
    }
    return { value: Math.round(value * 1000) / 1000, valid: true };
  }

  const raw = String(value ?? '').trim().replace(/%/g, '').replace(/\s+/g, '');
  if (!raw) {
    return { value: 0, valid: true };
  }

  // Handle Brazilian "1.234,56" or mixed "," / "."
  let normalized = raw;
  const hasComma = raw.includes(',');
  const hasDot = raw.includes('.');
  if (hasComma && hasDot) {
    // Last separator is decimal
    if (raw.lastIndexOf(',') > raw.lastIndexOf('.')) {
      normalized = raw.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = raw.replace(/,/g, '');
    }
  } else if (hasComma) {
    normalized = raw.replace(',', '.');
  }

  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return { value: 0, valid: false, error: 'Informe um percentual numérico válido (ex.: 1,25).' };
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
    return { value: 0, valid: false, error: 'A taxa deve estar entre 0% e 100%.' };
  }

  return { value: Math.round(parsed * 1000) / 1000, valid: true };
}

/**
 * Normalizes settlement days (D+N): integer >= 0 and <= 365.
 */
export function parseSettlementDays(
  value: string | number,
  fallback = 0,
): ParseNumberResult {
  if (typeof value === 'string' && value.trim() === '') {
    return { value: fallback, valid: true };
  }

  const rawStr = typeof value === 'string' ? value.trim().replace(/^d\+/i, '') : String(value);
  if (!/^-?\d+$/.test(rawStr)) {
    return { value: fallback, valid: false, error: 'Prazo deve ser um número inteiro de dias.' };
  }

  const parsed = Number(rawStr);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 365) {
    return { value: fallback, valid: false, error: 'O prazo deve estar entre D+0 e D+365.' };
  }

  return { value: parsed, valid: true };
}

/**
 * Resolves effective fee (%) and settlement days (D+N) for a terminal and method,
 * with safe legacy fallbacks when a terminal has no row for Pix / Link / custom days.
 */
export function resolvePaymentTerms(
  machine: Pick<PaymentTerminalWithRates, 'rates'> | null | undefined,
  method: TerminalRateMethod,
): ResolvedPaymentTerms {
  const defaults = DEFAULT_TERMS_BY_METHOD[method] ?? { feePercent: 0, settlementDays: 0 };
  const rates = machine?.rates || [];
  const found = rates.find((r) => r.method === method);

  if (!found) {
    return {
      method,
      feePercent: defaults.feePercent,
      fixedFee: 0,
      settlementDays: defaults.settlementDays,
      fromLegacyFallback: true,
    };
  }

  const feePercent = Math.max(0, Number(found.rate_percentage) || 0);
  const fixedFee = Math.max(0, roundCents(Number(found.fixed_fee) || 0));
  const rawDays = Number(found.settlement_days);
  const settlementDays = Number.isFinite(rawDays) && rawDays >= 0
    ? Math.min(365, Math.floor(rawDays))
    : defaults.settlementDays;

  return {
    method,
    feePercent,
    fixedFee,
    settlementDays,
    fromLegacyFallback: false,
  };
}

/**
 * Adds N calendar days to a date in America/Sao_Paulo, returning YYYY-MM-DD.
 */
export function addCalendarDaysSaoPaulo(
  paidAtIso?: Date | string,
  days = 0,
): string {
  const parsedDate = paidAtIso
    ? (typeof paidAtIso === 'string' ? new Date(paidAtIso) : paidAtIso)
    : new Date();
  const safeDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
  const baseDateKey = businessDateInTimeZone(safeDate);
  const [y, m, d] = baseDateKey.split('-').map(Number);
  const utcMidday = new Date(Date.UTC(y, m - 1, d + Math.max(0, Math.floor(days)), 12, 0, 0));
  return utcMidday.toISOString().slice(0, 10);
}

/**
 * Computes immutable fee & settlement snapshot for a sale at checkout.
 */
export function computePaymentFeeSnapshot(
  grossAmount: number,
  terms: Pick<ResolvedPaymentTerms, 'feePercent' | 'settlementDays'> & { fixedFee?: number },
  paidAtIso?: Date | string,
): PaymentFeeSnapshot {
  const safeGross = Math.max(0, roundCents(Number(grossAmount) || 0));
  const feePercent = Math.max(0, Math.min(100, Number(terms.feePercent) || 0));
  const fixedFee = Math.max(0, roundCents(Number(terms.fixedFee) || 0));
  const settlementDays = Math.max(0, Math.min(365, Math.floor(Number(terms.settlementDays) || 0)));

  const rawFee = (safeGross * feePercent) / 100 + fixedFee;
  const feeAmount = roundCents(Math.min(safeGross, rawFee));
  const netAmount = roundCents(Math.max(0, safeGross - feeAmount));
  const expectedSettlementDate = addCalendarDaysSaoPaulo(paidAtIso, settlementDays);

  return {
    grossAmount: safeGross,
    feePercent,
    feeAmount,
    netAmount,
    settlementDays,
    expectedSettlementDate,
  };
}
