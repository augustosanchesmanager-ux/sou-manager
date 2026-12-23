import { describe, expect, it } from 'vitest';
import {
  countInboxAiStates,
  filterInboxConversations,
  type WhatsAppConversation,
} from '../../services/whatsappInboxService';

const NOW_MS = Date.parse('2026-12-22T15:00:00Z');

function makeConversation(overrides: Partial<WhatsAppConversation> = {}): WhatsAppConversation {
  return {
    id: 'conv-1',
    tenant_id: 'tenant-1',
    remote_jid: '5511945554882@s.whatsapp.net',
    contact_phone: '5511945554882',
    contact_name: 'Carlos Silva',
    client_id: null,
    status: 'open',
    ai_paused_until: null,
    ai_pause_reason: null,
    unread_count: 0,
    last_message_at: '2026-12-22T14:55:00Z',
    last_message_preview: 'Quero agendar corte hoje',
    created_at: '2026-12-22T14:00:00Z',
    updated_at: '2026-12-22T14:55:00Z',
    ...overrides,
  };
}

describe('Central WhatsApp Step 2 — Filtros da Inbox (IA Ativa, Pausadas, Busca)', () => {
  const conversations: WhatsAppConversation[] = [
    makeConversation({
      id: 'c-active',
      contact_name: 'Carlos Silva',
      contact_phone: '5511945554882',
      ai_paused_until: null,
      status: 'open',
      last_message_preview: 'Tem horário às 16h?',
    }),
    makeConversation({
      id: 'c-expired-pause',
      contact_name: 'Bruno Costa',
      contact_phone: '5511988887777',
      ai_paused_until: '2026-12-22T14:30:00Z',
      ai_pause_reason: 'human_reply',
      status: 'open',
      last_message_preview: 'Valeu!',
    }),
    makeConversation({
      id: 'c-paused',
      contact_name: 'Diego Lima',
      contact_phone: '5511977776666',
      ai_paused_until: '2026-12-22T16:00:00Z',
      ai_pause_reason: 'manual_toggle',
      status: 'open',
      last_message_preview: 'Quero falar com o gerente',
    }),
    makeConversation({
      id: 'c-archived-paused',
      contact_name: 'Eduardo Alves',
      contact_phone: '5511966665555',
      ai_paused_until: '2026-12-22T16:00:00Z',
      ai_pause_reason: 'media_handoff',
      status: 'archived',
      last_message_preview: 'Foto enviada',
    }),
  ];

  it('should_filter_only_ai_active_conversations_including_expired_pauses', () => {
    const result = filterInboxConversations(conversations, {
      statusTab: 'open',
      aiFilter: 'ai_active',
      searchQuery: '',
      nowMs: NOW_MS,
    });

    expect(result.map((c) => c.id)).toEqual(['c-active', 'c-expired-pause']);
  });

  it('should_filter_only_paused_conversations_within_selected_status_tab', () => {
    const openPaused = filterInboxConversations(conversations, {
      statusTab: 'open',
      aiFilter: 'ai_paused',
      searchQuery: '',
      nowMs: NOW_MS,
    });
    const allPaused = filterInboxConversations(conversations, {
      statusTab: 'all',
      aiFilter: 'ai_paused',
      searchQuery: '',
      nowMs: NOW_MS,
    });

    expect(openPaused.map((c) => c.id)).toEqual(['c-paused']);
    expect(allPaused.map((c) => c.id)).toEqual(['c-paused', 'c-archived-paused']);
  });

  it('should_match_formatted_phone_digits_name_and_preview_in_search', () => {
    const byFormattedPhone = filterInboxConversations(conversations, {
      statusTab: 'open',
      aiFilter: 'all',
      searchQuery: '(11) 94555-4882',
      nowMs: NOW_MS,
    });
    const byPreview = filterInboxConversations(conversations, {
      statusTab: 'open',
      aiFilter: 'ai_paused',
      searchQuery: 'gerente',
      nowMs: NOW_MS,
    });

    expect(byFormattedPhone.map((c) => c.id)).toEqual(['c-active']);
    expect(byPreview.map((c) => c.id)).toEqual(['c-paused']);
  });

  it('should_count_ai_active_and_paused_states_accurately_per_status_tab', () => {
    expect(countInboxAiStates(conversations, 'open', NOW_MS)).toEqual({
      total: 3,
      aiActive: 2,
      aiPaused: 1,
    });
    expect(countInboxAiStates(conversations, 'all', NOW_MS)).toEqual({
      total: 4,
      aiActive: 2,
      aiPaused: 2,
    });
  });
});
