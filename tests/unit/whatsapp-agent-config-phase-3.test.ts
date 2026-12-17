import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import {
  evaluateQuotaEnforcement,
  processClaimedConversation,
  type ClaimedWhatsAppAiConversation,
  type ThreadMessageRow,
  type WhatsAppAiWorkerDeps,
} from '../../supabase/functions/whatsapp-ai-worker/contract';
import { getQuotaWindowBoundsInTimezone } from '../../supabase/functions/whatsapp-ai-worker/timezone';
import {
  computeQuotaMeterState,
  DEFAULT_WHATSAPP_AGENT_CONFIG,
  resolveOverallQuotaAlertLevel,
  validateWhatsAppAgentConfigInput,
  whatsappAgentConfigService,
} from '../../services/whatsappAgentConfigService';
import WhatsAppAgentConfigPanel from '../../components/whatsapp/WhatsAppAgentConfigPanel';
import { isManagerAccessRole, isWhatsAppInboxAccessRole } from '../../context/AuthContext';

function buildClaimed(
  overrides: Partial<ClaimedWhatsAppAiConversation> = {},
): ClaimedWhatsAppAiConversation {
  return {
    conversation_id: 'conv-quota-1',
    tenant_id: 'tenant-quota-1',
    remote_jid: '5511988887777@s.whatsapp.net',
    contact_phone: '5511988887777',
    contact_name: 'Lucas',
    pending_ai_reply_at: '2026-12-14T15:00:00.000Z',
    agent_name: 'Assistente',
    tone: 'friendly',
    custom_instructions: '',
    handoff_pause_minutes: 60,
    debounce_seconds: 6,
    out_of_hours_only: false,
    timezone: 'America/Sao_Paulo',
    ...overrides,
  };
}

function buildWorkerDeps(overrides: Partial<WhatsAppAiWorkerDeps> = {}): WhatsAppAiWorkerDeps {
  return {
    now: () => new Date('2026-12-14T15:00:10.000Z'), // 12:00:10 BRT
    random: () => 0.5,
    appBaseUrl: 'https://barber.soumanager.com',
    getInstance: vi.fn().mockResolvedValue({ instance_name: 'smg_tenantquota1', status: 'connected' }),
    listRecentMessages: vi.fn().mockResolvedValue([
      {
        id: 'm-1',
        external_message_id: 'ext-1',
        direction: 'inbound',
        sender_type: 'customer',
        message_type: 'text',
        body: 'Qual o valor do corte?',
        media_metadata: null,
        created_at: '2026-12-14T15:00:02.000Z',
      },
    ] satisfies ThreadMessageRow[]),
    getPublicTenantProfile: vi.fn().mockResolvedValue({
      tenant_id: 'tenant-quota-1',
      name: 'Barbearia Ouro',
      slug: 'barbearia-ouro',
      booking_enabled: true,
      booking_rules: { timezone: 'America/Sao_Paulo' },
      services: [{ id: 's1', name: 'Corte', price: 50, duration: 30, active: true }],
      staff: [{ id: 'b1', name: 'Rafael', status: 'active' }],
    }),
    getPublicAvailableSlots: vi.fn().mockResolvedValue({ slots: [], has_shorter_slots: false }),
    getQuotaUsage: vi.fn().mockResolvedValue({
      dailyUsed: 10,
      dailyLimit: 150,
      monthlyUsed: 100,
      monthlyLimit: 3000,
    }),
    pauseConversationForQuota: vi.fn().mockResolvedValue(undefined),
    downloadMediaBase64: vi.fn().mockResolvedValue(null),
    transcribeAudioWithGemini: vi.fn().mockResolvedValue(null),
    generateAgentReply: vi.fn().mockResolvedValue({
      rawText: JSON.stringify({
        replyText: 'O corte custa R$ 50,00!',
        shouldHandoff: false,
        handoffReason: null,
      }),
    }),
    preRegisterPendingOutbound: vi.fn().mockResolvedValue({ id: 'out-1' }),
    sendEvolutionText: vi.fn().mockResolvedValue({ ok: true, externalMessageId: 'EVO-1' }),
    finalizeOutboundMessage: vi.fn().mockResolvedValue(undefined),
    updateConversationAfterReply: vi.fn().mockResolvedValue(undefined),
    releaseLock: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe('WhatsApp AI Agent Config & Quota Enforcement — Phase 3 Unit Tests (ADR-063)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('1. Quota window calculation in America/Sao_Paulo & worker enforcement', () => {
    it('should_compute_day_and_month_start_in_sao_paulo_across_utc_month_rollover', () => {
      // Arrange: 2026-12-01 01:30 UTC is still 2026-11-30 22:30 in America/Sao_Paulo (UTC-3)
      const utcMonthRollover = new Date('2026-12-01T01:30:00.000Z');

      // Act
      const bounds = getQuotaWindowBoundsInTimezone(utcMonthRollover, 'America/Sao_Paulo');

      // Assert
      expect(bounds.timezone).toBe('America/Sao_Paulo');
      expect(bounds.dayStartIso).toBe('2026-11-30T03:00:00.000Z');
      expect(bounds.monthStartIso).toBe('2026-11-01T03:00:00.000Z');
      expect(bounds.nextDayStartIso).toBe('2026-12-01T03:00:00.000Z');
    });

    it('should_evaluate_exact_daily_and_monthly_quota_boundaries', () => {
      expect(
        evaluateQuotaEnforcement({ dailyUsed: 149, dailyLimit: 150, monthlyUsed: 2999, monthlyLimit: 3000 }),
      ).toEqual({ allowed: true });

      expect(
        evaluateQuotaEnforcement({ dailyUsed: 150, dailyLimit: 150, monthlyUsed: 500, monthlyLimit: 3000 }),
      ).toEqual({ allowed: false, exceededKind: 'daily' });

      expect(
        evaluateQuotaEnforcement({ dailyUsed: 10, dailyLimit: 150, monthlyUsed: 3000, monthlyLimit: 3000 }),
      ).toEqual({ allowed: false, exceededKind: 'monthly' });

      expect(
        evaluateQuotaEnforcement({ dailyUsed: 150, dailyLimit: 150, monthlyUsed: 3000, monthlyLimit: 3000 }),
      ).toEqual({ allowed: false, exceededKind: 'both' });
    });

    it('should_block_gemini_and_pause_conversation_with_quota_exceeded_when_daily_limit_reached', async () => {
      // Arrange
      const deps = buildWorkerDeps({
        getQuotaUsage: vi.fn().mockResolvedValue({
          dailyUsed: 150,
          dailyLimit: 150,
          monthlyUsed: 800,
          monthlyLimit: 3000,
        }),
      });

      // Act
      const result = await processClaimedConversation(buildClaimed(), deps);

      // Assert
      expect(result.status).toBe('skipped_quota_exceeded');
      expect(deps.generateAgentReply).not.toHaveBeenCalled();
      expect(deps.transcribeAudioWithGemini).not.toHaveBeenCalled();
      expect(deps.sendEvolutionText).not.toHaveBeenCalled();
      expect(deps.pauseConversationForQuota).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: 'tenant-quota-1',
          conversationId: 'conv-quota-1',
          exceededKind: 'daily',
          pauseUntilIso: '2026-12-15T03:00:00.000Z',
        }),
      );
      expect(deps.releaseLock).toHaveBeenCalledWith({
        tenantId: 'tenant-quota-1',
        conversationId: 'conv-quota-1',
        clearPendingReply: true,
      });
    });

    it('should_block_gemini_when_monthly_limit_reached_even_if_daily_is_zero', async () => {
      // Arrange
      const deps = buildWorkerDeps({
        getQuotaUsage: vi.fn().mockResolvedValue({
          dailyUsed: 0,
          dailyLimit: 150,
          monthlyUsed: 3000,
          monthlyLimit: 3000,
        }),
      });

      // Act
      const result = await processClaimedConversation(buildClaimed(), deps);

      // Assert
      expect(result.status).toBe('skipped_quota_exceeded');
      expect(deps.generateAgentReply).not.toHaveBeenCalled();
      expect(deps.pauseConversationForQuota).toHaveBeenCalledWith(
        expect.objectContaining({ exceededKind: 'monthly' }),
      );
    });

    it('should_allow_gemini_reply_when_usage_is_strictly_below_both_limits', async () => {
      const deps = buildWorkerDeps({
        getQuotaUsage: vi.fn().mockResolvedValue({
          dailyUsed: 149,
          dailyLimit: 150,
          monthlyUsed: 2999,
          monthlyLimit: 3000,
        }),
      });

      const result = await processClaimedConversation(buildClaimed(), deps);

      expect(result.status).toBe('replied');
      expect(deps.generateAgentReply).toHaveBeenCalledTimes(1);
      expect(deps.pauseConversationForQuota).not.toHaveBeenCalled();
    });
  });

  describe('2. Config validation, quota meters & service RPC contract', () => {
    it('should_validate_handoff_pause_minutes_range_15_to_1440_and_required_agent_name', () => {
      const invalid = validateWhatsAppAgentConfigInput({
        enabled: true,
        agent_name: '   ',
        tone: 'friendly',
        custom_instructions: '',
        handoff_pause_minutes: 10,
        out_of_hours_only: false,
      });
      expect(invalid.valid).toBe(false);
      expect(invalid.errors.agent_name).toBeTruthy();
      expect(invalid.errors.handoff_pause_minutes).toBeTruthy();

      const tooHigh = validateWhatsAppAgentConfigInput({
        enabled: true,
        agent_name: 'Chef',
        tone: 'casual',
        custom_instructions: 'OK',
        handoff_pause_minutes: 1441,
        out_of_hours_only: false,
      });
      expect(tooHigh.valid).toBe(false);

      const valid = validateWhatsAppAgentConfigInput({
        enabled: true,
        agent_name: 'Chef Bot',
        tone: 'professional',
        custom_instructions: 'Aceitamos Pix.',
        handoff_pause_minutes: 60,
        out_of_hours_only: true,
      });
      expect(valid).toEqual({ valid: true, errors: {} });
    });

    it('should_classify_quota_meter_levels_normal_warning_80pct_and_exceeded_100pct', () => {
      const normal = computeQuotaMeterState(75, 150);
      const warning = computeQuotaMeterState(120, 150);
      const exceeded = computeQuotaMeterState(150, 150);

      expect(normal).toMatchObject({ percentage: 50, level: 'normal' });
      expect(warning).toMatchObject({ percentage: 80, level: 'warning' });
      expect(exceeded).toMatchObject({ percentage: 100, level: 'exceeded' });
      expect(resolveOverallQuotaAlertLevel(normal, warning)).toBe('warning');
      expect(resolveOverallQuotaAlertLevel(warning, exceeded)).toBe('exceeded');
    });

    it('should_fetch_quota_summary_via_controlled_rpc_get_whatsapp_ai_quota_usage', async () => {
      const rpcMock = vi.fn().mockResolvedValue({
        data: {
          daily_used: 42,
          daily_limit: 150,
          monthly_used: 980,
          monthly_limit: 3000,
          timezone: 'America/Sao_Paulo',
        },
        error: null,
      });

      const summary = await whatsappAgentConfigService.getQuotaSummary({ rpc: rpcMock } as any);

      expect(rpcMock).toHaveBeenCalledWith('get_whatsapp_ai_quota_usage');
      expect(summary).toEqual({
        dailyUsed: 42,
        dailyLimit: 150,
        monthlyUsed: 980,
        monthlyLimit: 3000,
        timezone: 'America/Sao_Paulo',
        schemaUnavailable: false,
      });
    });
  });

  describe('3. RBAC enforcement & Atelier Tech UI rendering (no dry-run button in V1)', () => {
    it('should_restrict_config_route_to_owner_manager_while_allowing_receptionist_on_inbox_only_and_blocking_barber', () => {
      // Owner/Manager/Superadmin -> Inbox + Config
      expect(isWhatsAppInboxAccessRole('manager')).toBe(true);
      expect(isManagerAccessRole('manager')).toBe(true);
      expect(isWhatsAppInboxAccessRole('superadmin')).toBe(true);
      expect(isManagerAccessRole('superadmin')).toBe(true);

      // Receptionist -> Inbox ONLY, Config BLOCKED
      expect(isWhatsAppInboxAccessRole('receptionist')).toBe(true);
      expect(isManagerAccessRole('receptionist')).toBe(false);

      // Barber -> BOTH BLOCKED
      expect(isWhatsAppInboxAccessRole('barber')).toBe(false);
      expect(isManagerAccessRole('barber')).toBe(false);
    });

    it('should_render_both_daily_and_monthly_quota_meters_warning_and_booking_alert_without_dry_run_button', () => {
      const html = renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(WhatsAppAgentConfigPanel, {
            form: {
              enabled: true,
              agent_name: 'Chef Virtual',
              tone: 'friendly',
              custom_instructions: 'Aceitamos Pix.',
              handoff_pause_minutes: 60,
              out_of_hours_only: false,
            },
            quota: {
              dailyUsed: 128,
              dailyLimit: 150,
              monthlyUsed: 2450,
              monthlyLimit: 3000,
              timezone: DEFAULT_WHATSAPP_AGENT_CONFIG.timezone,
            },
            onlineBookingEnabled: false,
            timezone: 'America/Sao_Paulo',
            loading: false,
            saving: false,
            schemaUnavailable: false,
            fieldErrors: {},
            feedback: null,
            onChange: vi.fn(),
            onSubmit: vi.fn(),
          }),
        ),
      );

      // Both meters rendered
      expect(html).toContain('Consumo Diário');
      expect(html).toContain('128 / 150');
      expect(html).toContain('Consumo Mensal');
      expect(html).toContain('2.450 / 3.000');
      // Warning >= 80% + manual inbox stays active message
      expect(html).toContain('Inbox manual segue 100% operacional');
      // Online booking disabled proactive warning
      expect(html).toContain('Agendamento Online está desativado');
      // PO decision: NO dry-run button in V1
      expect(html).not.toContain('Testar resposta');
    });
  });
});
