import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_COCKPIT_CONVERSATIONS,
  getCockpitCollapsedStorageKey,
  selectConversationsForAppointmentContext,
  readCockpitCollapsedPref,
  writeCockpitCollapsedPref,
} from './useScheduleWhatsAppCockpit';
import { ScheduleWhatsAppPanel } from '../../components/schedule/cockpit/ScheduleWhatsAppPanel';
import type { WhatsAppConversation } from '../../services/whatsappInboxService';

const BASE_CONVERSATION: WhatsAppConversation = {
  id: 'conv-1',
  tenant_id: 'tenant-1',
  remote_jid: '5511999887766@s.whatsapp.net',
  contact_phone: '5511999887766',
  contact_name: 'João Silva',
  client_id: 'c1',
  status: 'open',
  ai_paused_until: null,
  ai_pause_reason: null,
  unread_count: 3,
  last_message_at: '2026-12-24T12:15:00.000Z',
  last_message_preview: 'Tem horário hoje às 15h?',
  created_at: '2026-12-24T12:00:00.000Z',
  updated_at: '2026-12-24T12:15:00.000Z',
};

describe('useScheduleWhatsAppCockpit & ScheduleWhatsAppPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const store: Record<string, string> = {};
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => store[key] ?? null,
        setItem: (key: string, val: string) => {
          store[key] = val;
        },
      },
    });
  });

  it('should_isolate_collapsed_preference_by_user_and_tenant', () => {
    expect(getCockpitCollapsedStorageKey('u1', 't1')).toBe('smg.schedule.cockpit.collapsed:u1:t1');
    expect(getCockpitCollapsedStorageKey(null, 't1')).toBeNull();

    writeCockpitCollapsedPref('u1', 't1', true);
    expect(readCockpitCollapsedPref('u1', 't1')).toBe(true);
    expect(readCockpitCollapsedPref('u2', 't1')).toBe(false);
    expect(readCockpitCollapsedPref('u1', 't2')).toBe(false);
  });

  it('should_hydrate_appointment_context_for_every_displayed_conversation_when_inbox_exceeds_display_cap', () => {
    const conversations = Array.from({ length: 35 }, (_, index) => ({
      ...BASE_CONVERSATION,
      id: `conv-${index + 1}`,
      client_id: `c${index + 1}`,
    }));

    const selected = selectConversationsForAppointmentContext(conversations);

    expect(MAX_COCKPIT_CONVERSATIONS).toBe(30);
    expect(selected).toHaveLength(MAX_COCKPIT_CONVERSATIONS);
    // Conversations 21-30 are displayed, so they must be hydrated too.
    expect(selected[20].id).toBe('conv-21');
    expect(selected[29].id).toBe('conv-30');
  });

  it('should_render_nothing_when_panel_is_hidden_by_rbac_or_feature_flag', () => {
    const html = renderToStaticMarkup(
      <ScheduleWhatsAppPanel
        isVisible={false}
        isCollapsed={false}
        onToggleCollapse={vi.fn()}
        conversations={[BASE_CONVERSATION]}
        appointmentContextByConversationId={{}}
        totalUnreadCount={3}
        loading={false}
        schemaUnavailable={false}
        togglingAiId={null}
        onToggleAiPause={vi.fn()}
        onConfirmPresence={vi.fn()}
        onReschedule={vi.fn()}
        onScheduleNew={vi.fn()}
        onWalkIn={vi.fn()}
      />,
    );

    expect(html).toBe('');
  });

  it('should_render_collapsed_indicator_with_unread_counter_and_mobile_drawer_button', () => {
    const html = renderToStaticMarkup(
      <ScheduleWhatsAppPanel
        isVisible={true}
        isCollapsed={true}
        onToggleCollapse={vi.fn()}
        conversations={[BASE_CONVERSATION]}
        appointmentContextByConversationId={{}}
        totalUnreadCount={3}
        loading={false}
        schemaUnavailable={false}
        togglingAiId={null}
        onToggleAiPause={vi.fn()}
        onConfirmPresence={vi.fn()}
        onReschedule={vi.fn()}
        onScheduleNew={vi.fn()}
        onWalkIn={vi.fn()}
      />,
    );

    expect(html).toContain('aria-label="Expandir painel WhatsApp"');
    expect(html).toContain('aria-label="Abrir conversas do WhatsApp"');
    expect(html).toContain('>3<');
  });

  it('should_render_confirm_and_reschedule_when_future_appointment_exists', () => {
    const html = renderToStaticMarkup(
      <ScheduleWhatsAppPanel
        isVisible={true}
        isCollapsed={false}
        onToggleCollapse={vi.fn()}
        conversations={[BASE_CONVERSATION]}
        appointmentContextByConversationId={{
          'conv-1': {
            client: null,
            nextAppointment: {
              id: 'apt-1',
              client_id: 'c1',
              client_name: 'João Silva',
              client_phone: '5511999887766',
              staff_id: 's1',
              staff_name: 'Marcos',
              service_id: 'srv1',
              service_name: 'Corte',
              start_time: '2026-12-24T15:00:00.000Z',
              end_time: '2026-12-24T15:30:00.000Z',
              duration: 30,
              status: 'scheduled',
            },
          },
        }}
        totalUnreadCount={3}
        loading={false}
        schemaUnavailable={false}
        togglingAiId={null}
        onToggleAiPause={vi.fn()}
        onConfirmPresence={vi.fn()}
        onReschedule={vi.fn()}
        onScheduleNew={vi.fn()}
        onWalkIn={vi.fn()}
      />,
    );

    expect(html).toContain('João Silva');
    expect(html).toContain('Tem horário hoje às 15h?');
    expect(html).toContain('IA ativa');
    expect(html).toContain('Confirmar presença');
    expect(html).toContain('Remarcar');
    expect(html).toContain('Encaixe');
    expect(html).toContain('Pausar IA');
    expect(html).not.toContain('>Agendar<');
  });

  it('should_render_schedule_and_walkin_actions_when_no_future_appointment_exists', () => {
    const pausedConversation: WhatsAppConversation = {
      ...BASE_CONVERSATION,
      ai_paused_until: '2099-01-01T00:00:00.000Z',
    };

    const html = renderToStaticMarkup(
      <ScheduleWhatsAppPanel
        isVisible={true}
        isCollapsed={false}
        onToggleCollapse={vi.fn()}
        conversations={[pausedConversation]}
        appointmentContextByConversationId={{
          'conv-1': { client: null, nextAppointment: null },
        }}
        totalUnreadCount={3}
        loading={false}
        schemaUnavailable={false}
        togglingAiId={null}
        onToggleAiPause={vi.fn()}
        onConfirmPresence={vi.fn()}
        onReschedule={vi.fn()}
        onScheduleNew={vi.fn()}
        onWalkIn={vi.fn()}
      />,
    );

    expect(html).toContain('IA pausada');
    expect(html).toContain('Agendar');
    expect(html).toContain('Encaixe');
    expect(html).toContain('Retomar IA');
    expect(html).not.toContain('Confirmar presença');
  });
});
