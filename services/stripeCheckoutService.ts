import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase as defaultSupabase } from './supabaseClient';

export type SelfServicePlanCode = 'pro' | 'premium';
export type SelfServiceBillingCycle = 'monthly' | 'annual';

export interface StartSelfServiceUpgradeInput {
  planCode: string;
  billingCycle?: SelfServiceBillingCycle;
  customerEmail?: string | null;
  returnBaseUrl?: string;
}

export interface StripeCheckoutInvocationResult {
  ok: boolean;
  url?: string;
  sessionId?: string;
  fallbackToAssisted: boolean;
  error?: string;
}

export function isStripeSelfServiceEnabled(
  rawFlag: string | undefined = import.meta.env?.VITE_STRIPE_SELF_SERVICE_ENABLED,
): boolean {
  return String(rawFlag || '').trim().toLowerCase() === 'true';
}

const resolveReturnBaseUrl = (override?: string): string => {
  if (override?.trim()) return override.trim();
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'https://barber.soumanager.com';
};

export const stripeCheckoutService = {
  /**
   * Inicia uma sessão de Stripe Checkout para planos pagos (`pro`/`premium`) quando
   * a feature flag `VITE_STRIPE_SELF_SERVICE_ENABLED` está ativa. Caso contrário ou
   * diante de indisponibilidade da Edge Function (`503 SELF_SERVICE_DISABLED`),
   * sinaliza `fallbackToAssisted: true` para a UI abrir o canal assistido.
   */
  async createCheckoutSession(
    input: StartSelfServiceUpgradeInput,
    options?: {
      client?: SupabaseClient;
      forceEnabled?: boolean;
    },
  ): Promise<StripeCheckoutInvocationResult> {
    const enabled = options?.forceEnabled ?? isStripeSelfServiceEnabled();
    const normalizedPlan = String(input.planCode || '').trim().toLowerCase();

    if (!enabled) {
      return {
        ok: false,
        fallbackToAssisted: true,
        error: 'Checkout self-service Stripe desabilitado por feature flag.',
      };
    }

    if (normalizedPlan !== 'pro' && normalizedPlan !== 'premium') {
      return {
        ok: false,
        fallbackToAssisted: true,
        error: 'Plano selecionado não utiliza checkout self-service Stripe.',
      };
    }

    const client = options?.client ?? defaultSupabase;
    try {
      const { data, error } = await client.functions.invoke('stripe-checkout', {
        body: {
          mode: 'checkout',
          planCode: normalizedPlan as SelfServicePlanCode,
          billingCycle: input.billingCycle === 'annual' ? 'annual' : 'monthly',
          customerEmail: input.customerEmail || null,
          returnBaseUrl: resolveReturnBaseUrl(input.returnBaseUrl),
        },
      });

      if (error) {
        return {
          ok: false,
          fallbackToAssisted: true,
          error: error.message || 'Falha ao invocar stripe-checkout.',
        };
      }

      const payload = (data || {}) as {
        url?: string;
        sessionId?: string;
        fallbackToAssisted?: boolean;
        error?: string;
      };

      if (payload.url) {
        return {
          ok: true,
          url: payload.url,
          sessionId: payload.sessionId,
          fallbackToAssisted: false,
        };
      }

      return {
        ok: false,
        fallbackToAssisted: payload.fallbackToAssisted !== false,
        error: payload.error || 'Sessão de checkout Stripe indisponível.',
      };
    } catch (err) {
      return {
        ok: false,
        fallbackToAssisted: true,
        error: err instanceof Error ? err.message : 'Erro inesperado ao iniciar checkout Stripe.',
      };
    }
  },

  /**
   * Abre o Stripe Billing Portal para gerenciamento de cartão, faturas e cancelamento.
   */
  async createBillingPortalSession(
    returnBaseUrl?: string,
    options?: {
      client?: SupabaseClient;
      forceEnabled?: boolean;
    },
  ): Promise<StripeCheckoutInvocationResult> {
    const enabled = options?.forceEnabled ?? isStripeSelfServiceEnabled();
    if (!enabled) {
      return {
        ok: false,
        fallbackToAssisted: true,
        error: 'Portal self-service Stripe desabilitado por feature flag.',
      };
    }

    const client = options?.client ?? defaultSupabase;
    try {
      const { data, error } = await client.functions.invoke('stripe-checkout', {
        body: {
          mode: 'portal',
          returnBaseUrl: resolveReturnBaseUrl(returnBaseUrl),
        },
      });

      if (error) {
        return {
          ok: false,
          fallbackToAssisted: true,
          error: error.message || 'Falha ao abrir portal de faturamento Stripe.',
        };
      }

      const payload = (data || {}) as {
        url?: string;
        sessionId?: string;
        fallbackToAssisted?: boolean;
        error?: string;
      };

      if (payload.url) {
        return {
          ok: true,
          url: payload.url,
          sessionId: payload.sessionId,
          fallbackToAssisted: false,
        };
      }

      return {
        ok: false,
        fallbackToAssisted: payload.fallbackToAssisted !== false,
        error: payload.error || 'Portal de faturamento Stripe indisponível.',
      };
    } catch (err) {
      return {
        ok: false,
        fallbackToAssisted: true,
        error: err instanceof Error ? err.message : 'Erro inesperado ao abrir portal Stripe.',
      };
    }
  },
};
