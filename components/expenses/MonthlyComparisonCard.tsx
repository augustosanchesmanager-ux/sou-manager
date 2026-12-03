import React from 'react';
import { MonthlyExpensesComparison } from '@/domain/expenses/expensesAnalytics';

interface MonthlyComparisonCardProps {
  currentMonthLabel: string;
  previousMonthLabel: string;
  comparison: MonthlyExpensesComparison;
  loading?: boolean;
}

const formatBRL = (value: number) =>
  `R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const MonthlyComparisonCard: React.FC<MonthlyComparisonCardProps> = ({
  currentMonthLabel,
  previousMonthLabel,
  comparison,
  loading = false,
}) => {
  const {
    currentOperationalTotal,
    previousOperationalTotal,
    operationalDeltaAmount,
    operationalDeltaPercent,
    currentPersonalTotal,
    topCategories,
  } = comparison;

  const isIncrease = operationalDeltaAmount > 0;
  const isDecrease = operationalDeltaAmount < 0;

  const maxCategoryValue = Math.max(
    1,
    ...topCategories.map((c) => Math.max(c.currentTotal, c.previousTotal))
  );

  return (
    <div className="bg-white dark:bg-card-dark p-5 rounded-xl border border-slate-200 dark:border-border-dark shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-primary text-lg">compare_arrows</span>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Comparativo Mensal (Operacional)
            </h3>
            <p className="text-[11px] text-slate-500">
              {currentMonthLabel} vs {previousMonthLabel}
            </p>
          </div>
        </div>

        {currentPersonalTotal > 0 && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-white/10">
            <span className="size-1.5 rounded-full bg-slate-400"></span>
            Pessoal (separado): {formatBRL(currentPersonalTotal)}
          </span>
        )}
      </div>

      {loading ? (
        <p className="text-xs text-slate-500 py-2">Calculando comparativo...</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Summary Totals */}
          <div className="lg:col-span-5 grid grid-cols-2 gap-3">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Mês Atual
              </p>
              <p className="text-lg font-black text-slate-900 dark:text-white mt-0.5">
                {formatBRL(currentOperationalTotal)}
              </p>
              <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                {operationalDeltaPercent !== null ? (
                  <span
                    className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      isDecrease
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                        : isIncrease
                        ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                        : 'bg-slate-200/70 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                    }`}
                  >
                    {isIncrease ? '+' : ''}
                    {operationalDeltaPercent.toLocaleString('pt-BR', { minimumFractionDigits: 1 })}%
                  </span>
                ) : (
                  <span className="text-[10px] font-medium text-slate-400">Sem base anterior</span>
                )}
                <span className="text-[10px] text-slate-500">
                  ({operationalDeltaAmount >= 0 ? '+' : ''}
                  {formatBRL(operationalDeltaAmount)})
                </span>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Mês Anterior
              </p>
              <p className="text-lg font-black text-slate-700 dark:text-slate-200 mt-0.5">
                {formatBRL(previousOperationalTotal)}
              </p>
              <p className="text-[10px] text-slate-400 mt-1">{previousMonthLabel}</p>
            </div>
          </div>

          {/* Top Categories */}
          <div className="lg:col-span-7 space-y-2">
            {topCategories.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">
                Sem despesas operacionais registradas para comparar neste período.
              </p>
            ) : (
              topCategories.map((cat) => {
                const currPct = Math.round((cat.currentTotal / maxCategoryValue) * 100);
                const prevPct = Math.round((cat.previousTotal / maxCategoryValue) * 100);
                return (
                  <div key={cat.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-200 truncate pr-2">
                        {cat.category}
                      </span>
                      <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {formatBRL(cat.currentTotal)}{' '}
                        <span className="text-slate-400 font-normal">
                          (ant. {formatBRL(cat.previousTotal)})
                        </span>
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-1.5 w-full bg-slate-100 dark:bg-white/5 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-primary rounded-full transition-all"
                          style={{ width: `${currPct}%` }}
                        />
                      </div>
                      <div className="h-1 w-full bg-slate-100 dark:bg-white/5 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-slate-400/60 dark:bg-slate-500/60 rounded-full transition-all"
                          style={{ width: `${prevPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default MonthlyComparisonCard;
