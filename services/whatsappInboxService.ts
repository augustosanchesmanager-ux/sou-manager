import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { supabase as defaultSupabase } from './supabaseClient';

export type WhatsAppConversationStatus = 'open' | 'archived';

export type WhatsAppAiPauseReason =
  | 'human_reply'
  | 'customer_request'
  | 'media_handoff'
  | 'manual_toggle'
  | 'quota_exceeded';

export type WhatsAppMessageDirection = 'inbound' | 'outbound';

export type WhatsAppMessageSenderType = 'customer' | 'ai_agent' | 'human_panel' | 'human_phone';

export type WhatsAppMessageType =
  | 'text'
  | 'audio'
  | 'image'
  | 'video'
  | 'document'
  | 'sticker'
  | 'other';

export type WhatsAppMessageDeliveryStatus = 'pending' | 'sent' | 'delivered' | 'read' | 'failed';

export interface WhatsAppConversation {
  id: string;
  tenant_id: string;
  remote_jid: string;
  contact_phone: string;
  contact_name: string | null;
  client_id: string | null;
  status: WhatsAppConversationStatus;
  ai_paused_until: string | null;
  ai_pause_reason: WhatsAppAiPauseReason | null;
  unread_count: number;
  last_message_at: string;
  last_message_preview: string | null;
  created_at: string;
  updated_at: string;
}

export interface WhatsAppMessage {
  id: string;
  tenant_id: string;
  conversation_id: string;
  external_message_id: string | null;
  direction: WhatsAppMessageDirection;
  sender_type: WhatsAppMessageSenderType;
  sender_user_id: string | null;
  message_type: WhatsAppMessageType;
  body: string | null;
  media_metadata: Record<string, unknown> | null;
  delivery_status: WhatsAppMessageDeliveryStatus;
  created_at: string;
}

export interface WhatsAppInboxListResult {
  conversations: WhatsAppConversation[];
  schemaUnavailable: boolean;
}

export interface WhatsAppInboxSendResponse {
  ok: boolean;
  message?: WhatsAppMessage;
  aiPausedUntil?: string;
  code?: string;
  error?: string;
  notConfigured?: boolean;
  notConnected?: boolean;
}

export interface WhatsAppInboxRealtimeHandlers {
  onConversationUpsert?: (conversation: WhatsAppConversation) => void;
  onMessageInsert?: (message: WhatsAppMessage) => void;
  onMessageUpdate?: (message: WhatsAppMessage) => void;
}

const CONVERSATION_COLUMNS =
  'id, tenant_id, remote_jid, contact_phone, contact_name, client_id, status, ai_paused_until, ai_pause_reason, unread_count, last_message_at, last_message_preview, created_at, updated_at';

const MESSAGE_COLUMNS =
  'id, tenant_id, conversation_id, external_message_id, direction, sender_type, sender_user_id, message_type, body, media_metadata, delivery_status, created_at';

export type WhatsAppInboxAiFilter = 'all' | 'ai_active' | 'ai_paused';

export function isConversationAiPaused(
  conversation: Pick<WhatsAppConversation, 'ai_paused_until'> | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!conversation?.ai_paused_until) return false;
  const pausedUntilMs = Date.parse(conversation.ai_paused_until);
  return !Number.isNaN(pausedUntilMs) && pausedUntilMs > nowMs;
}

export function getNextAiPauseExpirationMs(
  conversations: ReadonlyArray<Pick<WhatsAppConversation, 'ai_paused_until'>>,
  nowMs: number = Date.now(),
): number | null {
  let earliest: number | null = null;
  for (const conv of conversations) {
    if (!conv.ai_paused_until) continue;
    const pausedUntilMs = Date.parse(conv.ai_paused_until);
    if (Number.isNaN(pausedUntilMs) || pausedUntilMs <= nowMs) continue;
    if (earliest === null || pausedUntilMs < earliest) {
      earliest = pausedUntilMs;
    }
  }
  return earliest;
}

export function getAiPauseExpiryDelayMs(
  conversations: ReadonlyArray<Pick<WhatsAppConversation, 'ai_paused_until'>>,
  nowMs: number = Date.now(),
): number | null {
  const nextExpirationMs = getNextAiPauseExpirationMs(conversations, nowMs);
  if (nextExpirationMs === null) return null;

  const MAX_TIMEOUT_MS = 2_147_483_647;
  return Math.min(Math.max(50, nextExpirationMs - nowMs + 250), MAX_TIMEOUT_MS);
}

export function filterInboxConversations(
  conversations: WhatsAppConversation[],
  params: {
    statusTab: WhatsAppConversationStatus | 'all';
    aiFilter: WhatsAppInboxAiFilter;
    searchQuery: string;
    nowMs?: number;
  },
): WhatsAppConversation[] {
  const nowMs = params.nowMs ?? Date.now();
  const query = params.searchQuery.trim().toLowerCase();
  const queryDigits = query.replace(/\D/g, '');

  return conversations.filter((conv) => {
    if (params.statusTab !== 'all' && conv.status !== params.statusTab) return false;

    const paused = isConversationAiPaused(conv, nowMs);
    if (params.aiFilter === 'ai_active' && paused) return false;
    if (params.aiFilter === 'ai_paused' && !paused) return false;

    if (!query) return true;
    const name = (conv.contact_name || '').toLowerCase();
    const phone = conv.contact_phone.toLowerCase();
    const phoneDigits = conv.contact_phone.replace(/\D/g, '');
    const preview = (conv.last_message_preview || '').toLowerCase();

    return (
      name.includes(query) ||
      phone.includes(query) ||
      (queryDigits.length >= 2 && phoneDigits.includes(queryDigits)) ||
      preview.includes(query)
    );
  });
}

export function countInboxAiStates(
  conversations: WhatsAppConversation[],
  statusTab: WhatsAppConversationStatus | 'all',
  nowMs: number = Date.now(),
): { total: number; aiActive: number; aiPaused: number } {
  let total = 0;
  let aiActive = 0;
  let aiPaused = 0;

  for (const conv of conversations) {
    if (statusTab !== 'all' && conv.status !== statusTab) continue;
    total += 1;
    if (isConversationAiPaused(conv, nowMs)) {
      aiPaused += 1;
    } else {
      aiActive += 1;
    }
  }

  return { total, aiActive, aiPaused };
}

export function formatAiPauseReasonLabel(reason: WhatsAppAiPauseReason | null): string {
  switch (reason) {
    case 'human_reply':
      return 'Atendimento humano';
    case 'customer_request':
      return 'Solicitado pelo cliente';
    case 'media_handoff':
      return 'Mídia encaminhada à equipe';
    case 'manual_toggle':
      return 'Pausada manualmente';
    case 'quota_exceeded':
      return 'Limite de quota IA atingido';
    default:
      return 'Pausada';
  }
}

export function formatWhatsAppPhone(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length === 13) {
    return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 9)}-${digits.slice(9)}`;
  }
  if (digits.startsWith('55') && digits.length === 12) {
    return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 8)}-${digits.slice(8)}`;
  }
  return `+${digits}`;
}

export function sortConversationsByLastMessage(
  conversations: WhatsAppConversation[],
): WhatsAppConversation[] {
  return [...conversations].sort(
    (a, b) => Date.parse(b.last_message_at || '') - Date.parse(a.last_message_at || ''),
  );
}

export const whatsappInboxService = {
  async listConversations(
    tenantId: string,
    options: { status?: WhatsAppConversationStatus | 'all'; limit?: number } = {},
    client: SupabaseClient = defaultSupabase,
  ): Promise<WhatsAppInboxListResult> {
    if (!tenantId?.trim()) {
      throw new Error('tenantId é obrigatório para listar conversas do WhatsApp.');
    }

    const { status = 'open', limit = 100 } = options;
    let query = client
      .from('whatsapp_conversations')
      .select(CONVERSATION_COLUMNS)
      .eq('tenant_id', tenantId.trim())
      .order('last_message_at', { ascending: false })
      .limit(limit);

    if (status !== 'all') {
      query = query.eq('status', status);
    }

    const { data, error } = await query;

    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205') {
        return { conversations: [], schemaUnavailable: true };
      }
      throw error;
    }

    return {
      conversations: (data as WhatsAppConversation[]) || [],
      schemaUnavailable: false,
    };
  },

  async listMessages(
    tenantId: string,
    conversationId: string,
    options: { limit?: number } = {},
    client: SupabaseClient = defaultSupabase,
  ): Promise<WhatsAppMessage[]> {
    if (!tenantId?.trim() || !conversationId?.trim()) {
      throw new Error('tenantId e conversationId são obrigatórios para listar mensagens.');
    }

    const { limit = 100 } = options;
    const { data, error } = await client
      .from('whatsapp_messages')
      .select(MESSAGE_COLUMNS)
      .eq('tenant_id', tenantId.trim())
      .eq('conversation_id', conversationId.trim())
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205') {
        return [];
      }
      throw error;
    }

    return ((data as WhatsAppMessage[]) || []).reverse();
  },

  async markConversationRead(
    conversationId: string,
    client: SupabaseClient = defaultSupabase,
  ): Promise<void> {
    const { error } = await client.rpc('mark_whatsapp_conversation_read', {
      p_conversation_id: conversationId,
    });
    if (error) throw error;
  },

  async toggleAiPause(
    conversationId: string,
    paused: boolean,
    pauseMinutes?: number,
    client: SupabaseClient = defaultSupabase,
  ): Promise<{ ai_paused_until: string | null; ai_pause_reason: WhatsAppAiPauseReason | null }> {
    const { data, error } = await client.rpc('toggle_whatsapp_ai_pause', {
      p_conversation_id: conversationId,
      p_paused: paused,
      p_pause_minutes: pauseMinutes ?? null,
    });
    if (error) throw error;
    const result = (data || {}) as {
      ai_paused_until?: string | null;
      ai_pause_reason?: WhatsAppAiPauseReason | null;
    };
    return {
      ai_paused_until: result.ai_paused_until ?? null,
      ai_pause_reason: result.ai_pause_reason ?? null,
    };
  },

  async archiveConversation(
    conversationId: string,
    archived: boolean,
    client: SupabaseClient = defaultSupabase,
  ): Promise<{ status: WhatsAppConversationStatus }> {
    const { data, error } = await client.rpc('archive_whatsapp_conversation', {
      p_conversation_id: conversationId,
      p_archived: archived,
    });
    if (error) throw error;
    const result = (data || {}) as { status?: WhatsAppConversationStatus };
    return { status: result.status ?? (archived ? 'archived' : 'open') };
  },

  async sendMessage(
    conversationId: string,
    text: string,
    client: SupabaseClient = defaultSupabase,
  ): Promise<WhatsAppInboxSendResponse> {
    const { data, error } = await client.functions.invoke('whatsapp-inbox-send', {
      body: { conversationId, text },
    });

    if (error) {
      const context = (error as {
        context?: { status?: number; json?: () => Promise<Record<string, unknown>> };
      })?.context;
      const statusCode = context?.status;
      let payload: Record<string, unknown> | null = null;
      if (context && typeof context.json === 'function') {
        payload = await context.json().catch(() => null);
      }

      const code = typeof payload?.code === 'string' ? payload.code : undefined;
      const message =
        typeof payload?.error === 'string'
          ? payload.error
          : error.message || 'Não foi possível enviar a mensagem pelo WhatsApp.';

      return {
        ok: false,
        code,
        error: message,
        notConfigured: statusCode === 503 || code === 'EVOLUTION_NOT_CONFIGURED',
        notConnected: statusCode === 409 || code === 'WHATSAPP_NOT_CONNECTED',
      };
    }

    const parsed = (data || {}) as WhatsAppInboxSendResponse;
    if (!parsed.ok) {
      return {
        ...parsed,
        ok: false,
        notConfigured: parsed.code === 'EVOLUTION_NOT_CONFIGURED',
        notConnected: parsed.code === 'WHATSAPP_NOT_CONNECTED',
      };
    }

    return parsed;
  },

  subscribeToInboxRealtime(
    tenantId: string,
    handlers: WhatsAppInboxRealtimeHandlers,
    client: SupabaseClient = defaultSupabase,
  ): () => void {
    const cleanTenantId = tenantId.trim();
    if (!cleanTenantId || typeof client.channel !== 'function') {
      return () => {};
    }

    const channel: RealtimeChannel = client
      .channel(`whatsapp-inbox:${cleanTenantId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'whatsapp_conversations',
          filter: `tenant_id=eq.${cleanTenantId}`,
        },
        (payload) => {
          const row = payload.new as WhatsAppConversation | undefined;
          if (row?.id) {
            handlers.onConversationUpsert?.(row);
          }
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'whatsapp_messages',
          filter: `tenant_id=eq.${cleanTenantId}`,
        },
        (payload) => {
          const row = payload.new as WhatsAppMessage | undefined;
          if (row?.id) {
            handlers.onMessageInsert?.(row);
          }
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'whatsapp_messages',
          filter: `tenant_id=eq.${cleanTenantId}`,
        },
        (payload) => {
          const row = payload.new as WhatsAppMessage | undefined;
          if (row?.id) {
            handlers.onMessageUpdate?.(row);
          }
        },
      )
      .subscribe();

    return () => {
      if (typeof client.removeChannel === 'function') {
        void client.removeChannel(channel);
      } else if (typeof channel.unsubscribe === 'function') {
        void channel.unsubscribe();
      }
    };
  },
};
