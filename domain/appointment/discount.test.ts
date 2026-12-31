import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  APPOINTMENT_DISCOUNT_REASON_OTHER,
  calculateAppointmentDiscount,
  isManagerDiscountRole,
  parseAppointmentDiscountReason,
  recalculatePreservedAppointmentDiscount,
  resolveAppointmentDiscountReason,
  validateAppointmentDiscount,
  validateCheckoutAppointmentDiscountChange,
} from './discount';
import {
  calculateCommissionValue,
  resolveFinancialBase,
} from '../commission/calculate';
import type { ParticipantRow } from '../commission/types';

describe('domain/appointment/discount', () => {
  // 1. Apply with reason (R$ and %)
  it('should_apply_fixed_discount_when_manager_provides_reason', () => {
    const result = validateAppointmentDiscount({
      role: 'manager',
      type: 'fixed',
      rawValue: 20,
      reason: 'Cliente fidelizado — valor combinado',
      grossTotal: 100,
    });

    expect(result.valid).toBe(true);
    if (!result.valid) return;
    expect(result.hasDiscount).toBe(true);
    expect(result.summary.grossTotal).toBe(100);
    expect(result.summary.discountAmount).toBe(20);
    expect(result.summary.netTotal).toBe(80);
    expect(result.reason).toBe('Cliente fidelizado — valor combinado');
  });

  it('should_apply_percent_discount_and_clamp_to_100_percent', () => {
    const tenPercent = calculateAppointmentDiscount(120, 'percent', 10);
    expect(tenPercent.discountAmount).toBe(12);
    expect(tenPercent.netTotal).toBe(108);

    const overCap = calculateAppointmentDiscount(120, 'percent', 150);
    expect(overCap.discountValue).toBe(100);
    expect(overCap.discountAmount).toBe(120);
    expect(overCap.netTotal).toBe(0);
  });

  // 2. Block without reason
  it('should_block_discount_when_reason_is_missing_or_whitespace', () => {
    const empty = validateAppointmentDiscount({
      role: 'manager',
      type: 'fixed',
      rawValue: 15,
      reason: '',
      grossTotal: 80,
    });
    expect(empty.valid).toBe(false);
    if (!empty.valid) {
      expect(empty.code).toBe('REASON_REQUIRED');
    }

    const whitespace = validateAppointmentDiscount({
      role: 'superadmin',
      type: 'percent',
      rawValue: 10,
      reason: '   ',
      grossTotal: 80,
    });
    expect(whitespace.valid).toBe(false);
    if (!whitespace.valid) {
      expect(whitespace.code).toBe('REASON_REQUIRED');
    }
  });

  it('should_block_checkout_adjustment_of_appointment_discount_without_new_reason', () => {
    const res = validateCheckoutAppointmentDiscountChange({
      role: 'manager',
      discountOrigin: 'appointment',
      previousDiscount: 20,
      nextDiscount: 0,
      reason: '   ',
    });

    expect(res.valid).toBe(false);
    if (!res.valid) {
      expect(res.code).toBe('REASON_REQUIRED');
    }
  });

  // 3. Block unauthorized roles
  it('should_block_barber_and_receptionist_from_applying_or_editing_discount', () => {
    expect(isManagerDiscountRole('barber')).toBe(false);
    expect(isManagerDiscountRole('receptionist')).toBe(false);
    expect(isManagerDiscountRole('manager')).toBe(true);
    expect(isManagerDiscountRole('superadmin')).toBe(true);

    const barberAttempt = validateAppointmentDiscount({
      role: 'barber',
      type: 'fixed',
      rawValue: 10,
      reason: 'Tentativa sem permissão',
      grossTotal: 60,
    });
    expect(barberAttempt.valid).toBe(false);
    if (!barberAttempt.valid) {
      expect(barberAttempt.code).toBe('FORBIDDEN');
    }

    const receptionistCheckoutAttempt = validateCheckoutAppointmentDiscountChange({
      role: 'receptionist',
      discountOrigin: 'appointment',
      previousDiscount: 20,
      nextDiscount: 10,
      reason: 'Ajuste no balcão',
    });
    expect(receptionistCheckoutAttempt.valid).toBe(false);
    if (!receptionistCheckoutAttempt.valid) {
      expect(receptionistCheckoutAttempt.code).toBe('FORBIDDEN');
    }
  });

  // 5. Commission calculated on received value (net after discount)
  it('should_calculate_commission_on_received_value_after_appointment_discount', () => {
    // Arrange: comanda item keeps gross unit_price=100, appointment discount=20, received=80
    const discountSummary = calculateAppointmentDiscount(100, 'fixed', 20);
    const financialBase = resolveFinancialBase({
      item: { unit_price: discountSummary.grossTotal },
      discount: discountSummary.discountAmount,
      paidAmount: discountSummary.netTotal,
      quantity: 1,
    });
    const participant: ParticipantRow = {
      id: 'p-1',
      comanda_item_id: 'ci-1',
      staff_id: 'staff-1',
      role: 'primary',
      payout_type: 'percentage',
      payout_value: 100,
      affects_commission: true,
    };

    // Act
    const commission = calculateCommissionValue(financialBase.receivedValue, participant, 50);

    // Assert: 50% of R$ 80,00 (received) = R$ 40,00, NOT R$ 50,00
    expect(financialBase.grossValue).toBe(100);
    expect(financialBase.discount).toBe(20);
    expect(financialBase.netValue).toBe(80);
    expect(financialBase.receivedValue).toBe(80);
    expect(commission).toBe(40);
  });

  // 6. Public booking never exposes discount
  it('should_not_expose_discount_fields_in_public_booking_service_or_types', () => {
    const bookingServiceSource = readFileSync(
      resolve(process.cwd(), 'src/pages/public/booking/hooks/bookingService.ts'),
      'utf8',
    );
    const bookingTypesSource = readFileSync(
      resolve(process.cwd(), 'src/pages/public/booking/hooks/types.ts'),
      'utf8',
    );

    expect(bookingServiceSource).not.toMatch(/p_discount_|discount_amount|discount_reason|discount_type|discount_value/i);
    expect(bookingTypesSource).not.toMatch(/discount_amount|discount_reason|discount_type|discount_value/i);
  });

  // 7. Predefined reason dropdown helpers
  it('should_resolve_and_parse_predefined_discount_reason_presets', () => {
    expect(resolveAppointmentDiscountReason('Valor combinado com cliente')).toBe('Valor combinado com cliente');
    expect(resolveAppointmentDiscountReason('Fidelização / cliente recorrente', 'Pacote mensal')).toBe(
      'Fidelização / cliente recorrente — Pacote mensal',
    );
    expect(resolveAppointmentDiscountReason('')).toBe('');
    expect(resolveAppointmentDiscountReason(APPOINTMENT_DISCOUNT_REASON_OTHER, '   ')).toBe('');
    expect(resolveAppointmentDiscountReason(APPOINTMENT_DISCOUNT_REASON_OTHER, 'Cortesia aniversário')).toBe(
      'Outro: Cortesia aniversário',
    );

    expect(parseAppointmentDiscountReason('Valor combinado com cliente')).toEqual({
      preset: 'Valor combinado com cliente',
      customNote: '',
    });
    expect(parseAppointmentDiscountReason('Fidelização / cliente recorrente — Pacote mensal')).toEqual({
      preset: 'Fidelização / cliente recorrente',
      customNote: 'Pacote mensal',
    });
    expect(parseAppointmentDiscountReason('Outro: Cortesia aniversário')).toEqual({
      preset: APPOINTMENT_DISCOUNT_REASON_OTHER,
      customNote: 'Cortesia aniversário',
    });
    expect(parseAppointmentDiscountReason('Texto legado livre')).toEqual({
      preset: APPOINTMENT_DISCOUNT_REASON_OTHER,
      customNote: 'Texto legado livre',
    });
  });

  // 8. Fixed discount recalculated from configured discount_value when service changes
  it('should_recalculate_fixed_discount_from_configured_value_when_service_total_increases', () => {
    // Initially R$ 100 fixed discount was capped to R$ 50 on a R$ 50 service.
    // When service changes to R$ 150 without changing discount fields, must apply R$ 100 (net R$ 50).
    const recalculated = recalculatePreservedAppointmentDiscount(150, 'fixed', 100, 50);
    expect(recalculated).toBe(100);

    // Percent discount still recalculates from configured percent
    expect(recalculatePreservedAppointmentDiscount(200, 'percent', 10, 5)).toBe(20);

    // Legacy fallback when discount_value is absent
    expect(recalculatePreservedAppointmentDiscount(80, null, null, 30)).toBe(30);
    expect(recalculatePreservedAppointmentDiscount(20, null, null, 30)).toBe(20);
  });
});
