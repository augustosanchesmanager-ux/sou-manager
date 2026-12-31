import React from 'react';

interface ChefClubStats {
  activeSubscriptions: number;
  totalCreditsAvailable: number;
  totalCreditsUsed: number;
  popularPlan: string | null;
}

interface ReportsChefClubTabProps {
  stats: ChefClubStats;
  loading: boolean;
}

export const ReportsChefClubTab: React.FC<ReportsChefClubTabProps> = ({ stats, loading }) => {
  if (loading) {
    return (
      <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark px-4 py-3 text-sm text-ink-soft">
        Carregando indicadores do Clube dos Chefes...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 sm:p-6 shadow-xs space-y-4">
        <div>
          <span className="text-xs font-semibold text-ink-soft block">
            Assinaturas Ativas · Clube dos Chefes
          </span>
          <div className="mt-1 font-display text-[32px] sm:text-[40px] font-extrabold tabular-nums tracking-tight leading-none text-ink dark:text-white">
            {stats.activeSubscriptions}
          </div>
          <p className="mt-2 text-xs text-ink-soft">
            Consolidado de clientes recorrentes ativos e saldo real de créditos.
          </p>
        </div>

        <div className="border-t border-line dark:border-border-dark pt-4 grid grid-cols-3 gap-4">
          <div>
            <span className="text-xs text-ink-soft block">Créditos disponíveis</span>
            <span className="mt-1 block font-display text-lg font-bold tabular-nums text-success">
              {stats.totalCreditsAvailable}
            </span>
          </div>

          <div>
            <span className="text-xs text-ink-soft block">Créditos utilizados</span>
            <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink dark:text-white">
              {stats.totalCreditsUsed}
            </span>
          </div>

          <div>
            <span className="text-xs text-ink-soft block">Plano mais popular</span>
            <span className="mt-1 block font-display text-lg font-bold text-ink dark:text-white truncate">
              {stats.popularPlan || 'Nenhum'}
            </span>
          </div>
        </div>
      </section>

      {stats.activeSubscriptions === 0 && (
        <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark px-4 py-3 text-sm text-ink-soft">
          Nenhuma assinatura ativa no Clube dos Chefes neste momento.
        </div>
      )}
    </div>
  );
};
