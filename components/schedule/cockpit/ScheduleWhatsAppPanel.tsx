import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bot,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  MessageSquare,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  UserPlus,
  X,
} from 'lucide-react';
import {
  formatWhatsAppPhone,
  isConversationAiPaused,
  type WhatsAppConversation,
} from '../../../services/whatsappInboxService';
import type { ConversationAppointmentContext } from '../../../src/hooks/useScheduleWhatsAppCockpit';
import type {
  CockpitAppointmentSummary,
  CockpitSearchableClient,
} from '../../../src/utils/scheduleCockpitSearch';
import { normalizeAppointmentStatus } from '../../../shared/status/appointment';

export interface ScheduleWhatsAppPanelProps {
  isVisible: boolean;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  conversations: WhatsAppConversation[];
  appointmentContextByConversationId: Record<string, ConversationAppointmentContext>;
  totalUnreadCount: number;
  loading: boolean;
  schemaUnavailable: boolean;
  togglingAiId: string | null;
  onToggleAiPause: (conversation: WhatsAppConversation) => Promise<unknown>;
  onConfirmPresence: (appointment: CockpitAppointmentSummary) => void;
  onReschedule: (appointment: CockpitAppointmentSummary) => void;
  onScheduleNew: (payload: { client: CockpitSearchableClient | null; name: string; phone: string }) => void;
  onWalkIn: (payload: { client: CockpitSearchableClient | null; name: string; phone: string }) => void;
}

function formatConversationTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export const ScheduleWhatsAppPanel: React.FC<ScheduleWhatsAppPanelProps> = ({
  isVisible,
  isCollapsed,
  onToggleCollapse,
  conversations,
  appointmentContextByConversationId,
  totalUnreadCount,
  loading,
  schemaUnavailable,
  togglingAiId,
  onToggleAiPause,
  onConfirmPresence,
  onReschedule,
  onScheduleNew,
  onWalkIn,
}) => {
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);

  if (!isVisible) {
    return null;
  }

  const renderConversationList = (isMobile = false) => {
    if (schemaUnavailable) {
      return (
        <div className="p-4 text-center text-xs text-stone-400">
          Inbox WhatsApp aguardando provisionamento neste ambiente.
        </div>
      );
    }

    if (loading && conversations.length === 0) {
      return (
        <div className="p-4 text-center text-xs text-stone-400">
          Carregando conversas...
        </div>
      );
    }

    if (conversations.length === 0) {
      return (
        <div className="p-6 text-center text-xs text-stone-400">
          Nenhuma conversa aberta no momento.
        </div>
      );
    }

    return (
      <div className="divide-y divide-zinc-800/80">
        {conversations.map((conv) => {
          const aiPaused = isConversationAiPaused(conv);
          const ctx = appointmentContextByConversationId[conv.id];
          const client = ctx?.client ?? null;
          const nextApt = ctx?.nextAppointment ?? null;
          const aptStatus = nextApt ? normalizeAppointmentStatus(nextApt.status) : null;
          const isAlreadyConfirmed = aptStatus === 'confirmed' || aptStatus === 'in_progress';
          const displayName =
            conv.contact_name?.trim() ||
            client?.name ||
            formatWhatsAppPhone(conv.contact_phone);

          const contactPayload = {
            client,
            name: displayName,
            phone: conv.contact_phone,
          };

          return (
            <div key={conv.id} className="p-3 space-y-2 hover:bg-zinc-900/60 transition-colors">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-bold text-stone-100">
                      {displayName}
                    </span>
                    {conv.unread_count > 0 && (
                      <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-black text-zinc-950">
                        {conv.unread_count}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-stone-400">
                    {conv.last_message_preview || 'Sem prévia da mensagem'}
                  </p>
                </div>

                <div className="flex flex-col items-end gap-1 shrink-0">
                  <span className="text-[10px] text-stone-500">
                    {formatConversationTime(conv.last_message_at)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                      aiPaused
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    <Bot className="h-2.5 w-2.5" />
                    {aiPaused ? 'IA pausada' : 'IA ativa'}
                  </span>
                </div>
              </div>

              {/* Ações rápidas sem sair da agenda */}
              <div className="flex flex-wrap items-center gap-1.5">
                {nextApt ? (
                  <>
                    {!isAlreadyConfirmed && (
                      <button
                        type="button"
                        onClick={() => {
                          onConfirmPresence(nextApt);
                          if (isMobile) setIsMobileDrawerOpen(false);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Confirmar presença
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onReschedule(nextApt);
                        if (isMobile) setIsMobileDrawerOpen(false);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-zinc-800 border border-zinc-700 px-2 py-1 text-[11px] font-semibold text-stone-200 hover:border-[#B88A44]"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Remarcar
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onScheduleNew(contactPayload);
                      if (isMobile) setIsMobileDrawerOpen(false);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#B88A44]/20 border border-[#B88A44]/40 px-2 py-1 text-[11px] font-semibold text-[#B88A44] hover:bg-[#B88A44]/30"
                  >
                    <CalendarPlus className="h-3 w-3" />
                    Agendar
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onWalkIn(contactPayload);
                    if (isMobile) setIsMobileDrawerOpen(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-zinc-800 border border-zinc-700 px-2 py-1 text-[11px] font-semibold text-stone-200 hover:border-[#B88A44]"
                >
                  <UserPlus className="h-3 w-3" />
                  Encaixe
                </button>

                <button
                  type="button"
                  disabled={togglingAiId === conv.id}
                  onClick={() => void onToggleAiPause(conv)}
                  className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1 text-[11px] font-semibold text-stone-300 hover:border-amber-400 disabled:opacity-50"
                >
                  {aiPaused ? (
                    <>
                      <PlayCircle className="h-3 w-3 text-emerald-400" />
                      Retomar IA
                    </>
                  ) : (
                    <>
                      <PauseCircle className="h-3 w-3 text-amber-400" />
                      Pausar IA
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const mobileContent = (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setIsMobileDrawerOpen(true)}
        aria-label="Abrir conversas do WhatsApp"
        className="fixed bottom-36 right-4 z-40 inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-zinc-900/95 px-3.5 py-2.5 text-xs font-bold text-stone-100 shadow-lg backdrop-blur"
      >
        <MessageSquare className="h-4 w-4 text-emerald-400" />
        <span>WhatsApp</span>
        {totalUnreadCount > 0 && (
          <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-black text-zinc-950">
            {totalUnreadCount}
          </span>
        )}
      </button>

      {isMobileDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Conversas do WhatsApp"
        >
          <div className="flex h-full w-full max-w-sm flex-col bg-zinc-950 border-l border-zinc-800 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-emerald-400" />
                <span className="text-sm font-bold text-stone-100">
                  WhatsApp ({totalUnreadCount} não lidas)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileDrawerOpen(false)}
                aria-label="Fechar gaveta WhatsApp"
                className="rounded-lg p-1.5 text-stone-400 hover:bg-zinc-900 hover:text-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {renderConversationList(true)}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop: painel fixo recolhível à direita */}
      <aside
        aria-label="Painel WhatsApp da Agenda"
        className={`hidden lg:flex flex-col shrink-0 border-l border-zinc-800 bg-zinc-950/90 transition-all duration-200 ${
          isCollapsed ? 'w-12' : 'w-80 xl:w-96'
        }`}
      >
        {isCollapsed ? (
          <div className="flex flex-col items-center py-3 gap-3">
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Expandir conversas do WhatsApp"
              aria-label="Expandir painel WhatsApp"
              className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-stone-200 hover:border-[#B88A44] hover:text-[#B88A44]"
            >
              <ChevronLeft className="h-4 w-4" />
              {totalUnreadCount > 0 && (
                <span className="absolute -right-1 -top-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-emerald-500 px-1 text-[10px] font-black text-zinc-950">
                  {totalUnreadCount}
                </span>
              )}
            </button>
            <MessageSquare className="h-4 w-4 text-emerald-400" />
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between border-b border-zinc-800 px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-emerald-400" />
                <span className="text-xs font-bold uppercase tracking-wider text-stone-200">
                  WhatsApp
                </span>
                {totalUnreadCount > 0 && (
                  <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-black text-zinc-950">
                    {totalUnreadCount}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onToggleCollapse}
                title="Recolher painel WhatsApp"
                aria-label="Recolher painel WhatsApp"
                className="rounded-lg p-1 text-stone-400 hover:bg-zinc-900 hover:text-stone-100"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto max-h-[calc(100vh-180px)]">
              {renderConversationList(false)}
            </div>
          </>
        )}
      </aside>

      {/* Mobile: botão com contador de não lidas + gaveta via portal no body */}
      {typeof document !== 'undefined' ? createPortal(mobileContent, document.body) : mobileContent}
    </>
  );
};
