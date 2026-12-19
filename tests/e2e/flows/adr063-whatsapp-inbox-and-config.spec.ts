import { test, expect, type Page, type Route } from '@playwright/test';
import { CHANGELOG_STORAGE_KEY, CHANGELOG_VERSION } from '../../../src/lib/changelog';
import { LoginPage, WhatsAppInboxPage } from '../pages';

type SimulatedRole = 'manager' | 'receptionist' | 'barber';

interface MockWhatsAppState {
  role: SimulatedRole;
  conversation: {
    id: string;
    tenant_id: string;
    remote_jid: string;
    contact_phone: string;
    contact_name: string;
    client_id: string | null;
    status: 'open' | 'archived';
    ai_paused_until: string | null;
    ai_pause_reason: string | null;
    unread_count: number;
    last_message_at: string;
    last_message_preview: string;
    created_at: string;
    updated_at: string;
  };
  messages: Array<{
    id: string;
    tenant_id: string;
    conversation_id: string;
    external_message_id: string | null;
    direction: 'inbound' | 'outbound';
    sender_type: 'customer' | 'ai_agent' | 'human_panel' | 'human_phone';
    sender_user_id: string | null;
    message_type: 'text';
    body: string;
    media_metadata: null;
    delivery_status: 'sent' | 'delivered' | 'read';
    created_at: string;
  }>;
  config: {
    id: string;
    tenant_id: string;
    enabled: boolean;
    agent_name: string;
    tone: 'friendly' | 'professional' | 'casual';
    custom_instructions: string;
    handoff_pause_minutes: number;
    debounce_seconds: number;
    daily_ai_limit: number;
    monthly_ai_limit: number;
    out_of_hours_only: boolean;
    timezone: string;
    updated_at: string;
  };
  quota: {
    daily_used: number;
    daily_limit: number;
    monthly_used: number;
    monthly_limit: number;
    timezone: string;
  };
  pauseRpcCalls: Array<{ p_paused: boolean }>;
  manualSendCalls: Array<{ conversationId: string; text: string }>;
}

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const CONV_ID = '33333333-3333-4333-8333-333333333333';

function createInitialState(role: SimulatedRole): MockWhatsAppState {
  return {
    role,
    conversation: {
      id: CONV_ID,
      tenant_id: TENANT_ID,
      remote_jid: '5511999998888@s.whatsapp.net',
      contact_phone: '5511999998888',
      contact_name: 'Carlos Henrique',
      client_id: null,
      status: 'open',
      ai_paused_until: null,
      ai_pause_reason: null,
      unread_count: 1,
      last_message_at: '2026-12-14T15:00:00.000Z',
      last_message_preview: 'Tem horário hoje às 16h?',
      created_at: '2026-12-14T14:55:00.000Z',
      updated_at: '2026-12-14T15:00:00.000Z',
    },
    messages: [
      {
        id: '44444444-4444-4444-8444-444444444441',
        tenant_id: TENANT_ID,
        conversation_id: CONV_ID,
        external_message_id: 'WA-IN-1',
        direction: 'inbound',
        sender_type: 'customer',
        sender_user_id: null,
        message_type: 'text',
        body: 'Tem horário hoje às 16h?',
        media_metadata: null,
        delivery_status: 'delivered',
        created_at: '2026-12-14T15:00:00.000Z',
      },
    ],
    config: {
      id: '55555555-5555-4555-8555-555555555555',
      tenant_id: TENANT_ID,
      enabled: false,
      agent_name: 'Assistente',
      tone: 'friendly',
      custom_instructions: 'Aceitamos Pix e cartão.',
      handoff_pause_minutes: 60,
      debounce_seconds: 6,
      daily_ai_limit: 150,
      monthly_ai_limit: 3000,
      out_of_hours_only: false,
      timezone: 'America/Sao_Paulo',
      updated_at: '2026-12-14T12:00:00.000Z',
    },
    quota: {
      daily_used: 128,
      daily_limit: 150,
      monthly_used: 2450,
      monthly_limit: 3000,
      timezone: 'America/Sao_Paulo',
    },
    pauseRpcCalls: [],
    manualSendCalls: [],
  };
}

function respondJson(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

/**
 * Intercepts 100% of Supabase network calls so E2E tests run deterministically
 * against the local Vite app with ZERO traffic to STAGING or PROD.
 */
async function installIsolatedSupabaseMock(page: Page, state: MockWhatsAppState): Promise<void> {
  // Prevent Release Notes modal from auto-opening over the app on fresh browser contexts
  await page.addInitScript(
    ({ key, version }) => {
      window.localStorage.setItem(key, version);
    },
    { key: CHANGELOG_STORAGE_KEY, version: CHANGELOG_VERSION },
  );
  const userObj = {
    id: USER_ID,
    aud: 'authenticated',
    role: 'authenticated',
    email: `${state.role}@e2e.local`,
    email_confirmed_at: '2026-01-01T00:00:00.000Z',
    user_metadata: { first_name: 'E2E', last_name: state.role },
    app_metadata: { provider: 'email' },
    created_at: '2026-01-01T00:00:00.000Z',
  };

  const tenantObj = {
    id: TENANT_ID,
    name: 'Barbearia Atelier E2E',
    slug: 'barbearia-atelier-e2e',
    app_slug: 'barber',
    status: 'active',
    plan: 'pro',
    trial_ends_at: null,
  };

  const sessionPayload = {
    access_token: 'e2e-mock-access-token',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: 'e2e-mock-refresh-token',
    user: userObj,
  };

  await page.route('https://*.supabase.co/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;
    const method = req.method();
    const accept = req.headers().accept || '';
    const wantsObject = accept.includes('application/vnd.pgrst.object+json');

    // 1. Auth endpoints
    if (pathname.startsWith('/auth/v1/token')) {
      return respondJson(route, sessionPayload);
    }
    if (pathname.startsWith('/auth/v1/user')) {
      return respondJson(route, userObj);
    }
    if (pathname.startsWith('/auth/v1/logout')) {
      return respondJson(route, {});
    }

    // 2. Edge Functions
    if (pathname === '/functions/v1/whatsapp-inbox-send' && method === 'POST') {
      const body = (req.postDataJSON() || {}) as { conversationId: string; text: string };
      state.manualSendCalls.push(body);
      const sentMsg = {
        id: `44444444-4444-4444-8444-4444444444${state.messages.length + 10}`,
        tenant_id: TENANT_ID,
        conversation_id: body.conversationId,
        external_message_id: `WA-OUT-${state.messages.length + 1}`,
        direction: 'outbound' as const,
        sender_type: 'human_panel' as const,
        sender_user_id: USER_ID,
        message_type: 'text' as const,
        body: body.text,
        media_metadata: null,
        delivery_status: 'sent' as const,
        created_at: new Date().toISOString(),
      };
      state.messages.push(sentMsg);
      const pausedUntil = new Date(Date.now() + 60 * 60_000).toISOString();
      state.conversation.ai_paused_until = pausedUntil;
      state.conversation.ai_pause_reason = 'human_reply';
      state.conversation.last_message_preview = body.text;
      state.conversation.unread_count = 0;

      return respondJson(route, {
        ok: true,
        message: sentMsg,
        aiPausedUntil: pausedUntil,
      });
    }

    // 3. Controlled RPCs
    if (pathname === '/rest/v1/rpc/get_auth_access_context') {
      return respondJson(route, {
        tenant_id: TENANT_ID,
        access_role: state.role,
        is_super_admin: false,
        profile_status: 'active',
      });
    }
    if (pathname === '/rest/v1/rpc/get_tenant_feature_flags') {
      return respondJson(route, [
        'appointments',
        'pos',
        'clients',
        'services',
        'products',
        'team',
        'dashboard',
        'finance',
        'whatsapp',
      ]);
    }
    if (pathname === '/rest/v1/rpc/tenant_has_feature') {
      return respondJson(route, true);
    }
    if (pathname === '/rest/v1/rpc/sync_expired_trial_for_current_tenant') {
      return respondJson(route, { synced: false });
    }
    if (pathname === '/rest/v1/rpc/get_my_pending_invite_token') {
      return respondJson(route, null);
    }
    if (pathname === '/rest/v1/rpc/mark_whatsapp_conversation_read') {
      state.conversation.unread_count = 0;
      return respondJson(route, { ok: true, conversation_id: CONV_ID, unread_count: 0 });
    }
    if (pathname === '/rest/v1/rpc/toggle_whatsapp_ai_pause') {
      const body = (req.postDataJSON() || {}) as { p_paused: boolean };
      state.pauseRpcCalls.push({ p_paused: Boolean(body.p_paused) });
      if (body.p_paused) {
        state.conversation.ai_paused_until = new Date(Date.now() + 60 * 60_000).toISOString();
        state.conversation.ai_pause_reason = 'manual_toggle';
      } else {
        state.conversation.ai_paused_until = null;
        state.conversation.ai_pause_reason = null;
      }
      return respondJson(route, {
        ok: true,
        conversation_id: CONV_ID,
        ai_paused_until: state.conversation.ai_paused_until,
        ai_pause_reason: state.conversation.ai_pause_reason,
      });
    }
    if (pathname === '/rest/v1/rpc/archive_whatsapp_conversation') {
      const body = (req.postDataJSON() || {}) as { p_archived: boolean };
      state.conversation.status = body.p_archived ? 'archived' : 'open';
      return respondJson(route, { ok: true, status: state.conversation.status });
    }
    if (pathname === '/rest/v1/rpc/get_whatsapp_ai_quota_usage') {
      return respondJson(route, state.quota);
    }

    // 4. REST Tables
    if (pathname === '/rest/v1/tenants') {
      return respondJson(route, wantsObject ? tenantObj : [tenantObj]);
    }
    if (pathname === '/rest/v1/user_tenants') {
      const row = {
        tenant_id: TENANT_ID,
        role: state.role,
        is_primary: true,
        tenants: tenantObj,
      };
      return respondJson(route, wantsObject ? row : [row]);
    }
    if (pathname === '/rest/v1/profiles') {
      const row = {
        id: USER_ID,
        tenant_id: TENANT_ID,
        role: state.role,
        status: 'active',
        is_super_admin: false,
        full_name: `E2E ${state.role}`,
      };
      return respondJson(route, wantsObject ? row : [row]);
    }
    if (pathname === '/rest/v1/tenant_whatsapp_instances') {
      const row = {
        id: '66666666-6666-4666-8666-666666666666',
        tenant_id: TENANT_ID,
        instance_name: 'smg_111111111111',
        integration_type: 'WHATSAPP-BAILEYS',
        status: 'connected',
        phone_number: '5511988880000',
        profile_name: 'Barbearia Atelier E2E',
        last_qr_code: null,
        last_qr_at: null,
        last_connected_at: '2026-12-14T10:00:00.000Z',
        last_error: null,
        created_at: '2026-12-14T09:00:00.000Z',
        updated_at: '2026-12-14T10:00:00.000Z',
      };
      return respondJson(route, wantsObject ? row : [row]);
    }
    if (pathname === '/rest/v1/whatsapp_conversations') {
      return respondJson(route, wantsObject ? state.conversation : [state.conversation]);
    }
    if (pathname === '/rest/v1/whatsapp_messages') {
      // Service queries descending and reverses
      const desc = [...state.messages].reverse();
      return respondJson(route, desc);
    }
    if (pathname === '/rest/v1/whatsapp_agent_configs') {
      if (method === 'POST' || method === 'PATCH') {
        const incoming = (req.postDataJSON() || {}) as Partial<MockWhatsAppState['config']>;
        state.config = {
          ...state.config,
          ...incoming,
          updated_at: new Date().toISOString(),
        };
        return respondJson(route, wantsObject ? state.config : [state.config]);
      }
      return respondJson(route, wantsObject ? state.config : [state.config]);
    }
    if (pathname === '/rest/v1/online_booking_settings') {
      const row = { is_active: true };
      return respondJson(route, wantsObject ? row : [row]);
    }
    if (pathname === '/rest/v1/tenant_settings') {
      const row = { booking_enabled: true, timezone: 'America/Sao_Paulo' };
      return respondJson(route, wantsObject ? row : [row]);
    }

    // Safe empty fallback for dashboard/ancillary background queries (never hit real server)
    return respondJson(route, wantsObject ? null : []);
  });
}

async function loginWithRole(page: Page, role: SimulatedRole): Promise<MockWhatsAppState> {
  const state = createInitialState(role);
  await installIsolatedSupabaseMock(page, state);
  const loginPage = new LoginPage(page);
  await loginPage.goto();
  await loginPage.login(`${role}@e2e.local`, 'E2e-Mock-2026!');
  await expect(page).toHaveURL(/#\/dashboard/);
  return state;
}

test.describe('ADR-063 Phase 3 — WhatsApp Inbox, Agent Config & RBAC Matrix (Isolated Local)', () => {
  test('should_block_barber_from_both_whatsapp_inbox_and_agent_config_routes', async ({ page }) => {
    await loginWithRole(page, 'barber');
    const inboxPage = new WhatsAppInboxPage(page);

    await inboxPage.gotoInbox();
    await expect(page).toHaveURL(/#\/dashboard/);

    await inboxPage.gotoConfig();
    await expect(page).toHaveURL(/#\/dashboard/);
  });

  test('should_allow_receptionist_on_inbox_but_hide_and_block_agent_config_route', async ({ page }) => {
    await loginWithRole(page, 'receptionist');
    const inboxPage = new WhatsAppInboxPage(page);

    await inboxPage.gotoInbox();
    await expect(inboxPage.inboxHeading).toBeVisible();
    await expect(inboxPage.conversationItemByContact('Carlos Henrique')).toBeVisible();
    await expect(inboxPage.configTabLink).toHaveCount(0);

    await inboxPage.gotoConfig();
    await expect(page).toHaveURL(/#\/dashboard/);
  });

  test('should_allow_manager_to_operate_inbox_pause_resume_ai_and_send_manual_message', async ({ page }) => {
    const state = await loginWithRole(page, 'manager');
    const inboxPage = new WhatsAppInboxPage(page);

    await inboxPage.gotoInbox();
    await expect(inboxPage.inboxHeading).toBeVisible();
    await expect(inboxPage.configTabLink).toBeVisible();

    await inboxPage.openConversation('Carlos Henrique');
    await inboxPage.expectMessageVisible('Tem horário hoje às 16h?');

    await inboxPage.pauseAi();
    await inboxPage.resumeAi();
    expect(state.pauseRpcCalls).toEqual([{ p_paused: true }, { p_paused: false }]);

    await inboxPage.sendManualMessage('Oi Carlos, temos sim às 16h! Te espero aqui.');
    await inboxPage.expectMessageVisible('Oi Carlos, temos sim às 16h! Te espero aqui.');
    expect(state.manualSendCalls).toEqual([
      {
        conversationId: CONV_ID,
        text: 'Oi Carlos, temos sim às 16h! Te espero aqui.',
      },
    ]);
  });

  test('should_allow_manager_to_view_dual_quota_meters_and_persist_agent_config', async ({ page }) => {
    await loginWithRole(page, 'manager');
    const inboxPage = new WhatsAppInboxPage(page);

    await inboxPage.gotoConfig();
    await expect(inboxPage.configHeading).toBeVisible();

    // Dual quota meters & >=80% alert visible
    await expect(inboxPage.quotaSection).toBeVisible();
    await expect(inboxPage.quotaDailyValue).toContainText('128 / 150');
    await expect(inboxPage.quotaMonthlyValue).toContainText('2.450 / 3.000');
    await expect(inboxPage.quotaAlertBanner).toContainText('Inbox manual segue 100% operacional');

    // Update configuration and verify persistence after reload
    await inboxPage.updateAgentConfig({
      enabled: true,
      agentName: 'Barbeiro Virtual SMG',
      tone: 'casual',
      instructions: 'Aceitamos Pix, crédito e débito. Estacionamento grátis.',
      handoffMinutes: 90,
      outOfHoursOnly: true,
    });

    await page.reload();
    await expect(inboxPage.configHeading).toBeVisible();
    await expect(inboxPage.agentEnabledToggle).toBeChecked();
    await expect(inboxPage.agentNameInput).toHaveValue('Barbeiro Virtual SMG');
    await expect(inboxPage.toneOption('casual')).toHaveAttribute('aria-pressed', 'true');
    await expect(inboxPage.agentHandoffInput).toHaveValue('90');
    await expect(inboxPage.agentOutOfHoursToggle).toBeChecked();
  });
});
