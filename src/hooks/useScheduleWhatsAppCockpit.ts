/**
 * [SMG][HOOK] useScheduleWhatsAppCockpit
 *
 * Gerencia o painel lateral de WhatsApp no Cockpit da Agenda (Etapa 1):
 * - Gate estrito de RBAC (isWhatsAppInboxAccessRole) + feature flag ('whatsapp')
 * - Realtime via whatsappInboxService sem recarregar a agenda nem roubar foco
 * - Persistência do estado recolhido por usuário + tenant em localStorage (zero migration)
 * - Resolução de cliente e próximo agendamento para ações rápidas da conversa
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isWhatsAppInboxAccessRole, useAuth } from '../../context/AuthContext';
import { useFeatureFlags } from './useFeatureFlags';
import {
  isConversationAiPaused,
  sortConversationsByLastMessage,
  whatsappInboxService,
  type WhatsAppConversation,
} from '../../services/whatsappInboxService';
import {
  getCockpitClientsForTenant,
  resolveConversationsAppointments,
} from '../services/scheduleCockpitService';
import type {
  CockpitAppointmentSummary,
  CockpitSearchableClient,
} from '../utils/scheduleCockpitSearch';

const STORAGE_PREFIX = 'smg.schedule.cockpit.collapsed';

/**
 * Single source of truth for how many conversations the cockpit displays.
 * Appointment context must be hydrated for every displayed conversation:
 * truncating the lookup below the display cap makes conversations past the
 * cutoff look like they have no appointment and invites duplicate bookings.
 */
export const MAX_COCKPIT_CONVERSATIONS = 30;

export function selectConversationsForAppointmentContext(
  list: readonly WhatsAppConversation[],
): WhatsAppConversation[] {
  return list.slice(0, MAX_COCKPIT_CONVERSATIONS);
}

export function getCockpitCollapsedStorageKey(
  userId: string | null | undefined,
  tenantId: string | null | undefined,
): string | null {
  const cleanUser = userId?.trim();
  const cleanTenant = tenantId?.trim();
  if (!cleanUser || !cleanTenant) return null;
  return `${STORAGE_PREFIX}:${cleanUser}:${cleanTenant}`;
}

export function readCockpitCollapsedPref(
  userId: string | null | undefined,
  tenantId: string | null | undefined,
): boolean {
  const key = getCockpitCollapsedStorageKey(userId, tenantId);
  if (!key || typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(key) === 'true';
  } catch {
    return false;
  }
}

export function writeCockpitCollapsedPref(
  userId: string | null | undefined,
  tenantId: string | null | undefined,
  collapsed: boolean,
): void {
  const key = getCockpitCollapsedStorageKey(userId, tenantId);
  if (!key || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, collapsed ? 'true' : 'false');
  } catch {
    // Ignore storage quota errors
  }
}

export interface ConversationAppointmentContext {
  client: CockpitSearchableClient | null;
  nextAppointment: CockpitAppointmentSummary | null;
}

export interface UseScheduleWhatsAppCockpitResult {
  isPanelVisible: boolean;
  isCollapsed: boolean;
  setIsCollapsed: (collapsed: boolean) => void;
  toggleCollapsed: () => void;
  conversations: WhatsAppConversation[];
  appointmentContextByConversationId: Record<string, ConversationAppointmentContext>;
  totalUnreadCount: number;
  loading: boolean;
  schemaUnavailable: boolean;
  togglingAiId: string | null;
  toggleAiPause: (conversation: WhatsAppConversation) => Promise<{ ok: boolean; error?: string }>;
  refreshConversations: () => Promise<void>;
}

export function useScheduleWhatsAppCockpit(
  tenantId: string | null,
  clientsHint?: readonly CockpitSearchableClient[],
): UseScheduleWhatsAppCockpitResult {
  const { accessRole, user } = useAuth();
  const { can } = useFeatureFlags();

  const isPanelVisible = Boolean(
    tenantId?.trim() &&
      isWhatsAppInboxAccessRole(accessRole) &&
      can('whatsapp'),
  );

  const [isCollapsed, setIsCollapsedState] = useState<boolean>(() =>
    readCockpitCollapsedPref(user?.id, tenantId),
  );
  const [conversations, setConversations] = useState<WhatsAppConversation[]>([]);
  const [appointmentContextByConversationId, setAppointmentContextByConversationId] = useState<
    Record<string, ConversationAppointmentContext>
  >({});
  const [loading, setLoading] = useState(false);
  const [schemaUnavailable, setSchemaUnavailable] = useState(false);
  const [togglingAiId, setTogglingAiId] = useState<string | null>(null);

  useEffect(() => {
    setIsCollapsedState(readCockpitCollapsedPref(user?.id, tenantId));
  }, [user?.id, tenantId]);

  const setIsCollapsed = useCallback(
    (collapsed: boolean) => {
      setIsCollapsedState(collapsed);
      writeCockpitCollapsedPref(user?.id, tenantId, collapsed);
    },
    [user?.id, tenantId],
  );

  const toggleCollapsed = useCallback(() => {
    setIsCollapsed(!isCollapsed);
  }, [isCollapsed, setIsCollapsed]);

  const clientsHintRef = useRef(clientsHint);
  clientsHintRef.current = clientsHint;

  const resolveAppointmentsForList = useCallback(
    async (list: WhatsAppConversation[]) => {
      const cleanTenantId = tenantId?.trim();
      if (!cleanTenantId || list.length === 0) {
        setAppointmentContextByConversationId((prev) =>
          Object.keys(prev).length === 0 ? prev : {},
        );
        return;
      }

      try {
        const hint = clientsHintRef.current;
        const tenantClients =
          hint && hint.length > 0
            ? [...hint]
            : (await getCockpitClientsForTenant(cleanTenantId)).clients;

        const resolved = await resolveConversationsAppointments(
          cleanTenantId,
          selectConversationsForAppointmentContext(list),
          tenantClients,
        );
        setAppointmentContextByConversationId(resolved);
      } catch {
        // Falha não-bloqueante: ações rápidas ainda permitem Agendar / Encaixe / Pausar IA
      }
    },
    [tenantId],
  );

  const refreshConversations = useCallback(async () => {
    const cleanTenantId = tenantId?.trim();
    if (!isPanelVisible || !cleanTenantId) {
      setConversations([]);
      setAppointmentContextByConversationId({});
      return;
    }

    setLoading(true);
    try {
      const res = await whatsappInboxService.listConversations(cleanTenantId, {
        status: 'open',
        limit: MAX_COCKPIT_CONVERSATIONS,
      });
      setSchemaUnavailable(res.schemaUnavailable);
      const sorted = sortConversationsByLastMessage(res.conversations);
      setConversations(sorted);
      void resolveAppointmentsForList(sorted);
    } catch {
      // Mantém estado atual sem quebrar a Agenda
    } finally {
      setLoading(false);
    }
  }, [isPanelVisible, tenantId, resolveAppointmentsForList]);

  useEffect(() => {
    if (!isPanelVisible || !tenantId?.trim()) {
      setConversations([]);
      setAppointmentContextByConversationId({});
      return;
    }

    void refreshConversations();

    const unsubscribe = whatsappInboxService.subscribeToInboxRealtime(tenantId.trim(), {
      onConversationUpsert: (incoming) => {
        setConversations((prev) => {
          const exists = prev.some((item) => item.id === incoming.id);
          if (incoming.status === 'archived') {
            return prev.filter((item) => item.id !== incoming.id);
          }
          const next = exists
            ? prev.map((item) => (item.id === incoming.id ? incoming : item))
            : [incoming, ...prev];
          return sortConversationsByLastMessage(next).slice(0, MAX_COCKPIT_CONVERSATIONS);
        });
      },
    });

    return () => {
      unsubscribe();
    };
  }, [isPanelVisible, tenantId, refreshConversations]);

  // Re-resolve apenas quando a lista de conversas muda de tamanho/IDs ou clientsHint atualiza
  const conversationIdsSignature = useMemo(
    () => selectConversationsForAppointmentContext(conversations).map((c) => `${c.id}:${c.client_id ?? ''}`).join('|'),
    [conversations],
  );

  useEffect(() => {
    if (!isPanelVisible || conversations.length === 0) return;
    void resolveAppointmentsForList(conversations);
  }, [isPanelVisible, conversationIdsSignature, resolveAppointmentsForList]);

  const toggleAiPause = useCallback(
    async (conversation: WhatsAppConversation): Promise<{ ok: boolean; error?: string }> => {
      const currentlyPaused = isConversationAiPaused(conversation);
      setTogglingAiId(conversation.id);
      try {
        const updated = await whatsappInboxService.toggleAiPause(
          conversation.id,
          !currentlyPaused,
        );
        setConversations((prev) =>
          prev.map((item) =>
            item.id === conversation.id
              ? {
                  ...item,
                  ai_paused_until: updated.ai_paused_until,
                  ai_pause_reason: updated.ai_pause_reason,
                }
              : item,
          ),
        );
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Não foi possível atualizar o status da IA.',
        };
      } finally {
        setTogglingAiId(null);
      }
    },
    [],
  );

  const totalUnreadCount = useMemo(
    () => conversations.reduce((sum, conv) => sum + (conv.unread_count || 0), 0),
    [conversations],
  );

  return {
    isPanelVisible,
    isCollapsed,
    setIsCollapsed,
    toggleCollapsed,
    conversations,
    appointmentContextByConversationId,
    totalUnreadCount,
    loading,
    schemaUnavailable,
    togglingAiId,
    toggleAiPause,
    refreshConversations,
  };
}
