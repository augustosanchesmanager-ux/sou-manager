import React from 'react';
import type { ViewMode } from './types';

interface CommissionSummaryCardsProps {
    viewMode: ViewMode;
    confirmedCommission: number;
    pendingCommission: number;
    cancelledCommission: number;
    totalSales: number;
}

const formatCurrency = (val: number) =>
    Number(val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const CommissionSummaryCards: React.FC<CommissionSummaryCardsProps> = ({
    viewMode,
    confirmedCommission,
    pendingCommission,
    cancelledCommission,
    totalSales,
}) => {
    return (
        <section className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 sm:p-6 shadow-xs space-y-4">
            <div>
                <span className="text-xs font-semibold text-ink-soft block">
                    {viewMode === 'settlement' ? 'Saldo Liberado para Repasse' : 'Comissão Confirmada / Liberada'}
                </span>
                <div className="mt-1 font-display text-[32px] sm:text-[40px] font-extrabold tabular-nums tracking-tight leading-none text-success">
                    {formatCurrency(confirmedCommission)}
                </div>
                <p className="mt-2 text-xs text-ink-soft">
                    {viewMode === 'settlement'
                        ? 'Comissões já liquidadas no caixa no período selecionado.'
                        : 'Valor de produção confirmada; fiados em aberto aguardam quitação para liberação.'}
                </p>
            </div>

            <div className="border-t border-line dark:border-border-dark pt-4 grid grid-cols-3 gap-4">
                <div>
                    <span className="text-xs text-ink-soft block">
                        {viewMode === 'settlement' ? 'Retido (Fiados)' : 'Aguardando Pagamento'}
                    </span>
                    <span className={`mt-1 block font-display text-lg font-bold tabular-nums ${pendingCommission > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-ink-soft'}`}>
                        {formatCurrency(pendingCommission)}
                    </span>
                </div>
                <div>
                    <span className="text-xs text-ink-soft block">Canceladas</span>
                    <span className={`mt-1 block font-display text-lg font-bold tabular-nums ${cancelledCommission > 0 ? 'text-danger' : 'text-ink-soft'}`}>
                        {formatCurrency(cancelledCommission)}
                    </span>
                </div>
                <div>
                    <span className="text-xs text-ink-soft block">
                        {viewMode === 'settlement' ? 'Faturamento Liquidado' : 'Produção Bruta'}
                    </span>
                    <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink dark:text-white">
                        {formatCurrency(totalSales)}
                    </span>
                </div>
            </div>
        </section>
    );
};

export default CommissionSummaryCards;
