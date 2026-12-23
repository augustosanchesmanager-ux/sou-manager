import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const mockUseAuth = vi.fn();
const mockUseFeatureFlags = vi.fn();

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

import { isWhatsAppB2BCopilotEnabled } from '../../src/lib/whatsapp/b2bCopilotFlag';
import WhatsAppHubTabs from '../../components/whatsapp/WhatsAppHubTabs';
import {
  countInboxAiStates,
  filterInboxConversations,
  getAiPauseExpiryDelayMs,
  getNextAiPauseExpirationMs,
  type WhatsAppConversation,
} from '../../services/whatsappInboxService';

function makeConv(id: string, aiPausedUntil: string | null): WhatsAppConversation {
  return {
    id,
    tenant_id: 'tenant-sanchez',
    remote_jid: `${id}@s.whatsapp.net`,
    contact_phone: '5511945554882',
    contact_name: `Contato ${id}`,
    client_id: null,
    status: 'open',
    ai_paused_until: aiPausedUntil,
    ai_pause_reason: aiPausedUntil ? 'human_reply' : null,
    unread_count: 0,
    last_message_at: '2026-12-23T12:00:00Z',
    last_message_preview: 'Oi',
    created_at: '2026-12-23T11:00:00Z',
    updated_at: '2026-12-23T12:00:00Z',
  };
}

describe('B2C Production Gate Prep — Flag B2B oculta por padrão & Tick de Expiração IA (Codex P2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({ accessRole: 'owner' });
    mockUseFeatureFlags.mockReturnValue({ can: () => true });
  });

  it('should_default_b2b_copilot_flag_to_false_when_env_var_is_unset_or_false', () => {
    expect(isWhatsAppB2BCopilotEnabled(undefined)).toBe(false);
    expect(isWhatsAppB2BCopilotEnabled('')).toBe(false);
    expect(isWhatsAppB2BCopilotEnabled('false')).toBe(false);
    expect(isWhatsAppB2BCopilotEnabled('true')).toBe(true);
    expect(isWhatsAppB2BCopilotEnabled('TRUE')).toBe(true);
  });

  it('should_render_only_conversas_and_configuracao_ia_when_b2b_flag_is_disabled_in_prod', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <WhatsAppHubTabs activeTab="inbox" />
      </MemoryRouter>,
    );

    expect(html).toContain('Conversas');
    expect(html).toContain('Configuração IA');
    expect(html).not.toContain('Copiloto Gestor B2B');
    expect(html).not.toContain('Histórico de Envios');
  });

  it('should_return_earliest_future_pause_expiration_when_multiple_conversations_are_paused', () => {
    const nowMs = Date.parse('2026-12-23T12:00:00Z');
    const conversations = [
      makeConv('expired', '2026-12-23T11:50:00Z'),
      makeConv('later', '2026-12-23T12:45:00Z'),
      makeConv('soonest', '2026-12-23T12:05:00Z'),
      makeConv('active', null),
    ];

    expect(getNextAiPauseExpirationMs(conversations, nowMs)).toBe(
      Date.parse('2026-12-23T12:05:00Z'),
    );
  });

  it('should_move_conversation_from_paused_to_ai_active_when_expiration_tick_advances', () => {
    const beforeExpiryMs = Date.parse('2026-12-23T12:04:59Z');
    const afterExpiryMs = Date.parse('2026-12-23T12:05:01Z');
    const conversations = [makeConv('c1', '2026-12-23T12:05:00Z')];

    expect(countInboxAiStates(conversations, 'open', beforeExpiryMs)).toEqual({
      total: 1,
      aiActive: 0,
      aiPaused: 1,
    });
    expect(
      filterInboxConversations(conversations, {
        statusTab: 'open',
        aiFilter: 'ai_paused',
        searchQuery: '',
        nowMs: beforeExpiryMs,
      }),
    ).toHaveLength(1);

    expect(countInboxAiStates(conversations, 'open', afterExpiryMs)).toEqual({
      total: 1,
      aiActive: 1,
      aiPaused: 0,
    });
    expect(
      filterInboxConversations(conversations, {
        statusTab: 'open',
        aiFilter: 'ai_active',
        searchQuery: '',
        nowMs: afterExpiryMs,
      }),
    ).toHaveLength(1);
    expect(getNextAiPauseExpirationMs(conversations, afterExpiryMs)).toBeNull();
  });

  it('should_base_expiry_delay_on_current_time_when_inbox_was_idle_before_pause_arrived', () => {
    // Inbox sat idle since 11:00 with no pending expiry, then a pause
    // expiring at 12:05 arrives at 12:04. The delay must be ~1 minute
    // from the current wall clock, not ~65 minutes from the stale clock.
    const currentNowMs = Date.parse('2026-12-23T12:04:00Z');
    const conversations = [makeConv('c1', '2026-12-23T12:05:00Z')];

    expect(getAiPauseExpiryDelayMs(conversations, currentNowMs)).toBe(60_250);
    expect(
      getAiPauseExpiryDelayMs(conversations, Date.parse('2026-12-23T12:05:01Z')),
    ).toBeNull();
  });
});
