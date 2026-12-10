/**
 * [SMG][EDGE][PAYMENTS] Stripe Checkout Contract (GTM-010 / ADR-061)
 *
 * Pure, runtime-agnostic validation and payload builders for `stripe-checkout`
 * Edge Function so all business and security rules are unit-testable in Vitest
 * without Deno runtime dependencies.
 */

export type PaidPlanCode = 'pro' | 'premium';
export type CheckoutBillingCycle = 'monthly' | 'annual';
export type CheckoutActionMode = 'checkout' | 'portal';

export interface StripeCheckoutRequestInput {
  mode?: CheckoutActionMode;
  planCode?: string;
  billingCycle?: string;
  returnBaseUrl?: string;
  customerEmail?: string | null;
}

export interface StripePriceEnvMap {
  STRIPE_PRICE_PRO_MONTHLY?: string;
  STRIPE_PRICE_PRO_ANNUAL?: string;
  STRIPE_PRICE_PREMIUM_MONTHLY?: string;
  STRIPE_PRICE_PREMIUM_ANNUAL?: string;
}

export interface ValidatedCheckoutRequest {
  ok: true;
  mode: CheckoutActionMode;
  planCode?: PaidPlanCode;
  billingCycle: CheckoutBillingCycle;
  returnBaseUrl: string;
}

export interface InvalidCheckoutRequest {
  ok: false;
  status: 400 | 503;
  code: string;
  message: string;
  fallbackToAssisted?: boolean;
}

export type CheckoutValidationResult = ValidatedCheckoutRequest | InvalidCheckoutRequest;

const ALLOWED_PAID_PLANS = new Set<PaidPlanCode>(['pro', 'premium']);

export function isValidReturnBaseUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;

  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    return isHttps || isLocalHttp;
  } catch {
    return false;
  }
}

export function normalizeReturnBaseUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  return `${parsed.protocol}//${parsed.host}`;
}

export function resolveStripePriceId(
  planCode: PaidPlanCode,
  billingCycle: CheckoutBillingCycle,
  envMap: StripePriceEnvMap,
): string | null {
  const key = `STRIPE_PRICE_${planCode.toUpperCase()}_${billingCycle.toUpperCase()}` as keyof StripePriceEnvMap;
  const value = envMap[key]?.trim();
  return value && value.length > 0 ? value : null;
}

export function validateCheckoutRequest(
  input: StripeCheckoutRequestInput,
  selfServiceEnabled: boolean,
  hasStripeSecretKey: boolean,
): CheckoutValidationResult {
  if (!selfServiceEnabled || !hasStripeSecretKey) {
    return {
      ok: false,
      status: 503,
      code: 'SELF_SERVICE_DISABLED',
      message: 'Checkout self-service Stripe ainda não está habilitado neste ambiente.',
      fallbackToAssisted: true,
    };
  }

  const mode: CheckoutActionMode = input.mode === 'portal' ? 'portal' : 'checkout';
  const rawBaseUrl = input.returnBaseUrl?.trim() || '';
  if (!isValidReturnBaseUrl(rawBaseUrl)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_RETURN_URL',
      message: 'URL de retorno inválida. Use https:// ou http://localhost.',
    };
  }

  const returnBaseUrl = normalizeReturnBaseUrl(rawBaseUrl);
  const billingCycle: CheckoutBillingCycle = input.billingCycle === 'annual' ? 'annual' : 'monthly';

  if (mode === 'portal') {
    return {
      ok: true,
      mode: 'portal',
      billingCycle,
      returnBaseUrl,
    };
  }

  const normalizedPlan = String(input.planCode || '').trim().toLowerCase() as PaidPlanCode;
  if (!ALLOWED_PAID_PLANS.has(normalizedPlan)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_PLAN_CODE',
      message: 'Plano inválido para checkout self-service. Escolha pro ou premium.',
    };
  }

  return {
    ok: true,
    mode: 'checkout',
    planCode: normalizedPlan,
    billingCycle,
    returnBaseUrl,
  };
}

export function buildStripeCheckoutFormParams(params: {
  tenantId: string;
  planCode: PaidPlanCode;
  billingCycle: CheckoutBillingCycle;
  priceId: string;
  returnBaseUrl: string;
  customerId?: string | null;
  customerEmail?: string | null;
}): URLSearchParams {
  const form = new URLSearchParams();
  form.set('mode', 'subscription');
  form.set('line_items[0][price]', params.priceId);
  form.set('line_items[0][quantity]', '1');
  form.set('client_reference_id', params.tenantId);
  form.set('allow_promotion_codes', 'true');
  form.set('success_url', `${params.returnBaseUrl}/#/settings?billing=success&session_id={CHECKOUT_SESSION_ID}`);
  form.set('cancel_url', `${params.returnBaseUrl}/#/settings?billing=cancelled`);

  form.set('metadata[tenant_id]', params.tenantId);
  form.set('metadata[plan_code]', params.planCode);
  form.set('metadata[billing_cycle]', params.billingCycle);
  form.set('subscription_data[metadata][tenant_id]', params.tenantId);
  form.set('subscription_data[metadata][plan_code]', params.planCode);
  form.set('subscription_data[metadata][billing_cycle]', params.billingCycle);

  if (params.customerId?.trim()) {
    form.set('customer', params.customerId.trim());
  } else if (params.customerEmail?.trim()) {
    form.set('customer_email', params.customerEmail.trim());
  }

  return form;
}

export function buildStripePortalFormParams(params: {
  customerId: string;
  returnBaseUrl: string;
}): URLSearchParams {
  const form = new URLSearchParams();
  form.set('customer', params.customerId.trim());
  form.set('return_url', `${params.returnBaseUrl}/#/settings`);
  return form;
}
