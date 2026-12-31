import React from 'react';
import { formatCurrency } from '../cashCloseUtils';

interface FinancialSummarySectionProps {
    loading: boolean;
    totalEntradas: number;
    totalSaidas: number;
    totalReversals: number;
    reversalCount: number;
    saldoAtual: number;
    entradasCount: number;
    saidasCount: number;
    difference?: number;
    isValid?: boolean;
}

const FinancialSummarySection: React.FC<FinancialSummarySectionProps> = ({
    loading,
    totalEntradas,
    totalSaidas,
    totalReversals,
    reversalCount,
    saldoAtual,
    entradasCount,
    saidasCount,
    difference = 0,
    isValid = true,
}) => {
    if (loading) {
        return (
            <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-6 h-36 animate-pulse" />
        );
    }

    const hasDivergence = Math.abs(difference) >= 0.01 || !isValid;

    return (
        <section
            className={`rounded-xl border p-4 sm:p-6 shadow-xs space-y-4 ${
                hasDivergence
                    ? 'border-danger/40 bg-danger/[0.04] dark:bg-danger/10'
                    : 'border-line dark:border-border-dark bg-card dark:bg-card-dark'
            }`}
        >
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
                <div>
                    <span className={`text-xs font-semibold block ${hasDivergence ? 'text-danger' : 'text-ink-soft'}`}>
                        {hasDivergence ? 'Diferença de Caixa (divergência na conferência)' : 'Saldo Operacional do Dia'}
                    </span>
                    <div
                        className={`mt-1 font-display text-[32px] sm:text-[40px] font-extrabold tabular-nums tracking-tight leading-none ${
                            hasDivergence
                                ? 'text-danger'
                                : saldoAtual >= 0
                                    ? 'text-ink dark:text-white'
                                    : 'text-danger'
                        }`}
                    >
                        {formatCurrency(hasDivergence ? difference : saldoAtual)}
                    </div>
                    <p className="mt-2 text-xs text-ink-soft">
                        {hasDivergence
                            ? `Saldo operacional: ${formatCurrency(saldoAtual)} · confira os valores informados antes de lacrar o turno.`
                            : 'Caixa conferido sem diferença (entradas menos saídas do dia).'}
                    </p>
                </div>
            </div>

            <div className="border-t border-line dark:border-border-dark pt-4 grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                    <span className="text-xs text-ink-soft block">Entradas</span>
                    <span className="mt-1 block font-display text-lg font-bold tabular-nums text-success">
                        {formatCurrency(totalEntradas)}
                    </span>
                    <span className="text-xs text-ink-soft">{entradasCount} registro(s)</span>
                </div>
                <div>
                    <span className="text-xs text-ink-soft block">Saídas</span>
                    <span className="mt-1 block font-display text-lg font-bold tabular-nums text-danger">
                        {formatCurrency(totalSaidas)}
                    </span>
                    <span className="text-xs text-ink-soft">{saidasCount} registro(s)</span>
                </div>
                <div>
                    <span className="text-xs text-ink-soft block">Estornos</span>
                    <span className={`mt-1 block font-display text-lg font-bold tabular-nums ${totalReversals > 0 ? 'text-danger' : 'text-ink-soft'}`}>
                        {formatCurrency(totalReversals)}
                    </span>
                    <span className="text-xs text-ink-soft">{reversalCount} reversão(ões)</span>
                </div>
                <div>
                    <span className="text-xs text-ink-soft block">
                        {hasDivergence ? 'Saldo Operacional' : 'Diferença de Caixa'}
                    </span>
                    <span className={`mt-1 block font-display text-lg font-bold tabular-nums ${hasDivergence ? 'text-ink dark:text-white' : 'text-success'}`}>
                        {formatCurrency(hasDivergence ? saldoAtual : difference)}
                    </span>
                    <span className="text-xs text-ink-soft">
                        {hasDivergence ? 'Entradas menos saídas' : 'Conferido OK'}
                    </span>
                </div>
            </div>
        </section>
    );
};

export default FinancialSummarySection;
