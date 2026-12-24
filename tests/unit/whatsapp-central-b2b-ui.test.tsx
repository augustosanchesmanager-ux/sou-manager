import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const mockUseAuth = vi.fn();
const mockUseFeatureFlags = vi.fn();
const mockB2BCopilotEnabled = vi.fn(() => true);
const supabaseState = vi.hoisted(() => ({
  settingsError: null as { message: string } | null,
  upsertError: null as { message: string } | null,
  lastUpsertPayload: null as Record<string, unknown> | null,
  summaryLogs: [] as Record<string, unknown>[],
  alertLogs: [] as Record<string, unknown>[],
  summaryLogsError: null as { message: string } | null,
  alertLogsError: null as { message: string } | null,
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
  isManagerAccessRole: (role?: string | null) =>
    ['owner', 'manager', 'admin', 'gerente', 'superadmin', 'super admin', 'super_admin'].includes(
      String(role || '').toLowerCase(),
    ),
}));

vi.mock('../../src/hooks/useFeatureFlags', () => ({
  useFeatureFlags: () => mockUseFeatureFlags(),
}));

vi.mock('../../src/lib/whatsapp/b2bCopilotFlag', () => ({
  isWhatsAppB2BCopilotEnabled: () => mockB2BCopilotEnabled(),
}));

vi.mock('../../services/supabaseClient', () => {
  const makeQuery = (table: string) => {
    const chain: Record<string, unknown> = {};
    const proxy: unknown = new Proxy(chain, {
      get: (_target, prop) => {
        if (prop === 'upsert') {
          return (payload: Record<string, unknown>) => {
            supabaseState.lastUpsertPayload = payload;
            return Promise.resolve({ data: null, error: supabaseState.upsertError });
          };
        }
        if (prop === 'maybeSingle') {
          return () => {
            if (table === 'daily_summary_settings' && supabaseState.settingsError) {
              return Promise.resolve({ data: null, error: supabaseState.settingsError });
            }
            return Promise.resolve({ data: null, error: null });
          };
        }
        if (prop === 'then') {
          return (resolve: (value: unknown) => void) => {
            if (table === 'summary_dispatch_logs') {
              resolve({ data: supabaseState.summaryLogs, error: supabaseState.summaryLogsError });
              return;
            }
            if (table === 'b2b_alert_dispatch_logs') {
              resolve({ data: supabaseState.alertLogs, error: supabaseState.alertLogsError });
              return;
            }
            resolve({ data: [], error: null });
          };
        }
        return () => proxy;
      },
    });
    return proxy;
  };

  return {
    supabase: {
      from: (table: string) => makeQuery(table),
    },
  };
});

import WhatsAppHubTabs from '../../components/whatsapp/WhatsAppHubTabs';
import { AutomationSettingsCard } from '../../components/daily-summary/AutomationSettingsCard';
import {
  DEFAULT_AUTOMATION_SETTINGS,
  dailySummaryService,
  formatBrazilWhatsAppPhone,
  normalizeBrazilWhatsAppPhone,
  validateB2BCopilotSettings,
} from '../../services/dailySummaryService';

describe('Central WhatsApp — Opção A Enxuta (RBAC, Copiloto B2B, Histórico e Atalho)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabaseState.settingsError = null;
    supabaseState.upsertError = null;
    supabaseState.lastUpsertPayload = null;
    supabaseState.summaryLogs = [];
    supabaseState.alertLogs = [];
    supabaseState.summaryLogsError = null;
    supabaseState.alertLogsError = null;
    mockUseFeatureFlags.mockReturnValue({ can: () => true });
    mockB2BCopilotEnabled.mockReturnValue(true);
  });

  it('should_render_all_4_tabs_and_mobile_selector_when_user_is_manager_with_whatsapp_feature', () => {
    mockUseAuth.mockReturnValue({ accessRole: 'manager' });

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <WhatsAppHubTabs activeTab="copilot" />
      </MemoryRouter>,
    );

    expect(html).toContain('Conversas');
    expect(html).toContain('Configuração IA');
    expect(html).toContain('Copiloto Gestor B2B');
    expect(html).toContain('Histórico de Envios');
    expect(html).toContain('whatsapp-hub-mobile-select');
  });

  it('should_render_only_b2b_tabs_when_manager_has_no_b2c_whatsapp_feature', () => {
    mockUseAuth.mockReturnValue({ accessRole: 'owner' });
    mockUseFeatureFlags.mockReturnValue({ can: () => false });

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <WhatsAppHubTabs activeTab="copilot" />
      </MemoryRouter>,
    );

    expect(html).not.toContain('Conversas');
    expect(html).not.toContain('Configuração IA');
    expect(html).toContain('Copiloto Gestor B2B');
    expect(html).toContain('Histórico de Envios');
  });

  it('should_hide_b2b_and_config_tabs_when_user_is_receptionist', () => {
    mockUseAuth.mockReturnValue({ accessRole: 'receptionist' });

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <WhatsAppHubTabs activeTab="inbox" />
      </MemoryRouter>,
    );

    expect(html).toBe('');
    expect(html).not.toContain('Copiloto Gestor B2B');
    expect(html).not.toContain('Histórico de Envios');
  });

  it('should_render_real_status_schedule_and_alert_count_in_daily_summary_shortcut_card', () => {
    const html = renderToStaticMarkup(
      <AutomationSettingsCard
        cardRef={{ current: null }}
        settings={{
          ...DEFAULT_AUTOMATION_SETTINGS,
          b2bWhatsappEnabled: true,
          managerWhatsappPhone: '5511945554882',
          morningEnabled: true,
          morningTime: '07:30',
          eveningEnabled: true,
          eveningTime: '22:00',
          realtimeAlertsEnabled: true,
          realtimeAlertEvents: [
            'comanda_cancelled',
            'cash_closing_completed',
            'subscription_overdue',
            'high_discount_applied',
          ],
        }}
        onConfigureInWhatsApp={vi.fn()}
      />,
    );

    expect(html).toContain('Copiloto WhatsApp ativo');
    expect(html).toContain('07:30 e 22:00');
    expect(html).toContain('Alertas: 4 ativos');
    expect(html).toContain('+55 (11) 94555-4882');
    expect(html).toContain('Configurar na Central WhatsApp');
  });

  it('should_validate_phone_and_discount_thresholds_before_saving', () => {
    const invalid = validateB2BCopilotSettings({
      ...DEFAULT_AUTOMATION_SETTINGS,
      b2bWhatsappEnabled: true,
      managerWhatsappPhone: '123',
      highDiscountThresholdPct: 0,
      highDiscountThresholdAmount: -10,
    });

    expect(invalid.valid).toBe(false);
    expect(invalid.errors.managerWhatsappPhone).toBeTruthy();
    expect(invalid.errors.highDiscountThresholdPct).toBeTruthy();
    expect(invalid.errors.highDiscountThresholdAmount).toBeTruthy();
    expect(normalizeBrazilWhatsAppPhone('(11) 94555-4882')).toBe('5511945554882');
    expect(formatBrazilWhatsAppPhone('5511945554882')).toBe('+55 (11) 94555-4882');
  });

  it('should_propagate_supabase_errors_and_omit_send_individual_barber_on_save_G2', async () => {
    supabaseState.settingsError = { message: 'permission denied for table daily_summary_settings' };
    await expect(dailySummaryService.getAutomationSettings('tenant-1')).rejects.toThrow(
      'permission denied',
    );

    supabaseState.upsertError = { message: 'new row violates row-level security policy' };
    await expect(
      dailySummaryService.saveAutomationSettings('tenant-1', {
        ...DEFAULT_AUTOMATION_SETTINGS,
        b2bWhatsappEnabled: true,
        managerWhatsappPhone: '5511945554882',
      }),
    ).rejects.toThrow('row-level security');

    expect(supabaseState.lastUpsertPayload).not.toBeNull();
    expect(supabaseState.lastUpsertPayload).not.toHaveProperty('send_individual_barber');
  });

  it('should_map_dead_letter_duplicate_unknown_statuses_and_return_stable_cursor', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    supabaseState.summaryLogs = [
      {
        id: 'sum-1',
        dispatch_date: '2026-12-22',
        shift: 'morning',
        channel: 'WHATSAPP',
        status: 'SKIPPED_DUPLICATE',
        created_at: '2026-12-22T10:30:00Z',
        dispatched_at: '2026-12-22T10:30:00Z',
        recipient_phone: '5511945554882',
      },
    ];
    supabaseState.alertLogs = [
      {
        id: 'al-2',
        event_type: 'comanda_cancelled',
        status: 'DEAD_LETTER',
        attempts: 3,
        created_at: '2026-12-22T11:00:00Z',
        dispatched_at: null,
        updated_at: '2026-12-22T11:05:00Z',
        recipient_phone: '5511945554882',
        error_message: 'timeout',
      },
      {
        id: 'al-1',
        event_type: 'high_discount_applied',
        status: 'FUTURE_NEW_STATUS',
        attempts: 1,
        created_at: '2026-12-22T10:00:00Z',
        dispatched_at: null,
        updated_at: '2026-12-22T10:00:00Z',
        recipient_phone: '5511945554882',
      },
    ];

    const page = await dailySummaryService.listUnifiedDispatchHistory('tenant-1', {
      category: 'all',
      status: 'all',
      period: '7d',
      limit: 2,
    });

    expect(page.items).toHaveLength(2);
    expect(page.hasMore).toBe(true);
    expect(page.nextCursor).toEqual({ createdAt: '2026-12-22T10:30:00Z', id: 'sum-1' });
    expect(page.items[0].statusGroup).toBe('failed');
    expect(page.items[0].isDeadLetter).toBe(true);
    expect(page.items[1].statusGroup).toBe('duplicate');
    expect(warnSpy).toHaveBeenCalledWith(
      '[B2B DispatchHistory] Unknown dispatch status encountered:',
      'FUTURE_NEW_STATUS',
    );

    warnSpy.mockRestore();
  });
});
