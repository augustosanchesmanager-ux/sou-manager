import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  buildMessagePreview,
  computeMessageBodyHash,
  extractContactPhoneFromJid,
  isIgnoredRemoteJid,
  parseMessagesUpdatePayload,
  parseMessagesUpsertPayload,
  reconcileInFlightOutboundEcho,
} from '../../supabase/functions/evolution-webhook/contract';
import {
  buildEvolutionSendTextPayload,
  extractEvolutionSentMessageId,
  isInboxSendRoleAllowed,
  MAX_WHATSAPP_MESSAGE_LENGTH,
  validateInboxSendRequest,
} from '../../supabase/functions/whatsapp-inbox-send/contract';
import {
  formatAiPauseReasonLabel,
  formatWhatsAppPhone,
  isConversationAiPaused,
  whatsappInboxService,
} from '../../services/whatsappInboxService';
import { isWhatsAppInboxAccessRole } from '../../context/AuthContext';
import { buildRawSidebarMenu, filterSidebarMenu } from '../../components/Sidebar';
import { getBusinessLabels } from '../../src/lib/apps/businessLabels';

describe('WhatsApp Realtime Inbox & Echo Protection — Phase 1 Unit Tests (ADR-063)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('evolution-webhook MESSAGES_UPSERT & MESSAGES_UPDATE parser', () => {
    it('should_ignore_groups_broadcasts_newsletters_and_empty_jids', () => {
      expect(isIgnoredRemoteJid('120363025555@g.us')).toBe(true);
      expect(isIgnoredRemoteJid('status@broadcast')).toBe(true);
      expect(isIgnoredRemoteJid('12345@broadcast')).toBe(true);
      expect(isIgnoredRemoteJid('999@newsletter')).toBe(true);
      expect(isIgnoredRemoteJid('')).toBe(true);
      expect(isIgnoredRemoteJid('5511999998888@s.whatsapp.net')).toBe(false);
    });

    it('should_extract_normalized_phone_from_baileys_jid_with_device_suffix', () => {
      expect(extractContactPhoneFromJid('5511999998888:12@s.whatsapp.net')).toBe('5511999998888');
    });

    it('should_parse_inbound_text_audio_and_ephemeral_messages_while_skipping_groups_and_protocol', () => {
      // Arrange
      const payload = {
        event: 'messages.upsert',
        instance: 'smg_b716e290f7f6',
        data: [
          {
            key: { id: 'MSG-TEXT-1', remoteJid: '5511988887777@s.whatsapp.net', fromMe: false },
            pushName: 'João Silva',
            message: { conversation: 'Tem horário hoje às 15h?' },
            messageTimestamp: 1765692000,
          },
          {
            key: { id: 'MSG-EPHEM-2', remoteJid: '5511988887777@s.whatsapp.net', fromMe: false },
            message: {
              ephemeralMessage: {
                message: { extendedTextMessage: { text: 'Com o Pedro se der' } },
              },
            },
            messageTimestamp: 1765692005,
          },
          {
            key: { id: 'MSG-AUDIO-3', remoteJid: '5511977776666@s.whatsapp.net', fromMe: false },
            message: { audioMessage: { mimetype: 'audio/ogg', seconds: 18, ptt: true } },
            messageTimestamp: 1765692010,
          },
          {
            key: { id: 'MSG-GROUP-IGNORE', remoteJid: '1203630222@g.us', fromMe: false },
            message: { conversation: 'Mensagem de grupo' },
          },
          {
            key: { id: 'MSG-PROTO-IGNORE', remoteJid: '5511988887777@s.whatsapp.net', fromMe: true },
            message: { protocolMessage: { type: 0 } },
          },
        ],
      };

      // Act
      const parsed = parseMessagesUpsertPayload(payload);

      // Assert
      expect(parsed).toHaveLength(3);
      expect(parsed[0]).toMatchObject({
        externalMessageId: 'MSG-TEXT-1',
        contactPhone: '5511988887777',
        contactName: 'João Silva',
        fromMe: false,
        messageType: 'text',
        body: 'Tem horário hoje às 15h?',
      });
      expect(parsed[1]).toMatchObject({
        externalMessageId: 'MSG-EPHEM-2',
        messageType: 'text',
        body: 'Com o Pedro se der',
      });
      expect(parsed[2]).toMatchObject({
        externalMessageId: 'MSG-AUDIO-3',
        messageType: 'audio',
        body: null,
        mediaMetadata: { mimetype: 'audio/ogg', seconds: 18, ptt: true },
      });
    });

    it('should_parse_messages_update_delivery_statuses_for_numeric_and_string_codes', () => {
      const updates = parseMessagesUpdatePayload({
        event: 'messages.update',
        instance: 'smg_b716e290f7f6',
        data: [
          { key: { id: 'M1' }, update: { status: 3 } },
          { key: { id: 'M2' }, status: 'READ' },
          { keyId: 'M3', status: 'ERROR' },
        ],
      });

      expect(updates).toEqual([
        { externalMessageId: 'M1', deliveryStatus: 'delivered' },
        { externalMessageId: 'M2', deliveryStatus: 'read' },
        { externalMessageId: 'M3', deliveryStatus: 'failed' },
      ]);
    });

    it('should_build_readable_previews_for_media_and_long_text', () => {
      expect(buildMessagePreview('audio', null)).toBe('[Áudio]');
      expect(buildMessagePreview('image', null)).toBe('[Imagem]');
      expect(buildMessagePreview('text', 'A'.repeat(160))).toHaveLength(140);
    });
  });

  describe('ADR-063 Echo Protection (in-flight race condition 15s window)', () => {
    it('should_produce_same_sha256_hash_regardless_of_whitespace_and_crlf', async () => {
      const hashA = await computeMessageBodyHash('Olá   cliente!\r\nTemos horário às 15h.');
      const hashB = await computeMessageBodyHash('  Olá cliente! Temos horário às 15h.  ');

      expect(hashA).toBeTruthy();
      expect(hashA).toBe(hashB);
    });

    it('should_reconcile_pending_ai_agent_echo_within_15s_without_pausing_ai', async () => {
      // Arrange — webhook arrives 2s after pending pre-registration, before sendText HTTP returns
      const nowMs = Date.parse('2026-12-14T12:00:05.000Z');
      const bodyHash = await computeMessageBodyHash('Temos horário hoje às 15h! Agende no link.');

      // Act
      const decision = reconcileInFlightOutboundEcho({
        incomingBodyHash: bodyHash,
        nowMs,
        candidates: [
          {
            id: 'msg-pending-ai-1',
            sender_type: 'ai_agent',
            body_hash: bodyHash,
            created_at: '2026-12-14T12:00:03.000Z',
          },
        ],
      });

      // Assert
      expect(decision).toEqual({
        action: 'reconcile',
        messageId: 'msg-pending-ai-1',
        senderType: 'ai_agent',
        shouldPauseAi: false,
      });
    });

    it('should_reconcile_pending_human_panel_echo_within_15s_keeping_ai_paused', async () => {
      const nowMs = Date.parse('2026-12-14T12:00:08.000Z');
      const bodyHash = await computeMessageBodyHash('Pode vir às 16h, te aguardo!');

      const decision = reconcileInFlightOutboundEcho({
        incomingBodyHash: bodyHash,
        nowMs,
        candidates: [
          {
            id: 'msg-pending-panel-1',
            sender_type: 'human_panel',
            body_hash: bodyHash,
            created_at: '2026-12-14T12:00:02.000Z',
          },
        ],
      });

      expect(decision).toEqual({
        action: 'reconcile',
        messageId: 'msg-pending-panel-1',
        senderType: 'human_panel',
        shouldPauseAi: true,
      });
    });

    it('should_classify_as_human_phone_when_pending_candidate_is_older_than_15s', async () => {
      const nowMs = Date.parse('2026-12-14T12:00:30.000Z');
      const bodyHash = await computeMessageBodyHash('Beleza, combinado!');

      const decision = reconcileInFlightOutboundEcho({
        incomingBodyHash: bodyHash,
        nowMs,
        candidates: [
          {
            id: 'msg-stale-1',
            sender_type: 'ai_agent',
            body_hash: bodyHash,
            created_at: '2026-12-14T12:00:10.000Z', // 20s old > 15s window
          },
        ],
      });

      expect(decision).toEqual({
        action: 'human_phone',
        shouldPauseAi: true,
      });
    });

    it('should_classify_as_human_phone_when_no_pending_hash_matches', async () => {
      const hashIncoming = await computeMessageBodyHash('Resposta digitada no celular');
      const hashOther = await computeMessageBodyHash('Outra mensagem qualquer');

      const decision = reconcileInFlightOutboundEcho({
        incomingBodyHash: hashIncoming,
        nowMs: Date.parse('2026-12-14T12:00:05.000Z'),
        candidates: [
          {
            id: 'msg-other',
            sender_type: 'ai_agent',
            body_hash: hashOther,
            created_at: '2026-12-14T12:00:04.000Z',
          },
        ],
      });

      expect(decision).toEqual({
        action: 'human_phone',
        shouldPauseAi: true,
      });
    });
  });

  describe('whatsapp-inbox-send contract & RBAC', () => {
    it.each(['owner', 'manager', 'admin', 'gerente', 'receptionist', 'recepcionista'])(
      'should_allow_inbox_send_for_role_%s',
      (role) => {
        expect(isInboxSendRoleAllowed(role, false)).toBe(true);
      },
    );

    it.each(['barber', 'barbeiro', 'unknown', ''])('should_deny_inbox_send_for_role_%s', (role) => {
      expect(isInboxSendRoleAllowed(role, false)).toBe(false);
    });

    it('should_allow_inbox_send_for_superadmin_regardless_of_role', () => {
      expect(isInboxSendRoleAllowed('barber', true)).toBe(true);
    });

    it('should_validate_inbox_send_request_boundaries', () => {
      expect(validateInboxSendRequest(null).valid).toBe(false);
      expect(validateInboxSendRequest({ conversationId: '', text: 'Oi' }).valid).toBe(false);
      expect(validateInboxSendRequest({ conversationId: 'conv-1', text: '   ' }).valid).toBe(false);
      expect(
        validateInboxSendRequest({
          conversationId: 'conv-1',
          text: 'x'.repeat(MAX_WHATSAPP_MESSAGE_LENGTH + 1),
        }).valid,
      ).toBe(false);

      expect(validateInboxSendRequest({ conversationId: 'conv-1', text: '  Olá!  ' })).toEqual({
        valid: true,
        conversationId: 'conv-1',
        text: 'Olá!',
      });
    });

    it('should_build_evolution_send_text_payload_and_extract_message_id', () => {
      const payload = buildEvolutionSendTextPayload({
        recipient: '5511999998888@s.whatsapp.net',
        text: 'Confirmado!',
      });

      expect(payload).toEqual({
        number: '5511999998888',
        text: 'Confirmado!',
        options: { delay: 800, presence: 'composing' },
      });

      expect(extractEvolutionSentMessageId({ key: { id: 'EVO-123' } })).toBe('EVO-123');
      expect(extractEvolutionSentMessageId({ data: { key: { id: 'EVO-456' } } })).toBe('EVO-456');
      expect(extractEvolutionSentMessageId({})).toBeNull();
    });
  });

  describe('RBAC route helper, Sidebar visibility & whatsappInboxService', () => {
    it('should_allow_manager_superadmin_and_receptionist_on_inbox_route_and_block_barber', () => {
      expect(isWhatsAppInboxAccessRole('manager')).toBe(true);
      expect(isWhatsAppInboxAccessRole('superadmin')).toBe(true);
      expect(isWhatsAppInboxAccessRole('receptionist')).toBe(true);
      expect(isWhatsAppInboxAccessRole('barber')).toBe(false);
      expect(isWhatsAppInboxAccessRole('unknown')).toBe(false);
    });

    it('should_show_whatsapp_inbox_in_sidebar_for_manager_and_receptionist_but_hide_for_barber_or_without_feature', () => {
      // Arrange
      const raw = buildRawSidebarMenu({
        isEsteticaApp: false,
        labels: getBusinessLabels('barber'),
        unreadNotificationsCount: 0,
        releaseNotesUnseen: false,
        onClose: vi.fn(),
      });

      const extractPaths = (entries: ReturnType<typeof filterSidebarMenu>) =>
        entries.flatMap((g) => (g.items || []).map((i) => i.path).filter(Boolean));

      // Act
      const managerPaths = extractPaths(
        filterSidebarMenu({
          rawMenuStructure: raw,
          isEsteticaApp: false,
          isOperationalOnly: false,
          canAccessSuperAdmin: false,
          isModuleAllowed: () => true,
          accessRole: 'manager',
          isFeatureAllowed: (f) => f === 'whatsapp',
        }),
      );
      const receptionistPaths = extractPaths(
        filterSidebarMenu({
          rawMenuStructure: raw,
          isEsteticaApp: false,
          isOperationalOnly: true,
          canAccessSuperAdmin: false,
          isModuleAllowed: () => true,
          accessRole: 'receptionist',
          isFeatureAllowed: (f) => f === 'whatsapp',
        }),
      );
      const barberPaths = extractPaths(
        filterSidebarMenu({
          rawMenuStructure: raw,
          isEsteticaApp: false,
          isOperationalOnly: true,
          canAccessSuperAdmin: false,
          isModuleAllowed: () => true,
          accessRole: 'barber',
          isFeatureAllowed: () => true,
        }),
      );
      const noFeaturePaths = extractPaths(
        filterSidebarMenu({
          rawMenuStructure: raw,
          isEsteticaApp: false,
          isOperationalOnly: false,
          canAccessSuperAdmin: false,
          isModuleAllowed: () => true,
          accessRole: 'manager',
          isFeatureAllowed: () => false,
        }),
      );

      // Assert
      expect(managerPaths).toContain('/whatsapp-inbox');
      expect(receptionistPaths).toContain('/whatsapp-inbox');
      expect(barberPaths).not.toContain('/whatsapp-inbox');
      expect(noFeaturePaths).not.toContain('/whatsapp-inbox');
    });

    it('should_list_conversations_filtered_by_tenant_and_degrade_gracefully_when_table_missing', async () => {
      const mockQuery: any = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({ data: null, error: { code: '42P01', message: 'missing' } }),
      };
      const mockClient: any = { from: vi.fn().mockReturnValue(mockQuery) };

      const result = await whatsappInboxService.listConversations('tenant-1', { status: 'all' }, mockClient);

      expect(mockClient.from).toHaveBeenCalledWith('whatsapp_conversations');
      expect(mockQuery.eq).toHaveBeenCalledWith('tenant_id', 'tenant-1');
      expect(mockQuery.order).toHaveBeenCalledWith('last_message_at', { ascending: false });
      expect(result).toEqual({ conversations: [], schemaUnavailable: true });
    });

    it('should_use_controlled_rpcs_for_read_pause_and_archive_mutations', async () => {
      const rpcMock = vi.fn().mockResolvedValue({
        data: { ok: true, status: 'archived', ai_paused_until: '2026-12-14T14:00:00Z', ai_pause_reason: 'manual_toggle' },
        error: null,
      });
      const mockClient: any = { rpc: rpcMock };

      await whatsappInboxService.markConversationRead('conv-1', mockClient);
      await whatsappInboxService.toggleAiPause('conv-1', true, 60, mockClient);
      await whatsappInboxService.archiveConversation('conv-1', true, mockClient);

      expect(rpcMock).toHaveBeenNthCalledWith(1, 'mark_whatsapp_conversation_read', {
        p_conversation_id: 'conv-1',
      });
      expect(rpcMock).toHaveBeenNthCalledWith(2, 'toggle_whatsapp_ai_pause', {
        p_conversation_id: 'conv-1',
        p_paused: true,
        p_pause_minutes: 60,
      });
      expect(rpcMock).toHaveBeenNthCalledWith(3, 'archive_whatsapp_conversation', {
        p_conversation_id: 'conv-1',
        p_archived: true,
      });
    });

    it('should_flag_notConnected_when_whatsapp_inbox_send_returns_409', async () => {
      const mockClient: any = {
        functions: {
          invoke: vi.fn().mockResolvedValue({
            data: null,
            error: {
              message: 'Edge Function returned a non-2xx status code',
              context: {
                status: 409,
                json: vi.fn().mockResolvedValue({
                  ok: false,
                  code: 'WHATSAPP_NOT_CONNECTED',
                  error: 'WhatsApp desconectado.',
                }),
              },
            },
          }),
        },
      };

      const res = await whatsappInboxService.sendMessage('conv-1', 'Olá!', mockClient);

      expect(res.ok).toBe(false);
      expect(res.notConnected).toBe(true);
      expect(res.code).toBe('WHATSAPP_NOT_CONNECTED');
    });

    it('should_evaluate_ai_pause_and_format_br_phone_helpers', () => {
      const now = Date.parse('2026-12-14T12:00:00Z');
      expect(isConversationAiPaused({ ai_paused_until: '2026-12-14T13:00:00Z' }, now)).toBe(true);
      expect(isConversationAiPaused({ ai_paused_until: '2026-12-14T11:00:00Z' }, now)).toBe(false);
      expect(formatAiPauseReasonLabel('human_reply')).toBe('Atendimento humano');
      expect(formatWhatsAppPhone('5511988887777')).toBe('+55 (11) 98888-7777');
    });
  });
});
