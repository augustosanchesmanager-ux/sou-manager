import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Bot,
  Check,
  CheckCheck,
  Clock,
  ExternalLink,
  MessageSquare,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Search,
  Send,
  Smartphone,
  User,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { isManagerAccessRole, useAuth } from '../context/AuthContext';
import {
  whatsappEvolutionService,
  type TenantWhatsAppInstance,
} from '../services/whatsappEvolutionService';
import {
  countInboxAiStates,
  filterInboxConversations,
  formatAiPauseReasonLabel,
  formatWhatsAppPhone,
  getAiPauseExpiryDelayMs,
  isConversationAiPaused,
  sortConversationsByLastMessage,
  whatsappInboxService,
  type WhatsAppConversation,
  type WhatsAppConversationStatus,
  type WhatsAppInboxAiFilter,
  type WhatsAppMessage,
  type WhatsAppMessageDeliveryStatus,
} from '../services/whatsappInboxService';
import { generateWhatsAppLink } from '../src/utils/whatsappHub';
import Button from '../components/ui/Button';
import StatusBadge from '../components/ui/StatusBadge';
import WhatsAppHubTabs from '../components/whatsapp/WhatsAppHubTabs';

type FilterTab = WhatsAppConversationStatus | 'all';

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatConversationTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const isSameDay =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  if (isSameDay) {
    return formatMessageTime(iso);
  }
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
  }).format(date);
}

function getInitials(name: string | null, phone: string): string {
  const clean = (name || '').trim();
  if (clean) {
    const parts = clean.split(/\s+/).filter(Boolean);
    return parts.length >= 2
      ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
      : clean.slice(0, 2).toUpperCase();
  }
  const digits = phone.replace(/\D/g, '');
  return digits.slice(-2) || 'WA';
}

function renderDeliveryIcon(status: WhatsAppMessageDeliveryStatus) {
  switch (status) {
    case 'pending':
      return <Clock className="h-3 w-3 opacity-70" aria-label="Enviando" />;
    case 'sent':
      return <Check className="h-3 w-3 opacity-80" aria-label="Enviada" />;
    case 'delivered':
      return <CheckCheck className="h-3 w-3 opacity-80" aria-label="Entregue" />;
    case 'read':
      return <CheckCheck className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-label="Lida" />;
    case 'failed':
      return <AlertTriangle className="h-3 w-3 text-red-500" aria-label="Falha no envio" />;
  }
}

function getSenderBadge(senderType: WhatsAppMessage['sender_type']): { label: string; icon: React.ReactNode } {
  switch (senderType) {
    case 'ai_agent':
      return { label: 'Agente IA', icon: <Bot className="h-3 w-3" /> };
    case 'human_panel':
      return { label: 'Painel SMG', icon: <User className="h-3 w-3" /> };
    case 'human_phone':
      return { label: 'Celular da Unidade', icon: <Smartphone className="h-3 w-3" /> };
    default:
      return { label: 'Cliente', icon: <User className="h-3 w-3" /> };
  }
}

function getMediaPlaceholder(msg: WhatsAppMessage): string {
  switch (msg.message_type) {
    case 'audio': {
      const secs =
        msg.media_metadata && typeof msg.media_metadata.seconds === 'number'
          ? ` (${msg.media_metadata.seconds}s)`
          : '';
      return `Mensagem de áudio${secs}`;
    }
    case 'image':
      return 'Imagem recebida';
    case 'video':
      return 'Vídeo recebido';
    case 'document': {
      const fileName =
        msg.media_metadata && typeof msg.media_metadata.fileName === 'string'
          ? `: ${msg.media_metadata.fileName}`
          : '';
      return `Documento${fileName}`;
    }
    case 'sticker':
      return 'Figurinha';
    default:
      return 'Mensagem multimídia';
  }
}

const WhatsAppInbox: React.FC = () => {
  const { tenantId, accessRole } = useAuth();
  const canConfigureConnection = isManagerAccessRole(accessRole);

  const [instance, setInstance] = useState<TenantWhatsAppInstance | null>(null);
  const [conversations, setConversations] = useState<WhatsAppConversation[]>([]);
  const [schemaUnavailable, setSchemaUnavailable] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [filterTab, setFilterTab] = useState<FilterTab>('open');
  const [aiFilter, setAiFilter] = useState<WhatsAppInboxAiFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [aiClockNowMs, setAiClockNowMs] = useState<number>(() => Date.now());
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);

  const [messages, setMessages] = useState<WhatsAppMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);

  const [draftText, setDraftText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<'pause' | 'archive' | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'info' | 'error' | 'success';
    text: string;
  } | null>(null);

  const selectedIdRef = useRef<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    selectedIdRef.current = selectedConversationId;
  }, [selectedConversationId]);

  const loadInboxHeaderAndList = useCallback(async () => {
    if (!tenantId) return;
    setLoadingList(true);
    setListError(null);
    try {
      const [instRecord, listRes] = await Promise.all([
        whatsappEvolutionService.getTenantInstance(tenantId).catch(() => null),
        whatsappInboxService.listConversations(tenantId, { status: 'all', limit: 150 }),
      ]);
      setInstance(instRecord);
      setSchemaUnavailable(listRes.schemaUnavailable);
      setConversations(sortConversationsByLastMessage(listRes.conversations));
    } catch (error) {
      setListError(
        error instanceof Error ? error.message : 'Não foi possível carregar as conversas do WhatsApp.',
      );
    } finally {
      setLoadingList(false);
    }
  }, [tenantId]);

  useEffect(() => {
    void loadInboxHeaderAndList();
  }, [loadInboxHeaderAndList]);

  // Realtime subscription scoped strictly to tenantId
  useEffect(() => {
    if (!tenantId || schemaUnavailable) return;

    const unsubscribe = whatsappInboxService.subscribeToInboxRealtime(tenantId, {
      onConversationUpsert: (incoming) => {
        setConversations((prev) => {
          const exists = prev.some((item) => item.id === incoming.id);
          const next = exists
            ? prev.map((item) => (item.id === incoming.id ? incoming : item))
            : [incoming, ...prev];
          return sortConversationsByLastMessage(next);
        });
      },
      onMessageInsert: (incoming) => {
        if (incoming.conversation_id !== selectedIdRef.current) return;
        setMessages((prev) => {
          if (prev.some((m) => m.id === incoming.id)) return prev;
          return [...prev, incoming];
        });
      },
      onMessageUpdate: (updated) => {
        if (updated.conversation_id !== selectedIdRef.current) return;
        setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      },
    });

    return () => {
      unsubscribe();
    };
  }, [tenantId, schemaUnavailable]);

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.id === selectedConversationId) ?? null,
    [conversations, selectedConversationId],
  );

  // Load thread messages and mark read when selecting a conversation
  useEffect(() => {
    if (!tenantId || !selectedConversationId) {
      setMessages([]);
      setMessagesError(null);
      return;
    }

    let cancelled = false;
    setLoadingMessages(true);
    setMessagesError(null);
    setSendError(null);

    const loadThread = async () => {
      try {
        const list = await whatsappInboxService.listMessages(tenantId, selectedConversationId, {
          limit: 120,
        });
        if (!cancelled) {
          setMessages(list);
        }
      } catch (error) {
        if (!cancelled) {
          setMessagesError(
            error instanceof Error ? error.message : 'Falha ao carregar o histórico de mensagens.',
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingMessages(false);
        }
      }
    };

    void loadThread();

    const currentConv = conversations.find((c) => c.id === selectedConversationId);
    if (currentConv && currentConv.unread_count > 0) {
      void whatsappInboxService
        .markConversationRead(selectedConversationId)
        .then(() => {
          if (!cancelled) {
            setConversations((prev) =>
              prev.map((c) => (c.id === selectedConversationId ? { ...c, unread_count: 0 } : c)),
            );
          }
        })
        .catch(() => {
          // Non-blocking: realtime / next reload will synchronize unread state.
        });
    }

    return () => {
      cancelled = true;
    };
  }, [tenantId, selectedConversationId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, selectedConversationId]);

  useEffect(() => {
    // Use the current wall clock, not aiClockNowMs: the displayed clock stops
    // advancing while no pause is pending, so basing the delay on it would
    // include the whole idle period if a pause arrives later via Realtime.
    const nowMs = Date.now();
    setAiClockNowMs((previousMs) =>
      Math.abs(nowMs - previousMs) >= 1000 ? nowMs : previousMs,
    );

    const delayMs = getAiPauseExpiryDelayMs(conversations, nowMs);
    if (delayMs === null) return undefined;

    const timer = window.setTimeout(() => {
      setAiClockNowMs(Date.now());
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [conversations, aiClockNowMs]);

  const aiStateCounts = useMemo(
    () => countInboxAiStates(conversations, filterTab, aiClockNowMs),
    [conversations, filterTab, aiClockNowMs],
  );

  const filteredConversations = useMemo(
    () =>
      filterInboxConversations(conversations, {
        statusTab: filterTab,
        aiFilter,
        searchQuery,
        nowMs: aiClockNowMs,
      }),
    [conversations, filterTab, aiFilter, searchQuery, aiClockNowMs],
  );

  const totalUnread = useMemo(
    () => conversations.reduce((sum, c) => sum + (c.status === 'open' ? c.unread_count || 0 : 0), 0),
    [conversations],
  );

  const isConnected = instance?.status === 'connected';
  const aiPaused = isConversationAiPaused(selectedConversation);

  const handleToggleAiPause = async () => {
    if (!selectedConversation) return;
    setActionBusy('pause');
    setFeedbackBanner(null);
    const nextPaused = !aiPaused;
    try {
      const res = await whatsappInboxService.toggleAiPause(selectedConversation.id, nextPaused);
      setConversations((prev) =>
        prev.map((c) =>
          c.id === selectedConversation.id
            ? {
                ...c,
                ai_paused_until: res.ai_paused_until,
                ai_pause_reason: res.ai_pause_reason,
              }
            : c,
        ),
      );
      setFeedbackBanner({
        type: 'success',
        text: nextPaused
          ? 'Agente IA pausado nesta conversa. Você está no comando.'
          : 'Agente IA retomado nesta conversa.',
      });
    } catch (error) {
      setFeedbackBanner({
        type: 'error',
        text: error instanceof Error ? error.message : 'Não foi possível alterar o status da IA.',
      });
    } finally {
      setActionBusy(null);
    }
  };

  const handleToggleArchive = async () => {
    if (!selectedConversation) return;
    setActionBusy('archive');
    setFeedbackBanner(null);
    const nextArchived = selectedConversation.status !== 'archived';
    try {
      const res = await whatsappInboxService.archiveConversation(
        selectedConversation.id,
        nextArchived,
      );
      setConversations((prev) =>
        prev.map((c) =>
          c.id === selectedConversation.id
            ? { ...c, status: res.status, unread_count: nextArchived ? 0 : c.unread_count }
            : c,
        ),
      );
      setFeedbackBanner({
        type: 'info',
        text: nextArchived ? 'Conversa arquivada.' : 'Conversa reaberta na caixa de entrada.',
      });
    } catch (error) {
      setFeedbackBanner({
        type: 'error',
        text: error instanceof Error ? error.message : 'Não foi possível arquivar a conversa.',
      });
    } finally {
      setActionBusy(null);
    }
  };

  const handleSendMessage = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!selectedConversation) return;
    const text = draftText.trim();
    if (!text || sending) return;

    setSending(true);
    setSendError(null);
    try {
      const res = await whatsappInboxService.sendMessage(selectedConversation.id, text);
      if (!res.ok) {
        setSendError(res.error || 'Falha ao enviar mensagem pelo WhatsApp.');
        return;
      }

      setDraftText('');
      if (res.message) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === res.message!.id)) return prev;
          return [...prev, res.message!];
        });
      }
      if (res.aiPausedUntil) {
        setConversations((prev) =>
          sortConversationsByLastMessage(
            prev.map((c) =>
              c.id === selectedConversation.id
                ? {
                    ...c,
                    ai_paused_until: res.aiPausedUntil ?? c.ai_paused_until,
                    ai_pause_reason: 'human_reply',
                    last_message_at: res.message?.created_at ?? new Date().toISOString(),
                    last_message_preview: text.slice(0, 140),
                    unread_count: 0,
                  }
                : c,
            ),
          ),
        );
      }
    } finally {
      setSending(false);
    }
  };

  const handleComposerKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSendMessage();
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <header className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-3">
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink dark:text-white tracking-tight">
                Inbox WhatsApp
              </h1>
              <span
                className={`font-display text-2xl font-extrabold tabular-nums leading-none ${
                  totalUnread > 0 ? 'text-primary-dark dark:text-primary' : 'text-ink-soft'
                }`}
              >
                {totalUnread}
              </span>
              <span className="text-xs text-ink-soft">
                {totalUnread === 1 ? 'não lida' : 'não lidas'} · {isConnected ? 'Conectado' : 'Desconectado'}
              </span>
            </div>
            <p className="text-sm text-ink-soft mt-1">
              Atendimento em tempo real da barbearia com controle de pausa do assistente.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canConfigureConnection && (
              <Link
                to="/ecosystem?tab=integrations"
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                  !isConnected
                    ? 'bg-primary hover:bg-primary-dark text-night shadow-xs'
                    : 'border border-line dark:border-border-dark bg-card dark:bg-card-dark text-ink dark:text-white hover:border-primary/40'
                }`}
              >
                {isConnected ? (
                  <Wifi className="h-3.5 w-3.5 text-success" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5" />
                )}
                {isConnected ? 'Conexão QR Code' : 'Conectar WhatsApp'}
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            )}

            <Button
              type="button"
              size="sm"
              variant="secondary"
              isLoading={loadingList}
              onClick={() => void loadInboxHeaderAndList()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Atualizar
            </Button>
          </div>
        </div>

        <WhatsAppHubTabs activeTab="inbox" />
      </header>

      {/* Disconnected fallback banner */}
      {!loadingList && !isConnected && !schemaUnavailable && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/35 bg-amber-500/[0.06] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-ink dark:text-white">
              WhatsApp desconectado no momento. O histórico permanece acessível e você pode abrir conversas manualmente.
            </p>
          </div>
          {canConfigureConnection && (
            <Link
              to="/ecosystem?tab=integrations"
              className="shrink-0 font-bold text-primary-dark dark:text-primary hover:underline"
            >
              Conectar via QR Code →
            </Link>
          )}
        </div>
      )}

      {/* Pending activation graceful state (zero dev jargon) */}
      {schemaUnavailable ? (
        <section className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <MessageSquare className="h-5 w-5 text-ink-soft shrink-0" />
            <p className="text-sm text-ink-soft">
              <strong className="text-ink dark:text-white">Inbox WhatsApp em preparação</strong> — as conversas aparecerão aqui assim que o recurso estiver ativado na unidade.
            </p>
          </div>
          {canConfigureConnection && (
            <Link
              to="/ecosystem?tab=integrations"
              className="px-4 py-2 rounded-xl border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark text-xs font-semibold text-ink dark:text-white hover:border-primary/40 shrink-0"
            >
              Ver integrações
            </Link>
          )}
        </section>
      ) : (
        <section className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark overflow-hidden shadow-xs grid grid-cols-1 lg:grid-cols-12 h-[calc(100vh-14rem)] min-h-[540px]">
          {/* Left Pane — Conversation List */}
          <aside
            className={`lg:col-span-4 border-r border-line flex flex-col min-h-0 ${
              selectedConversationId ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <div className="p-3 border-b border-line space-y-2.5 bg-cream/60">
              <div className="relative">
                <Search className="h-4 w-4 text-ink-soft absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  data-testid="inbox-search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por nome, telefone ou mensagem..."
                  aria-label="Buscar conversas"
                  className="w-full rounded-xl border border-line bg-card pl-9 pr-8 py-2 text-xs text-ink placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
                {searchQuery && (
                  <button
                    type="button"
                    data-testid="inbox-search-clear"
                    onClick={() => setSearchQuery('')}
                    aria-label="Limpar busca"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-ink-soft hover:text-ink"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1 rounded-xl bg-card p-1 border border-line text-xs">
                {(
                  [
                    { id: 'open', label: 'Abertas' },
                    { id: 'archived', label: 'Arquivadas' },
                    { id: 'all', label: 'Todas' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`inbox-status-tab-${tab.id}`}
                    onClick={() => setFilterTab(tab.id)}
                    className={`rounded-lg py-1.5 font-semibold transition-colors ${
                      filterTab === tab.id
                        ? 'bg-primary text-night shadow-xs'
                        : 'text-ink-soft hover:text-ink'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div
                className="flex flex-wrap items-center gap-1.5 text-[11px]"
                role="group"
                aria-label="Filtrar por estado da IA"
              >
                {(
                  [
                    { id: 'all', label: `Todos (${aiStateCounts.total})` },
                    { id: 'ai_active', label: `IA Ativa (${aiStateCounts.aiActive})` },
                    { id: 'ai_paused', label: `Pausadas (${aiStateCounts.aiPaused})` },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    data-testid={`inbox-ai-filter-${pill.id}`}
                    aria-pressed={aiFilter === pill.id}
                    onClick={() => setAiFilter(pill.id)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                      aiFilter === pill.id
                        ? 'bg-night text-[#F4EFE6] border border-[#B88A44]/50 shadow-xs'
                        : 'border border-line bg-card text-ink-soft hover:text-ink'
                    }`}
                  >
                    {pill.id === 'ai_active' && <Bot className="h-3 w-3 text-[#B88A44]" />}
                    {pill.id === 'ai_paused' && <PauseCircle className="h-3 w-3 text-amber-600" />}
                    <span>{pill.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-line">
              {loadingList ? (
                <div className="p-6 text-center text-xs text-ink-soft">Carregando conversas...</div>
              ) : listError ? (
                <div className="p-5 text-center space-y-2">
                  <p className="text-xs text-red-600">{listError}</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => void loadInboxHeaderAndList()}
                  >
                    Tentar novamente
                  </Button>
                </div>
              ) : filteredConversations.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <MessageSquare className="h-8 w-8 text-ink-soft/50 mx-auto" />
                  <p className="text-sm font-semibold text-ink">Nenhuma conversa encontrada</p>
                  <p className="text-xs text-ink-soft">
                    {searchQuery || aiFilter !== 'all'
                      ? 'Nenhuma conversa corresponde aos filtros ativos.'
                      : 'Novas mensagens recebidas no WhatsApp da barbearia aparecerão aqui em tempo real.'}
                  </p>
                  {(searchQuery || aiFilter !== 'all') && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      data-testid="inbox-reset-filters"
                      onClick={() => {
                        setSearchQuery('');
                        setAiFilter('all');
                      }}
                    >
                      Limpar filtros
                    </Button>
                  )}
                </div>
              ) : (
                filteredConversations.map((conv) => {
                  const isSelected = conv.id === selectedConversationId;
                  const convPaused = isConversationAiPaused(conv);
                  const displayName = conv.contact_name || formatWhatsAppPhone(conv.contact_phone);
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => setSelectedConversationId(conv.id)}
                      className={`w-full text-left p-3.5 flex items-start gap-3 transition-colors ${
                        isSelected ? 'bg-gold-pale/70' : 'hover:bg-cream/60'
                      }`}
                    >
                      <div className="h-10 w-10 rounded-full bg-primary/15 border border-primary/30 text-ink font-bold text-xs flex items-center justify-center shrink-0">
                        {getInitials(conv.contact_name, conv.contact_phone)}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-ink truncate">
                            {displayName}
                          </span>
                          <span className="text-[11px] text-ink-soft shrink-0">
                            {formatConversationTimestamp(conv.last_message_at)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs text-ink-soft truncate">
                            {conv.last_message_preview || 'Sem prévia disponível'}
                          </p>
                          {conv.unread_count > 0 && (
                            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-bold text-night shrink-0">
                              {conv.unread_count}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 pt-0.5">
                          {convPaused ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                              <PauseCircle className="h-3 w-3" />
                              IA Pausada
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
                              <Bot className="h-3 w-3" />
                              IA Pronta
                            </span>
                          )}
                          {conv.status === 'archived' && (
                            <span className="inline-flex items-center rounded-md bg-line/60 px-1.5 py-0.5 text-[10px] font-medium text-ink-soft">
                              Arquivada
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right Pane — Active Thread */}
          <main
            className={`lg:col-span-8 flex flex-col min-h-0 bg-cream/30 ${
              selectedConversationId ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {!selectedConversation ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
                <div className="h-14 w-14 rounded-2xl bg-gold-pale border border-primary/30 flex items-center justify-center">
                  <MessageSquare className="h-7 w-7 text-primary" />
                </div>
                <h2 className="text-base font-bold text-ink">Selecione uma conversa</h2>
                <p className="text-xs text-ink-soft max-w-sm">
                  Escolha um cliente na lista à esquerda para acompanhar o atendimento em tempo real,
                  responder diretamente ou pausar/retomar o Agente IA.
                </p>
              </div>
            ) : (
              <>
                {/* Thread Header */}
                <div className="p-3.5 border-b border-line bg-card flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => setSelectedConversationId(null)}
                      aria-label="Voltar para lista de conversas"
                      className="lg:hidden rounded-lg p-1.5 text-ink-soft hover:bg-cream"
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                    <div className="h-9 w-9 rounded-full bg-primary/15 border border-primary/30 text-ink font-bold text-xs flex items-center justify-center shrink-0">
                      {getInitials(selectedConversation.contact_name, selectedConversation.contact_phone)}
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold text-ink truncate">
                        {selectedConversation.contact_name ||
                          formatWhatsAppPhone(selectedConversation.contact_phone)}
                      </h2>
                      <p className="text-[11px] font-mono text-ink-soft truncate">
                        {formatWhatsAppPhone(selectedConversation.contact_phone)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      status={aiPaused ? 'paused' : 'active'}
                      customLabel={
                        aiPaused
                          ? `IA Pausada · ${formatAiPauseReasonLabel(selectedConversation.ai_pause_reason)}`
                          : 'IA Ativa'
                      }
                      size="sm"
                    />

                    <Button
                      type="button"
                      size="sm"
                      variant={aiPaused ? 'primary' : 'secondary'}
                      isLoading={actionBusy === 'pause'}
                      onClick={() => void handleToggleAiPause()}
                    >
                      {aiPaused ? (
                        <>
                          <PlayCircle className="h-3.5 w-3.5" />
                          Retomar IA
                        </>
                      ) : (
                        <>
                          <PauseCircle className="h-3.5 w-3.5" />
                          Pausar IA
                        </>
                      )}
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      isLoading={actionBusy === 'archive'}
                      onClick={() => void handleToggleArchive()}
                    >
                      {selectedConversation.status === 'archived' ? (
                        <>
                          <ArchiveRestore className="h-3.5 w-3.5" />
                          Reabrir
                        </>
                      ) : (
                        <>
                          <Archive className="h-3.5 w-3.5" />
                          Arquivar
                        </>
                      )}
                    </Button>

                    <a
                      href={generateWhatsAppLink(selectedConversation.contact_phone, '')}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Abrir no WhatsApp Web (fallback manual)"
                      className="inline-flex items-center gap-1 rounded-xl border border-line bg-card px-2.5 py-1.5 text-xs font-semibold text-ink-soft hover:text-ink hover:bg-cream transition-colors"
                    >
                      wa.me
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>

                {feedbackBanner && (
                  <div
                    role="status"
                    className={`px-4 py-2 text-xs border-b border-line flex items-center justify-between ${
                      feedbackBanner.type === 'error'
                        ? 'bg-red-500/10 text-red-700 dark:text-red-300'
                        : feedbackBanner.type === 'success'
                          ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                          : 'bg-gold-pale/60 text-ink'
                    }`}
                  >
                    <span>{feedbackBanner.text}</span>
                    <button
                      type="button"
                      onClick={() => setFeedbackBanner(null)}
                      className="font-bold opacity-70 hover:opacity-100"
                    >
                      ×
                    </button>
                  </div>
                )}

                {/* Messages Stream */}
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {loadingMessages ? (
                    <div className="py-12 text-center text-xs text-ink-soft">
                      Carregando histórico da conversa...
                    </div>
                  ) : messagesError ? (
                    <div className="py-12 text-center text-xs text-red-600">{messagesError}</div>
                  ) : messages.length === 0 ? (
                    <div className="py-12 text-center text-xs text-ink-soft">
                      Nenhuma mensagem registrada ainda nesta conversa.
                    </div>
                  ) : (
                    messages.map((msg) => {
                      const isOutbound = msg.direction === 'outbound';
                      const sender = getSenderBadge(msg.sender_type);
                      const bubbleClass = !isOutbound
                        ? 'bg-card border border-line text-ink rounded-tl-sm'
                        : msg.sender_type === 'ai_agent'
                          ? 'bg-gold-pale border border-primary/35 text-ink rounded-tr-sm'
                          : msg.sender_type === 'human_phone'
                            ? 'bg-amber-50 dark:bg-amber-950/30 border border-amber-500/30 text-ink rounded-tr-sm'
                            : 'bg-primary/15 border border-primary/40 text-ink rounded-tr-sm';

                      return (
                        <div
                          key={msg.id}
                          className={`flex ${isOutbound ? 'justify-end' : 'justify-start'}`}
                        >
                          <div className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-3.5 py-2.5 shadow-2xs ${bubbleClass}`}>
                            <div className="flex items-center gap-1.5 text-[10px] font-semibold text-ink-soft mb-1">
                              {sender.icon}
                              <span>{sender.label}</span>
                            </div>

                            {msg.message_type !== 'text' && (
                              <div className="mb-1 inline-flex items-center rounded-md bg-black/5 dark:bg-white/10 px-2 py-0.5 text-[11px] font-medium text-ink">
                                {getMediaPlaceholder(msg)}
                              </div>
                            )}

                            {msg.body && (
                              <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
                                {msg.body}
                              </p>
                            )}

                            <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-ink-soft">
                              <span>{formatMessageTime(msg.created_at)}</span>
                              {isOutbound && renderDeliveryIcon(msg.delivery_status)}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Composer */}
                <form
                  onSubmit={(e) => void handleSendMessage(e)}
                  className="p-3 border-t border-line bg-card space-y-2"
                >
                  {sendError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300 flex items-center gap-2"
                    >
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>{sendError}</span>
                    </div>
                  )}

                  <div className="flex items-end gap-2">
                    <textarea
                      rows={2}
                      value={draftText}
                      onChange={(e) => setDraftText(e.target.value)}
                      onKeyDown={handleComposerKeyDown}
                      disabled={!isConnected || sending}
                      placeholder={
                        isConnected
                          ? 'Digite sua resposta... (Enter envia · Shift+Enter quebra linha · Responder pausa a IA automaticamente)'
                          : 'Conecte o WhatsApp da unidade para responder diretamente pelo painel.'
                      }
                      aria-label="Mensagem para o cliente"
                      className="flex-1 resize-none rounded-xl border border-line bg-cream/60 px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60"
                    />
                    <Button
                      type="submit"
                      isLoading={sending}
                      disabled={!isConnected || !draftText.trim() || sending}
                    >
                      <Send className="h-4 w-4" />
                      Enviar
                    </Button>
                  </div>
                </form>
              </>
            )}
          </main>
        </section>
      )}
    </div>
  );
};

export default WhatsAppInbox;
