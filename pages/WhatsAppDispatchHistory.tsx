import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  History,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  dailySummaryService,
  formatBrazilWhatsAppPhone,
} from '../services/dailySummaryService';
import type {
  DispatchHistoryCategory,
  DispatchHistoryPeriod,
  DispatchHistoryStatusFilter,
  UnifiedDispatchCursor,
  UnifiedDispatchHistoryItem,
} from '../src/types/dailySummary';
import WhatsAppHubTabs from '../components/whatsapp/WhatsAppHubTabs';
import Button from '../components/ui/Button';

const PAGE_SIZE = 20;

const CATEGORY_OPTIONS: Array<{ value: DispatchHistoryCategory; label: string }> = [
  { value: 'all', label: 'Todos' },
  { value: 'summaries', label: 'Resumos' },
  { value: 'alerts', label: 'Alertas' },
];

const STATUS_OPTIONS: Array<{ value: DispatchHistoryStatusFilter; label: string }> = [
  { value: 'all', label: 'Todos' },
  { value: 'sent', label: 'Enviado' },
  { value: 'pending', label: 'Pendente' },
  { value: 'failed', label: 'Falhou' },
];

const PERIOD_OPTIONS: Array<{ value: DispatchHistoryPeriod; label: string }> = [
  { value: 'today', label: 'Hoje' },
  { value: '7d', label: '7 dias' },
  { value: '30d', label: '30 dias' },
];

function formatDateTimeBrt(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '--';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

function renderStatusBadges(item: UnifiedDispatchHistoryItem) {
  if (item.statusGroup === 'sent') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="h-3 w-3" />
        Enviado
      </span>
    );
  }

  if (item.statusGroup === 'pending') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
        <Clock className="h-3 w-3" />
        Pendente
      </span>
    );
  }

  if (item.statusGroup === 'duplicate') {
    return (
      <span
        data-testid="badge-duplicate"
        className="inline-flex items-center gap-1 rounded-full bg-stone-500/15 border border-line px-2.5 py-0.5 text-[11px] font-semibold text-ink-soft"
      >
        Duplicado
      </span>
    );
  }

  if (item.statusGroup === 'unknown') {
    return (
      <span
        data-testid="badge-unknown-status"
        className="inline-flex items-center gap-1 rounded-full bg-stone-500/15 border border-line px-2.5 py-0.5 text-[11px] font-mono font-semibold text-ink-soft"
      >
        {item.rawStatus}
      </span>
    );
  }

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 border border-red-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-red-700 dark:text-red-400">
        <XCircle className="h-3 w-3" />
        Falhou
      </span>
      {item.isDeadLetter && (
        <span
          data-testid="badge-dead-letter"
          className="inline-flex items-center gap-1 rounded-full bg-night text-[#F4EFE6] border border-red-500/50 px-2 py-0.5 text-[10px] font-semibold"
        >
          Erro de Entrega
        </span>
      )}
    </div>
  );
}

const WhatsAppDispatchHistory: React.FC = () => {
  const { tenantId } = useAuth();

  const [category, setCategory] = useState<DispatchHistoryCategory>('all');
  const [status, setStatus] = useState<DispatchHistoryStatusFilter>('all');
  const [period, setPeriod] = useState<DispatchHistoryPeriod>('7d');

  const [items, setItems] = useState<UnifiedDispatchHistoryItem[]>([]);
  const [nextCursor, setNextCursor] = useState<UnifiedDispatchCursor | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(
    async (cursor: UnifiedDispatchCursor | null = null, append = false) => {
      if (!tenantId) {
        setLoading(false);
        return;
      }

      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const res = await dailySummaryService.listUnifiedDispatchHistory(tenantId, {
          category,
          status,
          period,
          limit: PAGE_SIZE,
          cursor,
        });
        setItems((prev) => {
          if (!append) return res.items;
          const seen = new Set(prev.map((row) => row.id));
          const fresh = res.items.filter((row) => !seen.has(row.id));
          return [...prev, ...fresh];
        });
        setHasMore(res.hasMore);
        setNextCursor(res.nextCursor);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Não foi possível carregar o histórico de envios.',
        );
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [tenantId, category, status, period],
  );

  useEffect(() => {
    setNextCursor(null);
    void loadHistory(null, false);
  }, [loadHistory]);

  const handleLoadMore = () => {
    if (!nextCursor || loadingMore) return;
    void loadHistory(nextCursor, true);
  };

  return (
    <div className="space-y-5">
      <header className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-11 w-11 rounded-xl bg-night text-[#B88A44] border border-[#B88A44]/40 flex items-center justify-center shrink-0 shadow-xs">
              <History className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-bold text-ink tracking-tight">Histórico de Envios</h1>
              <p className="text-xs text-ink-soft">
                Auditoria unificada dos resumos diários e alertas operacionais do Copiloto Gestor B2B.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              isLoading={loading}
              onClick={() => void loadHistory(null, false)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Atualizar
            </Button>
          </div>
        </div>

        <WhatsAppHubTabs activeTab="history" />
      </header>

      {/* Filtros V1: Categoria, Status, Período */}
      <section className="rounded-2xl border border-line bg-card p-4 shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider text-ink-soft block">
              Categoria
            </span>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  data-testid={`filter-category-${opt.value}`}
                  onClick={() => setCategory(opt.value)}
                  className={
                    category === opt.value
                      ? 'rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-night shadow-xs cursor-pointer'
                      : 'rounded-lg border border-line bg-background-light dark:bg-[#171411] px-3 py-1.5 text-xs font-semibold text-ink-soft hover:text-ink cursor-pointer'
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider text-ink-soft block">
              Status
            </span>
            <div className="flex flex-wrap gap-1.5">
              {STATUS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  data-testid={`filter-status-${opt.value}`}
                  onClick={() => setStatus(opt.value)}
                  className={
                    status === opt.value
                      ? 'rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-night shadow-xs cursor-pointer'
                      : 'rounded-lg border border-line bg-background-light dark:bg-[#171411] px-3 py-1.5 text-xs font-semibold text-ink-soft hover:text-ink cursor-pointer'
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider text-ink-soft block">
              Período
            </span>
            <div className="flex flex-wrap gap-1.5">
              {PERIOD_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  data-testid={`filter-period-${opt.value}`}
                  onClick={() => setPeriod(opt.value)}
                  className={
                    period === opt.value
                      ? 'rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-night shadow-xs cursor-pointer'
                      : 'rounded-lg border border-line bg-background-light dark:bg-[#171411] px-3 py-1.5 text-xs font-semibold text-ink-soft hover:text-ink cursor-pointer'
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          data-testid="history-load-error"
          className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-sm text-red-700 dark:text-red-300">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => void loadHistory(null, false)}
          >
            Tentar novamente
          </Button>
        </div>
      )}

      {/* Lista unificada */}
      <section className="rounded-2xl border border-line bg-card overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-line flex items-center justify-between text-xs text-ink-soft">
          <span>
            Exibindo <strong className="text-ink">{items.length}</strong> registro(s)
          </span>
          <span className="font-mono text-[11px]">Fuso: America/Sao_Paulo</span>
        </div>

        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-14 rounded-xl bg-cream/60 dark:bg-[#171411]" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <History className="h-7 w-7 mx-auto text-ink-soft opacity-60" />
            <p className="text-sm font-semibold text-ink">Nenhum envio encontrado</p>
            <p className="text-xs text-ink-soft">
              Ajuste os filtros de categoria, status ou período para consultar outros registros.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-line">
            {items.map((item) => (
              <div
                key={item.id}
                data-testid={`history-row-${item.id}`}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-cream/30 dark:hover:bg-[#171411]/60 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="h-9 w-9 rounded-xl border border-line bg-cream/60 dark:bg-[#171411] flex items-center justify-center shrink-0 text-[#B88A44]">
                    {item.category === 'summaries' ? (
                      <FileSpreadsheet className="h-4 w-4" />
                    ) : (
                      <BellRing className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink">{item.title}</span>
                      {renderStatusBadges(item)}
                    </div>
                    <p className="text-xs text-ink-soft">{item.subtitle}</p>
                    {item.recipientPhone && (
                      <p className="text-[11px] font-mono text-ink-soft">
                        Destino: {formatBrazilWhatsAppPhone(item.recipientPhone)}
                      </p>
                    )}
                    {item.errorMessage && (
                      <p className="text-[11px] text-red-600 dark:text-red-400 break-words">
                        Erro: {item.errorMessage}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 text-right shrink-0">
                  <span className="text-xs font-mono text-ink">
                    {formatDateTimeBrt(item.occurredAtIso)}
                  </span>
                  {item.providerMessageId && (
                    <span className="text-[10px] font-mono text-ink-soft truncate max-w-[160px]">
                      ID: {item.providerMessageId}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {hasMore && !loading && (
          <div className="p-4 border-t border-line flex justify-center">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              data-testid="btn-history-load-more"
              isLoading={loadingMore}
              onClick={handleLoadMore}
            >
              Carregar mais
            </Button>
          </div>
        )}
      </section>
    </div>
  );
};

export default WhatsAppDispatchHistory;
