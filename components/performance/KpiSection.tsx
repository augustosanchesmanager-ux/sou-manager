import type React from 'react';
import MetricCard, { type MetricTrend } from '../ui/MetricCard';
import type {
  PerformanceDeltas,
  PerformanceTotals,
  PerformanceWindow,
} from '../../src/modules/performance/types';

const fmt = (value: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);

const fmtNumber = (value: number) => new Intl.NumberFormat('pt-BR').format(value);

const toTrend = (pct: number | null): MetricTrend | undefined => {
  if (pct === null || !Number.isFinite(pct)) return undefined;
  const normalized = Math.abs(pct) < 0.05 ? 0 : pct;
  return {
    direction: normalized > 0 ? 'up' : normalized < 0 ? 'down' : 'flat',
    label: `${normalized > 0 ? '+' : ''}${normalized
      .toFixed(1)
      .replace('.', ',')}%`,
  };
};

const baseHelper = (
  previousWindow: PerformanceWindow | null,
  pct: number | null,
): string | undefined => {
  if (!previousWindow) return undefined;
  if (pct === null) return 'sem base no período anterior';
  return 'vs período anterior';
};

const KpiSkeleton: React.FC = () => (
  <div
    aria-hidden="true"
    className="rounded-2xl border border-line bg-card p-5"
  >
    <div className="h-3 w-24 animate-pulse rounded bg-line/70" />
    <div className="mt-3 h-8 w-32 animate-pulse rounded bg-line/70" />
    <div className="mt-3 h-3 w-20 animate-pulse rounded bg-line/50" />
  </div>
);

interface KpiSectionProps {
  totals: PerformanceTotals | null;
  deltas: PerformanceDeltas | null;
  previousWindow: PerformanceWindow | null;
  loading: boolean;
}

const KpiSection: React.FC<KpiSectionProps> = ({
  totals,
  deltas,
  previousWindow,
  loading,
}) => {
  if (loading || !totals || !deltas) {
    return (
      <section
        aria-busy="true"
        aria-label="Indicadores do período"
        className="rounded-xl border border-line bg-card p-6 h-36 animate-pulse"
      />
    );
  }

  const revTrend = toTrend(deltas.revenuePct);

  return (
    <section
      aria-busy="false"
      aria-label="Indicadores do período"
      className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 sm:p-6 shadow-xs space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
        <div>
          <span className="text-xs font-semibold text-ink-soft block">Faturamento da Equipe</span>
          <div className="mt-1 flex items-baseline gap-2.5 flex-wrap">
            <span className="font-display text-[32px] sm:text-[40px] font-extrabold tabular-nums tracking-tight leading-none text-ink dark:text-white">
              {fmt(totals.totalRevenue)}
            </span>
            {revTrend && (
              <span
                className={`text-xs font-bold px-2 py-0.5 rounded-full tabular-nums ${
                  revTrend.direction === 'up'
                    ? 'bg-success/15 text-success'
                    : revTrend.direction === 'down'
                      ? 'bg-danger/15 text-danger'
                      : 'bg-cream text-ink-soft'
                }`}
              >
                {revTrend.label}
              </span>
            )}
          </div>
          <p className="mt-2 text-xs text-ink-soft">
            Caixa {fmt(totals.cashRevenue)} · Clube {fmt(totals.clubCreditVolume)}
          </p>
        </div>
      </div>

      <div className="border-t border-line dark:border-border-dark pt-4 grid grid-cols-3 gap-4">
        <div>
          <span className="text-xs text-ink-soft block">Atendimentos</span>
          <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink dark:text-white">
            {fmtNumber(totals.totalAttendances)}
          </span>
          <span className="text-xs text-ink-soft">
            {baseHelper(previousWindow, deltas.appointmentsPct) ?? 'comandas finalizadas'}
          </span>
        </div>
        <div>
          <span className="text-xs text-ink-soft block">Ticket médio</span>
          <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink dark:text-white">
            {fmt(totals.averageTicket)}
          </span>
          <span className="text-xs text-ink-soft">
            {baseHelper(previousWindow, deltas.averageTicketPct) ?? 'por atendimento'}
          </span>
        </div>
        <div>
          <span className="text-xs text-ink-soft block">Comissão</span>
          <span className="mt-1 block font-display text-lg font-bold tabular-nums text-primary-dark dark:text-primary">
            {fmt(totals.totalCommissions)}
          </span>
          <span className="text-xs text-ink-soft">
            Margem {fmt(totals.netMargin)} ({totals.netMarginPercent.toFixed(1).replace('.', ',')}%)
          </span>
        </div>
      </div>
    </section>
  );
};

export default KpiSection;
