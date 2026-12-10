import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  buildStripeCheckoutFormParams,
  buildStripePortalFormParams,
  isValidReturnBaseUrl,
  resolveStripePriceId,
  validateCheckoutRequest,
} from '../../supabase/functions/stripe-checkout/contract';
import {
  isStripeSelfServiceEnabled,
  stripeCheckoutService,
} from '../../services/stripeCheckoutService';

describe('Stripe Checkout Contract & Service — Unit Tests (GTM-010 / ADR-061)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Edge Function contract.ts', () => {
    it('should_accept_https_and_localhost_return_urls_when_valid', () => {
      expect(isValidReturnBaseUrl('https://barber.soumanager.com')).toBe(true);
      expect(isValidReturnBaseUrl('http://localhost:3000')).toBe(true);
      expect(isValidReturnBaseUrl('http://127.0.0.1:3000')).toBe(true);
    });

    it.each([
      '',
      'http://barber.soumanager.com',
      'javascript:alert(1)',
      'ftp://files.example.com',
      'not-a-url',
    ])('should_reject_unsafe_or_malformed_return_url (%s)', (url) => {
      expect(isValidReturnBaseUrl(url)).toBe(false);
    });

    it('should_return_503_with_assisted_fallback_when_self_service_disabled', () => {
      const result = validateCheckoutRequest(
        { mode: 'checkout', planCode: 'pro', billingCycle: 'monthly', returnBaseUrl: 'https://barber.soumanager.com' },
        false,
        true,
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.status).toBe(503);
        expect(result.code).toBe('SELF_SERVICE_DISABLED');
        expect(result.fallbackToAssisted).toBe(true);
      }
    });

    it('should_reject_free_plan_when_requesting_paid_checkout', () => {
      const result = validateCheckoutRequest(
        { mode: 'checkout', planCode: 'free', billingCycle: 'monthly', returnBaseUrl: 'https://barber.soumanager.com' },
        true,
        true,
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.status).toBe(400);
        expect(result.code).toBe('INVALID_PLAN_CODE');
      }
    });

    it('should_resolve_price_ids_for_pro_and_premium_cycles', () => {
      const envMap = {
        STRIPE_PRICE_PRO_MONTHLY: 'price_pro_m',
        STRIPE_PRICE_PRO_ANNUAL: 'price_pro_y',
        STRIPE_PRICE_PREMIUM_MONTHLY: 'price_prem_m',
      };

      expect(resolveStripePriceId('pro', 'monthly', envMap)).toBe('price_pro_m');
      expect(resolveStripePriceId('pro', 'annual', envMap)).toBe('price_pro_y');
      expect(resolveStripePriceId('premium', 'monthly', envMap)).toBe('price_prem_m');
      expect(resolveStripePriceId('premium', 'annual', envMap)).toBeNull();
    });

    it('should_build_checkout_form_with_tenant_metadata_and_hashrouter_urls', () => {
      // Arrange & Act
      const form = buildStripeCheckoutFormParams({
        tenantId: 'tenant-123',
        planCode: 'pro',
        billingCycle: 'annual',
        priceId: 'price_pro_y',
        returnBaseUrl: 'https://barber.soumanager.com',
        customerEmail: 'dono@barbearia.com',
      });

      // Assert
      expect(form.get('mode')).toBe('subscription');
      expect(form.get('line_items[0][price]')).toBe('price_pro_y');
      expect(form.get('client_reference_id')).toBe('tenant-123');
      expect(form.get('metadata[tenant_id]')).toBe('tenant-123');
      expect(form.get('subscription_data[metadata][plan_code]')).toBe('pro');
      expect(form.get('subscription_data[metadata][billing_cycle]')).toBe('annual');
      expect(form.get('success_url')).toBe(
        'https://barber.soumanager.com/#/settings?billing=success&session_id={CHECKOUT_SESSION_ID}',
      );
      expect(form.get('cancel_url')).toBe('https://barber.soumanager.com/#/settings?billing=cancelled');
      expect(form.get('customer_email')).toBe('dono@barbearia.com');
    });

    it('should_prefer_customer_id_over_email_when_existing_customer', () => {
      const form = buildStripeCheckoutFormParams({
        tenantId: 'tenant-123',
        planCode: 'premium',
        billingCycle: 'monthly',
        priceId: 'price_prem_m',
        returnBaseUrl: 'https://barber.soumanager.com',
        customerId: 'cus_abc123',
        customerEmail: 'dono@barbearia.com',
      });

      expect(form.get('customer')).toBe('cus_abc123');
      expect(form.get('customer_email')).toBeNull();
    });

    it('should_build_portal_form_with_hashrouter_return_url', () => {
      const form = buildStripePortalFormParams({
        customerId: 'cus_abc123',
        returnBaseUrl: 'https://barber.soumanager.com',
      });

      expect(form.get('customer')).toBe('cus_abc123');
      expect(form.get('return_url')).toBe('https://barber.soumanager.com/#/settings');
    });
  });

  describe('Frontend stripeCheckoutService', () => {
    it('should_keep_self_service_disabled_unless_flag_is_explicitly_true', () => {
      expect(isStripeSelfServiceEnabled(undefined)).toBe(false);
      expect(isStripeSelfServiceEnabled('false')).toBe(false);
      expect(isStripeSelfServiceEnabled('1')).toBe(false);
      expect(isStripeSelfServiceEnabled('true')).toBe(true);
    });

    it('should_fallback_to_assisted_without_invoking_edge_when_flag_disabled', async () => {
      const mockClient = { functions: { invoke: vi.fn() } } as unknown as Parameters<
        typeof stripeCheckoutService.createCheckoutSession
      >[1]['client'];

      const result = await stripeCheckoutService.createCheckoutSession(
        { planCode: 'pro', billingCycle: 'monthly' },
        { client: mockClient, forceEnabled: false },
      );

      expect(result.ok).toBe(false);
      expect(result.fallbackToAssisted).toBe(true);
      expect(mockClient?.functions.invoke).not.toHaveBeenCalled();
    });

    it('should_return_checkout_url_when_edge_function_succeeds', async () => {
      const invoke = vi.fn().mockResolvedValue({
        data: { url: 'https://checkout.stripe.com/c/pay/cs_test_123', sessionId: 'cs_test_123' },
        error: null,
      });
      const mockClient = { functions: { invoke } } as unknown as Parameters<
        typeof stripeCheckoutService.createCheckoutSession
      >[1]['client'];

      const result = await stripeCheckoutService.createCheckoutSession(
        {
          planCode: 'pro',
          billingCycle: 'annual',
          customerEmail: 'dono@barbearia.com',
          returnBaseUrl: 'https://barber.soumanager.com',
        },
        { client: mockClient, forceEnabled: true },
      );

      expect(invoke).toHaveBeenCalledWith('stripe-checkout', {
        body: {
          mode: 'checkout',
          planCode: 'pro',
          billingCycle: 'annual',
          customerEmail: 'dono@barbearia.com',
          returnBaseUrl: 'https://barber.soumanager.com',
        },
      });
      expect(result.ok).toBe(true);
      expect(result.url).toBe('https://checkout.stripe.com/c/pay/cs_test_123');
      expect(result.fallbackToAssisted).toBe(false);
    });

    it('should_fallback_to_assisted_when_edge_function_returns_error', async () => {
      const invoke = vi.fn().mockResolvedValue({
        data: null,
        error: { message: 'Edge Function returned 503' },
      });
      const mockClient = { functions: { invoke } } as unknown as Parameters<
        typeof stripeCheckoutService.createCheckoutSession
      >[1]['client'];

      const result = await stripeCheckoutService.createCheckoutSession(
        { planCode: 'premium', billingCycle: 'monthly' },
        { client: mockClient, forceEnabled: true },
      );

      expect(result.ok).toBe(false);
      expect(result.fallbackToAssisted).toBe(true);
    });

    it('should_invoke_portal_mode_when_creating_billing_portal_session', async () => {
      const invoke = vi.fn().mockResolvedValue({
        data: { url: 'https://billing.stripe.com/p/session/bps_123', sessionId: 'bps_123' },
        error: null,
      });
      const mockClient = { functions: { invoke } } as unknown as Parameters<
        typeof stripeCheckoutService.createBillingPortalSession
      >[1]['client'];

      const result = await stripeCheckoutService.createBillingPortalSession(
        'https://barber.soumanager.com',
        { client: mockClient, forceEnabled: true },
      );

      expect(invoke).toHaveBeenCalledWith('stripe-checkout', {
        body: {
          mode: 'portal',
          returnBaseUrl: 'https://barber.soumanager.com',
        },
      });
      expect(result.ok).toBe(true);
      expect(result.url).toBe('https://billing.stripe.com/p/session/bps_123');
    });
  });
});
