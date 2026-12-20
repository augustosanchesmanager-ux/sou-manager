/**
 * [SMG][PUBLIC][PORTAL] Client Area API Service
 * Integrates with `portal-auth` and `client-portal-api` Edge Functions,
 * plus full Local Demo Mode fallback when backend credentials are absent.
 */

import { getPublicAnonymousClient } from '../../../../../services/supabaseClient';

export interface ClientPortalSession {
  token: string;
  tenantId: string;
  tenantSlug: string;
  client: {
    id: string;
    name: string;
    phone: string;
  };
}

export interface ClientPortalAppointment {
  id: string;
  start_time: string;
  end_time: string;
  status: string;
  staff_id: string | null;
  staff_name: string;
  service_name: string;
  service_ids?: string[];
  price: number;
  notes?: string | null;
  can_cancel?: boolean;
  can_reschedule?: boolean;
  has_review?: boolean;
  review_rating?: number | null;
  review_comment?: string | null;
  can_review?: boolean;
}

export interface ClientPortalPurchaseItem {
  id: string;
  name: string;
  kind: 'service' | 'product';
  quantity: number;
  unit_price: number;
  subtotal: number;
}

export interface ClientPortalPurchase {
  comanda_id: string;
  created_at: string;
  total: number;
  staff_name: string;
  items: ClientPortalPurchaseItem[];
}

export interface ClientPortalOverview {
  client: {
    id: string;
    name: string;
    phone: string;
    email?: string | null;
    booking_preferences?: string | null;
  };
  rules: {
    timezone: string;
    public_cancel_window_minutes: number;
    public_reschedule_window_minutes: number;
  };
  upcoming_appointments: ClientPortalAppointment[];
  past_appointments: ClientPortalAppointment[];
  spending_summary: {
    total_spent: number;
    services_spent: number;
    products_spent: number;
    paid_orders_count: number;
    average_ticket: number;
    wallet: {
      balance: number;
      credit_limit: number;
      last_movement_at: string | null;
    };
    chef_club: {
      subscription_id: string;
      plan_name: string;
      monthly_price: number;
      status: string;
      cycle_end: string;
      next_billing_date: string;
      available_credits: number;
      used_credits: number;
    } | null;
  };
  purchases: ClientPortalPurchase[];
}

const SESSION_KEY_PREFIX = 'smg_client_portal_session_v1_';
const DEMO_OVERVIEW_KEY_PREFIX = 'smg_client_portal_demo_overview_v1_';

export const isPortalMockMode = (): boolean => {
  if (import.meta.env.PROD) return false;
  if (import.meta.env.VITE_ENABLE_BOOKING_MOCK === 'true' || import.meta.env.VITE_BOOKING_MOCK === 'true') {
    return true;
  }
  return !(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);
};

export function readStoredPortalSession(tenantSlug: string): ClientPortalSession | null {
  if (typeof window === 'undefined' || !tenantSlug) return null;
  try {
    const raw = window.localStorage.getItem(`${SESSION_KEY_PREFIX}${tenantSlug}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ClientPortalSession;
    if (!parsed?.token || !parsed?.client?.id || !parsed?.tenantId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredPortalSession(session: ClientPortalSession): void {
  if (typeof window === 'undefined' || !session.tenantSlug) return;
  try {
    window.localStorage.setItem(
      `${SESSION_KEY_PREFIX}${session.tenantSlug}`,
      JSON.stringify(session),
    );
  } catch {
    // Ignore storage errors
  }
}

export function clearStoredPortalSession(tenantSlug: string): void {
  if (typeof window === 'undefined' || !tenantSlug) return;
  try {
    window.localStorage.removeItem(`${SESSION_KEY_PREFIX}${tenantSlug}`);
  } catch {
    // Ignore storage errors
  }
}

function createInitialDemoOverview(phone: string): ClientPortalOverview {
  const now = Date.now();
  const futureDate = new Date(now + 2 * 24 * 60 * 60 * 1000);
  futureDate.setHours(15, 0, 0, 0);
  const futureEnd = new Date(futureDate.getTime() + 45 * 60 * 1000);

  const past1 = new Date(now - 14 * 24 * 60 * 60 * 1000);
  const past2 = new Date(now - 38 * 24 * 60 * 60 * 1000);

  return {
    client: {
      id: 'demo-client-001',
      name: 'Cliente Demo Chefe',
      phone,
      email: 'cliente@exemplo.com',
      booking_preferences: 'Degradê na zero alta, acabamento na navalha e sem gel.',
    },
    rules: {
      timezone: 'America/Sao_Paulo',
      public_cancel_window_minutes: 120,
      public_reschedule_window_minutes: 120,
    },
    upcoming_appointments: [
      {
        id: 'demo-apt-upcoming-1',
        start_time: futureDate.toISOString(),
        end_time: futureEnd.toISOString(),
        status: 'confirmed',
        staff_id: 'stf-002',
        staff_name: 'Marcos Silva',
        service_name: 'Corte + Barba',
        service_ids: ['srv-003'],
        price: 70,
        notes: 'Degradê na zero alta',
        can_cancel: true,
        can_reschedule: true,
      },
    ],
    past_appointments: [
      {
        id: 'demo-apt-past-1',
        start_time: past1.toISOString(),
        end_time: new Date(past1.getTime() + 30 * 60 * 1000).toISOString(),
        status: 'completed',
        staff_id: 'stf-002',
        staff_name: 'Marcos Silva',
        service_name: 'Corte Masculino',
        price: 45,
        has_review: false,
        can_review: true,
      },
      {
        id: 'demo-apt-past-2',
        start_time: past2.toISOString(),
        end_time: new Date(past2.getTime() + 50 * 60 * 1000).toISOString(),
        status: 'completed',
        staff_id: 'stf-001',
        staff_name: 'Zé (Dono)',
        service_name: 'Corte + Barba',
        price: 70,
        has_review: true,
        review_rating: 5,
        review_comment: 'Atendimento impecável, corte alinhado.',
        can_review: false,
      },
    ],
    spending_summary: {
      total_spent: 237,
      services_spent: 115,
      products_spent: 122,
      paid_orders_count: 2,
      average_ticket: 118.5,
      wallet: {
        balance: 35,
        credit_limit: 150,
        last_movement_at: past1.toISOString(),
      },
      chef_club: null,
    },
    purchases: [
      {
        comanda_id: 'demo-cmd-1',
        created_at: past1.toISOString(),
        total: 103,
        staff_name: 'Marcos Silva',
        items: [
          {
            id: 'item-1',
            name: 'Corte Masculino',
            kind: 'service',
            quantity: 1,
            unit_price: 45,
            subtotal: 45,
          },
          {
            id: 'item-2',
            name: 'Pomada Matte Atelier Finish',
            kind: 'product',
            quantity: 1,
            unit_price: 58,
            subtotal: 58,
          },
        ],
      },
      {
        comanda_id: 'demo-cmd-2',
        created_at: past2.toISOString(),
        total: 134,
        staff_name: 'Zé (Dono)',
        items: [
          {
            id: 'item-3',
            name: 'Corte + Barba',
            kind: 'service',
            quantity: 1,
            unit_price: 70,
            subtotal: 70,
          },
          {
            id: 'item-4',
            name: 'Óleo para Barba Cedro & Âmbar',
            kind: 'product',
            quantity: 1,
            unit_price: 64,
            subtotal: 64,
          },
        ],
      },
    ],
  };
}

function getDemoOverview(tenantSlug: string, phone: string): ClientPortalOverview {
  if (typeof window === 'undefined') return createInitialDemoOverview(phone);
  try {
    const raw = window.localStorage.getItem(`${DEMO_OVERVIEW_KEY_PREFIX}${tenantSlug}`);
    if (raw) return JSON.parse(raw) as ClientPortalOverview;
  } catch {
    // ignore
  }
  const initial = createInitialDemoOverview(phone);
  try {
    window.localStorage.setItem(`${DEMO_OVERVIEW_KEY_PREFIX}${tenantSlug}`, JSON.stringify(initial));
  } catch {
    // ignore
  }
  return initial;
}

function saveDemoOverview(tenantSlug: string, overview: ClientPortalOverview): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${DEMO_OVERVIEW_KEY_PREFIX}${tenantSlug}`, JSON.stringify(overview));
  } catch {
    // ignore
  }
}

async function extractEdgeError(err: unknown, fallback: string): Promise<string> {
  if (err && typeof err === 'object') {
    const anyErr = err as { message?: string; context?: { response?: Response } };
    if (anyErr.context?.response) {
      try {
        const body = (await anyErr.context.response.clone().json()) as { error?: string };
        if (body?.error) return body.error;
      } catch {
        // ignore JSON parse failure
      }
    }
    if (anyErr.message) return anyErr.message;
  }
  return fallback;
}

async function invokePortalAction<T>(
  session: ClientPortalSession,
  action:
    | 'overview'
    | 'update_preferences'
    | 'cancel_booking'
    | 'reschedule_booking'
    | 'submit_review',
  extraBody: Record<string, unknown> = {},
): Promise<T> {
  const client = getPublicAnonymousClient();
  const { data, error } = await client.functions.invoke('client-portal-api', {
    headers: {
      'x-portal-token': session.token,
    },
    body: {
      action,
      tenantId: session.tenantId,
      tenantSlug: session.tenantSlug,
      portalToken: session.token,
      ...extraBody,
    },
  });

  const parsed = data as { ok?: boolean; data?: T; error?: string; code?: string } | null;
  if (error || !parsed?.ok) {
    const code = parsed?.code || '';
    if (
      code === 'UNAUTHORIZED' ||
      code === 'INVALID_TOKEN' ||
      code === 'INVALID_CLAIMS' ||
      code === 'SESSION_EXPIRED' ||
      code === 'SESSION_MISMATCH'
    ) {
      clearStoredPortalSession(session.tenantSlug);
    }
    const msg =
      parsed?.error ||
      (await extractEdgeError(error, 'Erro ao consultar a Área do Cliente.'));
    throw Object.assign(new Error(msg), { code });
  }

  return parsed.data as T;
}

export const clientAreaService = {
  async requestOtp(tenantId: string, phone: string): Promise<{ deliveryChannel: string }> {
    if (isPortalMockMode()) {
      return { deliveryChannel: 'demo' };
    }

    const client = getPublicAnonymousClient();
    const { data, error } = await client.functions.invoke('portal-auth', {
      body: { action: 'request_otp', tenantId, phone },
    });

    if (error || (data as { error?: string })?.error) {
      const msg =
        (data as { error?: string })?.error ||
        (await extractEdgeError(error, 'Não foi possível enviar o código de verificação.'));
      throw new Error(msg);
    }

    return { deliveryChannel: String((data as { delivery_channel?: string })?.delivery_channel || 'whatsapp') };
  },

  async verifyOtp(
    tenantId: string,
    tenantSlug: string,
    phone: string,
    code: string,
  ): Promise<ClientPortalSession> {
    if (isPortalMockMode()) {
      if (code.trim() !== '123456') {
        throw new Error('Código demo inválido. Utilize 123456 para testar.');
      }
      const clean = phone.replace(/\D/g, '');
      const session: ClientPortalSession = {
        token: `demo-token-${Date.now()}`,
        tenantId,
        tenantSlug,
        client: {
          id: 'demo-client-001',
          name: 'Cliente Demo Chefe',
          phone: clean,
        },
      };
      saveStoredPortalSession(session);
      return session;
    }

    const client = getPublicAnonymousClient();
    const { data, error } = await client.functions.invoke('portal-auth', {
      body: { action: 'verify_otp', tenantId, phone, code },
    });

    const parsed = data as {
      token?: string;
      client?: { id: string; name: string; phone: string };
      error?: string;
    };

    if (error || !parsed?.token || !parsed?.client) {
      const msg =
        parsed?.error ||
        (await extractEdgeError(error, 'Código inválido ou expirado.'));
      throw new Error(msg);
    }

    const session: ClientPortalSession = {
      token: parsed.token,
      tenantId,
      tenantSlug,
      client: parsed.client,
    };
    saveStoredPortalSession(session);
    return session;
  },

  async logout(session: ClientPortalSession): Promise<void> {
    clearStoredPortalSession(session.tenantSlug);
    if (isPortalMockMode()) return;

    const client = getPublicAnonymousClient();
    await client.functions
      .invoke('portal-auth', {
        body: {
          action: 'logout',
          tenantId: session.tenantId,
          clientId: session.client.id,
          token: session.token,
        },
      })
      .catch(() => undefined);
  },

  invokePortalAction,

  async getOverview(session: ClientPortalSession): Promise<ClientPortalOverview> {
    if (isPortalMockMode()) {
      return getDemoOverview(session.tenantSlug, session.client.phone);
    }
    return invokePortalAction<ClientPortalOverview>(session, 'overview');
  },

  async updatePreferences(session: ClientPortalSession, bookingPreferences: string): Promise<string | null> {
    if (isPortalMockMode()) {
      const current = getDemoOverview(session.tenantSlug, session.client.phone);
      const nextPref = bookingPreferences.trim() || null;
      current.client.booking_preferences = nextPref;
      saveDemoOverview(session.tenantSlug, current);
      return nextPref;
    }
    const res = await invokePortalAction<{ booking_preferences: string | null }>(
      session,
      'update_preferences',
      { bookingPreferences },
    );
    return res.booking_preferences ?? null;
  },

  async cancelBooking(session: ClientPortalSession, appointmentId: string): Promise<void> {
    if (isPortalMockMode()) {
      const current = getDemoOverview(session.tenantSlug, session.client.phone);
      const target = current.upcoming_appointments.find((a) => a.id === appointmentId);
      current.upcoming_appointments = current.upcoming_appointments.filter((a) => a.id !== appointmentId);
      if (target) {
        current.past_appointments.unshift({
          ...target,
          status: 'cancelled',
          can_cancel: false,
          can_reschedule: false,
          can_review: false,
        });
      }
      saveDemoOverview(session.tenantSlug, current);
      return;
    }
    await invokePortalAction(session, 'cancel_booking', { appointmentId });
  },

  async rescheduleBooking(
    session: ClientPortalSession,
    params: {
      appointmentId: string;
      newStartTime: string;
      newStaffId?: string | null;
      newStaffName?: string | null;
      notes?: string | null;
    },
  ): Promise<void> {
    if (isPortalMockMode()) {
      const current = getDemoOverview(session.tenantSlug, session.client.phone);
      current.upcoming_appointments = current.upcoming_appointments.map((apt) => {
        if (apt.id !== params.appointmentId) return apt;
        const startMs = new Date(params.newStartTime).getTime();
        return {
          ...apt,
          start_time: params.newStartTime,
          end_time: new Date(startMs + 45 * 60 * 1000).toISOString(),
          staff_id: params.newStaffId ?? apt.staff_id,
          staff_name: params.newStaffName || apt.staff_name,
          notes: params.notes !== undefined ? params.notes : apt.notes,
        };
      });
      saveDemoOverview(session.tenantSlug, current);
      return;
    }

    await invokePortalAction(session, 'reschedule_booking', {
      appointmentId: params.appointmentId,
      newStartTime: params.newStartTime,
      newStaffId: params.newStaffId ?? null,
      notes: params.notes ?? null,
    });
  },

  async submitReview(
    session: ClientPortalSession,
    params: {
      appointmentId: string;
      rating: number;
      comment?: string;
    },
  ): Promise<{ google_review_url: string | null }> {
    if (isPortalMockMode()) {
      const current = getDemoOverview(session.tenantSlug, session.client.phone);
      current.past_appointments = current.past_appointments.map((apt) =>
        apt.id === params.appointmentId
          ? {
              ...apt,
              has_review: true,
              can_review: false,
              review_rating: params.rating,
              review_comment: params.comment || null,
            }
          : apt,
      );
      saveDemoOverview(session.tenantSlug, current);
      return { google_review_url: null };
    }

    return invokePortalAction<{ google_review_url: string | null }>(session, 'submit_review', {
      appointmentId: params.appointmentId,
      rating: params.rating,
      comment: params.comment ?? null,
    });
  },
};
