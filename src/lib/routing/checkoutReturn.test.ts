import { describe, expect, it } from 'vitest';
import {
  buildCheckoutEditUrl,
  buildCheckoutPaymentDateIso,
  resolveSafeCheckoutReturnPath,
} from './checkoutReturn';

describe('checkoutReturn helpers', () => {
  it('should_accept_safe_internal_return_paths_and_reject_external_targets', () => {
    expect(
      resolveSafeCheckoutReturnPath('/accounts-receivable?tab=comandas', '/comandas'),
    ).toBe('/accounts-receivable?tab=comandas');
    expect(resolveSafeCheckoutReturnPath('https://evil.example', '/comandas')).toBe('/comandas');
    expect(resolveSafeCheckoutReturnPath('//evil.example', '/comandas')).toBe('/comandas');
    expect(resolveSafeCheckoutReturnPath('', '/comandas')).toBe('/comandas');
  });

  it('should_build_checkout_edit_url_with_encoded_returnTo', () => {
    expect(buildCheckoutEditUrl('cmd-123', '/accounts-receivable?tab=comandas')).toBe(
      '/checkout/cmd-123?returnTo=%2Faccounts-receivable%3Ftab%3Dcomandas',
    );
    expect(buildCheckoutEditUrl('cmd-123')).toBe('/checkout/cmd-123');
    expect(buildCheckoutEditUrl('cmd-123', 'https://evil.example')).toBe('/checkout/cmd-123');
  });

  it('should_parse_payment_date_input_detect_retroactive_and_reject_future_dates', () => {
    const now = new Date(2026, 11, 18, 15, 0, 0, 0);

    expect(buildCheckoutPaymentDateIso('', now)).toEqual({
      iso: undefined,
      error: null,
      isRetroactive: false,
    });

    const todayResult = buildCheckoutPaymentDateIso('2026-12-18T11:30', now);
    expect(todayResult.error).toBeNull();
    expect(todayResult.isRetroactive).toBe(false);
    expect(todayResult.iso).toBe(new Date(2026, 11, 18, 11, 30, 0, 0).toISOString());

    const retroResult = buildCheckoutPaymentDateIso('2026-12-15T14:20', now);
    expect(retroResult.error).toBeNull();
    expect(retroResult.isRetroactive).toBe(true);
    expect(retroResult.iso).toBe(new Date(2026, 11, 15, 14, 20, 0, 0).toISOString());

    const futureResult = buildCheckoutPaymentDateIso('2026-12-19T10:00', now);
    expect(futureResult.iso).toBeUndefined();
    expect(futureResult.error).toBe('A data de pagamento não pode ser futura.');
  });
});
