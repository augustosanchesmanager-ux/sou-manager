import React, { useMemo, useState, useRef, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useThemeOptional } from '../../context/ThemeContext';
import { isHolidaySeason as checkHolidaySeason } from '../../src/lib/theme/seasonalTheme';
import { getBusinessLabels } from '../../src/lib/apps/businessLabels';
import type { DashboardPeriod, DashboardMetrics } from '../../src/modules/dashboard';
import { getTimeOfDayGreeting, formatDateInSaoPaulo } from '../../src/modules/dashboard/timezone';
import { formatCurrency } from '../../shared/format/currency';

interface DashboardHeaderProps {
  appSlug?: string | null;
  period: DashboardPeriod;
  onPeriodChange: (period: DashboardPeriod) => void;
  openComandasCount: number;
  pendingAppointmentsCount: number;
  returningClientsCount: number;
  todayKpis?: {
    totalToday: number;
    faturamento: number;
    emAtendimento: number;
    pendentes: number;
    cancelados: number;
    concluidos: number;
  } | null;
  metrics?: DashboardMetrics;
  onKpiClick?: (type: string) => void;
  onNewAppointment: () => void;
  onOpenCheckout: () => void;
  onOpenComandas: () => void;
  onOpenSmartReturn: () => void;
  onOpenCash?: () => void;
  onCloseCash?: () => void;
  onOpenActivityTimeline?: () => void;
  onOpenBarberStatement?: () => void;
}

const PERIOD_LABELS: Record<DashboardPeriod, string> = {
  today: 'Hoje',
  yesterday: 'Ontem',
  week: 'Esta semana',
  month: 'Este mês',
};

const PERIOD_HINTS: Record<DashboardPeriod, string> = {
  today: 'vs. ontem',
  yesterday: 'vs. dia anterior',
  week: 'vs. semana anterior',
  month: 'vs. mês anterior',
};

export const DashboardHeader: React.FC<DashboardHeaderProps> = ({
  appSlug,
  period,
  onPeriodChange,
  openComandasCount,
  pendingAppointmentsCount,
  returningClientsCount,
  todayKpis,
  metrics,
  onKpiClick,
  onNewAppointment,
  onOpenCheckout,
  onOpenComandas,
  onOpenSmartReturn,
  onOpenCash,
  onCloseCash,
  onOpenActivityTimeline,
  onOpenBarberStatement,
}) => {
  const { user } = useAuth();
  const themeContext = useThemeOptional();
  const isHolidaySeason = themeContext?.isHolidaySeason ?? checkHolidaySeason();
  const [isPeriodOpen, setIsPeriodOpen] = useState(false);
  const [isCashMenuOpen, setIsCashMenuOpen] = useState(false);
  const cashMenuRef = useRef<HTMLDivElement>(null);
  const periodMenuRef = useRef<HTMLDivElement>(null);

  const labels = getBusinessLabels(appSlug);
  const isEsteticaApp = appSlug === 'estetica';

  const greeting = useMemo(() => getTimeOfDayGreeting(), []);
  const todayFormatted = useMemo(() => formatDateInSaoPaulo(new Date(), { weekday: 'long', day: 'numeric', month: 'long' }), []);

  const firstName = user?.user_metadata?.first_name || user?.email?.split('@')[0] || 'gestor';
  const displayName = firstName.charAt(0).toUpperCase() + firstName.slice(1);

  // Close menus on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (cashMenuRef.current && !cashMenuRef.current.contains(e.target as Node)) {
        setIsCashMenuOpen(false);
      }
      if (periodMenuRef.current && !periodMenuRef.current.contains(e.target as Node)) {
        setIsPeriodOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const focusMetrics = [
    {
      label: isEsteticaApp ? `${labels.orderPlural} abertos` : 'Comandas abertas',
      value: openComandasCount,
      icon: 'receipt_long',
      tone: 'text-primary',
      onClick: onOpenComandas,
      ariaLabel: `Ver ${openComandasCount} comandas abertas`,
    },
    {
      label: isEsteticaApp ? 'Atendimentos pendentes' : 'Agendamentos pendentes',
      value: pendingAppointmentsCount,
      icon: 'pending_actions',
      tone: 'text-amber-400',
      onClick: onNewAppointment,
      ariaLabel: `Ver ${pendingAppointmentsCount} agendamentos pendentes`,
    },
    {
      label: isEsteticaApp ? 'Clientes para retorno' : 'Retornos sugeridos',
      value: returningClientsCount,
      icon: 'person_search',
      tone: 'text-emerald-400',
      onClick: onOpenSmartReturn,
      ariaLabel: `Ver ${returningClientsCount} retornos sugeridos`,
    },
  ];

  const renderDeltaBadge = (growth: number | undefined) => {
    if (typeof growth !== 'number' || isNaN(growth)) return null;
    const isPositive = growth > 0;
    const isZero = Math.abs(growth) < 0.1;

    if (isZero) {
      return (
        <span className="text-[9px] font-semibold text-ink-soft">0%</span>
      );
    }

    return (
      <span
        className={`inline-flex items-center text-[9px] font-bold ${
          isPositive ? 'text-emerald-500 dark:text-emerald-400' : 'text-rose-500 dark:text-rose-400'
        }`}
      >
        <span className="material-symbols-outlined text-[10px] leading-none">
          {isPositive ? 'arrow_upward' : 'arrow_downward'}
        </span>
        {Math.abs(growth).toFixed(0)}%
      </span>
    );
  };

  const dominantRevenue = period === 'today'
    ? (todayKpis?.faturamento ?? metrics?.revenue ?? 0)
    : (metrics?.revenue ?? 0);

  const dominantLabel = period === 'today'
    ? 'Faturamento do dia'
    : `Faturamento · ${PERIOD_LABELS[period]}`;

  const subordinateKpis = useMemo(() => {
    if (period === 'today') {
      if (!todayKpis && !metrics) return null;
      return [
        {
          key: 'totalToday',
          label: 'Hoje',
          value: String(todayKpis?.totalToday ?? metrics?.todayAppointments ?? 0),
          tone: 'text-ink dark:text-white',
          delta: metrics?.appointmentsGrowth,
        },
        {
          key: 'emAtendimento',
          label: 'Na cadeira',
          value: String(todayKpis?.emAtendimento ?? 0),
          tone: 'text-primary-dark dark:text-primary',
        },
        {
          key: 'pendentes',
          label: 'Pendentes',
          value: String(todayKpis?.pendentes ?? 0),
          tone: (todayKpis?.pendentes ?? 0) > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-ink dark:text-white',
        },
        {
          key: 'concluidos',
          label: 'Concluídos',
          value: String(todayKpis?.concluidos ?? 0),
          tone: 'text-success',
        },
        {
          key: 'cancelados',
          label: 'Cancelados',
          value: String(todayKpis?.cancelados ?? 0),
          tone: (todayKpis?.cancelados ?? 0) > 0 ? 'text-danger' : 'text-ink-soft',
        },
      ];
    }

    if (!metrics && !todayKpis) return null;

    const labelPeriodMap: Record<DashboardPeriod, string> = {
      today: 'Hoje',
      yesterday: 'Ontem',
      week: 'Semana',
      month: 'Mês',
    };

    return [
      {
        key: 'totalToday',
        label: labelPeriodMap[period] || 'Atendimentos',
        value: String(metrics?.todayAppointments ?? 0),
        tone: 'text-ink dark:text-white',
        delta: metrics?.appointmentsGrowth,
      },
      {
        key: 'avgTicket',
        label: 'Ticket Médio',
        value: formatCurrency(metrics?.avgTicket ?? 0),
        tone: 'text-ink dark:text-white',
        delta: metrics?.avgTicketGrowth,
      },
      {
        key: 'netRevenue',
        label: 'Receita Líq.',
        value: formatCurrency(metrics?.netRevenue ?? 0),
        tone: 'text-ink dark:text-white',
      },
      {
        key: 'retentionRate',
        label: 'Retenção',
        value: `${Math.round(metrics?.retentionRate ?? 0)}%`,
        tone: 'text-success',
      },
      {
        key: 'activeStaffPercent',
        label: 'Equipe Ativa',
        value: `${Math.round(metrics?.activeStaffPercent ?? 0)}%`,
        tone: 'text-ink dark:text-white',
      },
    ];
  }, [period, todayKpis, metrics]);

  return (
    <section className="relative rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 sm:p-6 shadow-xs transition-colors space-y-4">
      {/* Linha 1: Contexto compacto + Ação principal única */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-lg font-bold tracking-tight text-ink dark:text-white leading-snug">
            {greeting.text}, {displayName}
          </h1>
          <p className="capitalize text-xs text-ink-soft mt-0.5">
            {todayFormatted}
          </p>
        </div>

        {/* Uma ação primária + ações secundárias discretas */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onNewAppointment}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary-dark px-4 py-2.5 text-sm font-bold text-night shadow-xs active:scale-[0.98] transition-all touch-manipulation focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <span className="material-symbols-outlined text-lg">calendar_add_on</span>
            {isEsteticaApp ? 'Novo Atendimento' : 'Novo Agendamento'}
          </button>

          {/* Menu Dropdown Consolidado: Operações de Caixa & PDV */}
          <div className="relative inline-block text-left" ref={cashMenuRef}>
            <button
              type="button"
              onClick={() => setIsCashMenuOpen((prev) => !prev)}
              aria-expanded={isCashMenuOpen}
              aria-haspopup="menu"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark px-3 py-2.5 text-xs font-semibold text-ink dark:text-white hover:border-primary/40 transition-all touch-manipulation"
            >
              <span className="material-symbols-outlined text-base text-ink-soft">point_of_sale</span>
              <span>PDV &amp; Caixa</span>
              <span className={`material-symbols-outlined text-sm text-ink-soft transition-transform duration-200 ${isCashMenuOpen ? 'rotate-180' : ''}`}>
                expand_more
              </span>
            </button>

            {isCashMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 lg:left-0 mt-2 w-52 rounded-xl border border-line dark:border-border-dark bg-card dark:bg-[#1A1610] p-1.5 shadow-xl z-50 animate-fade-in focus:outline-none"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsCashMenuOpen(false);
                    onOpenCheckout();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-ink dark:text-slate-200 hover:bg-gold-pale dark:hover:bg-white/5 transition-colors text-left"
                >
                  <span className="material-symbols-outlined text-base text-primary">point_of_sale</span>
                  {isEsteticaApp ? labels.checkout : 'Abrir PDV / Balcão'}
                </button>

                {onOpenCash && (
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="dashboard-open-cash-btn"
                    onClick={() => {
                      setIsCashMenuOpen(false);
                      onOpenCash();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-ink dark:text-slate-200 hover:bg-gold-pale dark:hover:bg-white/5 transition-colors text-left"
                  >
                    <span className="material-symbols-outlined text-base text-success">payments</span>
                    Abrir Caixa do Dia
                  </button>
                )}

                {onCloseCash && (
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="dashboard-close-cash-btn"
                    onClick={() => {
                      setIsCashMenuOpen(false);
                      onCloseCash();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-ink dark:text-slate-200 hover:bg-gold-pale dark:hover:bg-white/5 transition-colors text-left"
                  >
                    <span className="material-symbols-outlined text-base text-amber-500">lock_clock</span>
                    Fechar Caixa do Dia
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Seletor de Período Compacto */}
          <div className="relative inline-block text-left" ref={periodMenuRef}>
            <button
              type="button"
              onClick={() => setIsPeriodOpen((prev) => !prev)}
              aria-expanded={isPeriodOpen}
              aria-haspopup="listbox"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark px-3 py-2.5 text-xs font-semibold text-ink-soft hover:text-ink dark:hover:text-white transition-colors"
            >
              <span className="material-symbols-outlined text-base text-ink-soft">calendar_month</span>
              <span>{PERIOD_LABELS[period]}</span>
              <span className={`material-symbols-outlined text-sm transition-transform duration-200 ${isPeriodOpen ? 'rotate-180' : ''}`}>
                expand_more
              </span>
            </button>

            {isPeriodOpen && (
              <div
                role="listbox"
                className="absolute right-0 mt-2 w-52 rounded-xl border border-line dark:border-border-dark bg-card dark:bg-[#1A1610] p-1.5 shadow-xl z-50 animate-fade-in"
              >
                {(Object.entries(PERIOD_LABELS) as Array<[DashboardPeriod, string]>).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="option"
                    aria-selected={period === key}
                    onClick={() => {
                      onPeriodChange(key);
                      setIsPeriodOpen(false);
                    }}
                    className={`flex w-full items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                      period === key
                        ? 'bg-primary/15 text-primary-dark dark:text-primary-light font-bold'
                        : 'text-ink-soft hover:bg-gold-pale dark:hover:bg-white/5 hover:text-ink dark:hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span>{label}</span>
                      <span className="text-[11px] opacity-70">({PERIOD_HINTS[key]})</span>
                    </div>
                    {period === key && <span className="material-symbols-outlined text-sm text-primary">check</span>}
                  </button>
                ))}
              </div>
            )}
          </div>

          {onOpenActivityTimeline && (
            <button
              type="button"
              onClick={onOpenActivityTimeline}
              title="Histórico de atividades e registros do sistema"
              aria-label="Abrir histórico de atividades"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line dark:border-border-dark bg-card dark:bg-surface-dark px-3 py-2.5 text-xs font-semibold text-ink-soft hover:text-ink dark:hover:text-white transition-colors touch-manipulation"
            >
              <span className="material-symbols-outlined text-base">history</span>
              <span className="hidden sm:inline">Atividades</span>
            </button>
          )}

          {onOpenBarberStatement && (
            <button
              type="button"
              onClick={onOpenBarberStatement}
              title="Extrato de comissões e produtividade do profissional"
              aria-label="Abrir extrato de comissões"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line dark:border-border-dark bg-card dark:bg-surface-dark px-3 py-2.5 text-xs font-semibold text-ink-soft hover:text-ink dark:hover:text-white transition-colors touch-manipulation"
            >
              <span className="material-symbols-outlined text-base">account_balance_wallet</span>
              <span className="hidden sm:inline">Meu Extrato</span>
            </button>
          )}
        </div>
      </div>

      {/* Linha 2: Número Dominante (Faturamento) + Faixa Operacional Subordinada */}
      <div className="border-t border-line dark:border-border-dark pt-4 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <button
          type="button"
          onClick={() => onKpiClick?.('faturamento')}
          className="text-left group focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-xl"
        >
          <span className="text-xs font-semibold text-ink-soft block">
            {dominantLabel}
          </span>
          <div className="mt-1 flex items-baseline gap-2 flex-wrap">
            <span className="font-display text-[32px] sm:text-[40px] font-extrabold tabular-nums tracking-tight leading-none text-ink dark:text-white group-hover:text-primary-dark dark:group-hover:text-primary transition-colors">
              {formatCurrency(dominantRevenue)}
            </span>
            {metrics?.revenueGrowth !== undefined && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink-soft">
                {renderDeltaBadge(metrics.revenueGrowth)}
                <span className="text-xs text-ink-soft">{PERIOD_HINTS[period]}</span>
              </span>
            )}
          </div>
        </button>

        {/* Subordinados em linha compacta (visível em desktop e mobile) */}
        {subordinateKpis ? (
          <div
            className="grid grid-cols-3 sm:grid-cols-5 gap-2 sm:gap-4 w-full lg:w-auto"
            role="list"
            aria-label="Indicadores operacionais do período"
          >
            {subordinateKpis.map((kpi) => (
              <button
                key={kpi.key}
                type="button"
                role="listitem"
                onClick={() => onKpiClick?.(kpi.key)}
                className="flex flex-col items-start rounded-xl border border-line/80 dark:border-border-dark bg-cream/60 dark:bg-surface-dark px-3 py-2 text-left transition-colors hover:border-primary/40 touch-manipulation"
              >
                <span className="text-xs text-ink-soft leading-tight truncate w-full">
                  {kpi.label}
                </span>
                <div className="mt-1 flex items-center gap-1.5">
                  <span className={`font-display text-sm sm:text-base font-bold tabular-nums leading-none ${kpi.tone}`}>
                    {kpi.value}
                  </span>
                  {kpi.delta !== undefined && renderDeltaBadge(kpi.delta)}
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {focusMetrics.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                aria-label={item.ariaLabel}
                className="inline-flex items-center gap-2 rounded-xl border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark px-3 py-2 text-xs font-semibold text-ink dark:text-white hover:border-primary/40 transition-colors"
              >
                <span className="font-bold tabular-nums">{item.value}</span>
                <span className="text-ink-soft">{item.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Nota sazonal discreta fora da área de dado/ação principal */}
      {isHolidaySeason && (
        <div className="border-t border-line/60 dark:border-border-dark/60 pt-3 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
          <span
            data-testid="dashboard-holiday-badge"
            className="inline-flex items-center gap-1 rounded-xl border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark px-2 py-0.5 text-xs font-semibold text-ink-soft shrink-0"
          >
            <span className="material-symbols-outlined text-xs leading-none">celebration</span>
            <span>Boas Festas!</span>
          </span>
          <p
            data-testid="dashboard-holiday-message"
            className="text-xs text-ink-soft"
          >
            {isEsteticaApp
              ? 'Desejamos um fim de ano brilhante e uma agenda cheia para a clínica.'
              : 'Desejamos um Natal iluminado e ótimos atendimentos nesta reta final do ano.'}
          </p>
        </div>
      )}
    </section>
  );
};
export default DashboardHeader;
