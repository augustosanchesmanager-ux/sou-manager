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
      <div className="divide-y divide-slate-200 dark:divide-zinc-800/80">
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

          const initial = (displayName.trim()[0] || '?').toUpperCase();

          return (
            <div key={conv.id} className="px-3 py-2.5 space-y-2 hover:bg-slate-50 dark:hover:bg-zinc-900/60 transition-colors">
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-200 dark:border-zinc-800 bg-slate-100 dark:bg-zinc-900 text-[11px] font-bold text-slate-700 dark:text-stone-200">
                  {initial}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-xs font-semibold text-slate-900 dark:text-stone-100">
                      {displayName}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${
                          aiPaused
                            ? 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300'
                            : 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                        }`}
                      >
                        <Bot className="h-2.5 w-2.5" />
                        {aiPaused ? 'IA pausada' : 'IA ativa'}
                      </span>
                      <span className="text-[10px] tabular-nums text-slate-500 dark:text-stone-500">
                        {formatConversationTime(conv.last_message_at)}
                      </span>
                    </div>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-1.5">
                    <p className="min-w-0 flex-1 truncate text-[11px] text-slate-600 dark:text-stone-400">
                      {conv.last_message_preview || 'Sem prévia da mensagem'}
                    </p>
                    {conv.unread_count > 0 && (
                      <span className="inline-flex min-w-[18px] shrink-0 items-center justify-center rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-black text-white dark:text-zinc-950">
                        {conv.unread_count}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Ações rápidas sempre visíveis com alvo confortável para toque em tablet */}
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
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-500/30 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Confirmar presença
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onReschedule(nextApt);
                        if (isMobile) setIsMobileDrawerOpen(false);
                      }}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 px-2.5 py-1 text-[11px] font-semibold text-slate-800 dark:text-stone-200 hover:border-slate-400 dark:hover:border-zinc-500 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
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
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-amber-50 dark:bg-[#B88A44]/15 border border-amber-300 dark:border-[#B88A44]/35 px-2.5 py-1 text-[11px] font-semibold text-amber-900 dark:text-[#E8C889] hover:bg-amber-100 dark:hover:bg-[#B88A44]/25 cursor-pointer"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" />
                    Agendar
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onWalkIn(contactPayload);
                    if (isMobile) setIsMobileDrawerOpen(false);
                  }}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 px-2.5 py-1 text-[11px] font-semibold text-slate-800 dark:text-stone-200 hover:border-slate-400 dark:hover:border-zinc-500 cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Encaixe
                </button>

                <button
                  type="button"
                  disabled={togglingAiId === conv.id}
                  onClick={() => void onToggleAiPause(conv)}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-stone-300 hover:border-amber-400 disabled:opacity-50 cursor-pointer"
                >
                  {aiPaused ? (
                    <>
                      <PlayCircle className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      Retomar IA
                    </>
                  ) : (
                    <>
                      <PauseCircle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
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
    <div className="xl:hidden">
      <button
        type="button"
        onClick={() => setIsMobileDrawerOpen(true)}
        aria-label="Abrir conversas do WhatsApp"
        className="fixed bottom-44 right-4 z-40 inline-flex items-center gap-2 rounded-full border border-emerald-500/50 bg-white/95 dark:bg-zinc-900/95 px-3.5 py-2.5 text-xs font-bold text-slate-900 dark:text-stone-100 shadow-lg backdrop-blur cursor-pointer"
      >
        <MessageSquare className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
        <span>WhatsApp</span>
        {totalUnreadCount > 0 && (
          <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-black text-white dark:text-zinc-950">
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
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setIsMobileDrawerOpen(false);
            }
          }}
        >
          <div className="flex h-full w-full max-w-sm flex-col bg-white dark:bg-[#141412] border-l border-slate-200 dark:border-zinc-800 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-zinc-800 px-4 py-3">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span className="text-sm font-bold text-slate-900 dark:text-stone-100">
                  WhatsApp ({totalUnreadCount} não lidas)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileDrawerOpen(false)}
                aria-label="Fechar gaveta WhatsApp"
                className="rounded-lg p-1.5 text-slate-500 dark:text-stone-400 hover:bg-slate-100 dark:hover:bg-zinc-900 hover:text-slate-900 dark:hover:text-stone-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {renderConversationList(true)}
            </div>
            <a
              href="#/whatsapp-inbox"
              onClick={() => setIsMobileDrawerOpen(false)}
              className="flex items-center justify-between border-t border-slate-200 dark:border-zinc-800 px-4 py-3 text-xs font-semibold text-slate-700 dark:text-stone-300 hover:bg-slate-50 dark:hover:bg-zinc-900/70 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                <MessageSquare className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Ver todas as conversas
              </span>
              <ChevronRight className="h-3.5 w-3.5 text-slate-400 dark:text-stone-500" />
            </a>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop: painel fixo recolhível à direita em xl+ (evita rolagem horizontal em telas desktop compactas) */}
      <aside
        aria-label="Painel WhatsApp da Agenda"
        className={`hidden xl:flex flex-col shrink-0 rounded-xl border border-slate-200 dark:border-zinc-800/85 bg-white dark:bg-[#141412] shadow-xs dark:shadow-lg xl:sticky xl:top-4 overflow-hidden transition-all duration-200 ${
          isCollapsed ? 'w-12' : 'w-[272px] 2xl:w-[296px]'
        }`}
      >
        {isCollapsed ? (
          <div className="flex flex-col items-center py-3 gap-3">
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Expandir conversas do WhatsApp"
              aria-label="Expandir painel WhatsApp"
              className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-slate-700 dark:text-stone-200 hover:border-[#B88A44] hover:text-[#B88A44]"
            >
              <ChevronLeft className="h-4 w-4" />
              {totalUnreadCount > 0 && (
                <span className="absolute -right-1 -top-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-emerald-500 px-1 text-[10px] font-black text-white dark:text-zinc-950">
                  {totalUnreadCount}
                </span>
              )}
            </button>
            <MessageSquare className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-zinc-800 px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-stone-200">
                  WhatsApp
                </span>
                {totalUnreadCount > 0 && (
                  <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-black text-white dark:text-zinc-950">
                    {totalUnreadCount}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onToggleCollapse}
                title="Recolher painel WhatsApp"
                aria-label="Recolher painel WhatsApp"
                className="rounded-lg p-1 text-slate-500 dark:text-stone-400 hover:bg-slate-100 dark:hover:bg-zinc-900 hover:text-slate-900 dark:hover:text-stone-100"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto max-h-[calc(100vh-220px)]">
              {renderConversationList(false)}
            </div>
            <a
              href="#/whatsapp-inbox"
              className="flex items-center justify-between border-t border-slate-200 dark:border-zinc-800/80 px-3.5 py-2.5 text-xs font-medium text-slate-600 dark:text-stone-300 hover:bg-slate-50 dark:hover:bg-zinc-900/70 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                <MessageSquare className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Ver todas as conversas
              </span>
              <ChevronRight className="h-3.5 w-3.5 text-slate-400 dark:text-stone-500" />
            </a>
          </>
        )}
      </aside>

      {/* Mobile: botão com contador de não lidas + gaveta via portal no body */}
      {typeof document !== 'undefined' ? createPortal(mobileContent, document.body) : mobileContent}
    </>
  );
};
