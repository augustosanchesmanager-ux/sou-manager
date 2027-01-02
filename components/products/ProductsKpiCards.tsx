import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { formatCurrency } from '../../shared/format/currency';
import type { ProductsMetrics, StockStatusFilter } from './types';

interface ProductsKpiCardsProps {
    metrics: ProductsMetrics;
    potentialSaleValue: number;
    stockStatusFilter: StockStatusFilter;
    onToggleLowStockFilter: () => void;
}

export const ProductsKpiCards: React.FC<ProductsKpiCardsProps> = ({
    metrics,
    potentialSaleValue,
    stockStatusFilter,
    onToggleLowStockFilter,
}) => {
    const hasLowStockAlert = metrics.lowStockCount > 0;

    return (
        <section
            className={`rounded-xl border p-4 sm:p-6 shadow-xs space-y-4 transition-colors ${
                hasLowStockAlert
                    ? 'border-amber-500/40 bg-amber-500/[0.04] dark:bg-amber-500/10'
                    : 'border-line dark:border-border-dark bg-card dark:bg-card-dark'
            }`}
        >
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
                {hasLowStockAlert ? (
                    <div>
                        <span className="text-xs font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Alerta de Reposição
                        </span>
                        <div className="mt-1 font-display text-[32px] sm:text-[40px] font-extrabold tabular-nums tracking-tight leading-none text-amber-700 dark:text-amber-300">
                            {metrics.lowStockCount} {metrics.lowStockCount === 1 ? 'item' : 'itens'}
                        </div>
                        <p className="mt-2 text-xs text-ink-soft">
                            Abaixo do estoque mínimo · potencial de venda total: <strong className="text-ink dark:text-white">{formatCurrency(potentialSaleValue)}</strong>
                        </p>
                    </div>
                ) : (
                    <div>
                        <span className="text-xs font-semibold text-ink-soft block">
                            Valor do Estoque (Custo)
                        </span>
                        <div className="mt-1 font-display text-[32px] sm:text-[40px] font-extrabold tabular-nums tracking-tight leading-none text-ink dark:text-white">
                            {formatCurrency(metrics.totalStockValue)}
                        </div>
                        <p className="mt-2 text-xs text-ink-soft">
                            Potencial de venda: <strong className="text-ink dark:text-white">{formatCurrency(potentialSaleValue)}</strong>
                        </p>
                    </div>
                )}

                {hasLowStockAlert && (
                    <button
                        type="button"
                        onClick={onToggleLowStockFilter}
                        className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors self-start sm:self-end ${
                            stockStatusFilter === 'low'
                                ? 'bg-amber-500/20 border-amber-500/50 text-amber-800 dark:text-amber-200'
                                : 'bg-card dark:bg-surface-dark border-line dark:border-border-dark text-ink dark:text-white hover:border-amber-500/50'
                        }`}
                    >
                        {stockStatusFilter === 'low' ? 'Limpar filtro baixo estoque' : 'Filtrar baixo estoque'}
                    </button>
                )}
            </div>

            <div className="border-t border-line dark:border-border-dark pt-4 grid grid-cols-3 gap-4">
                <div>
                    <span className="text-xs text-ink-soft block">Total de Produtos</span>
                    <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink dark:text-white">
                        {metrics.totalItems}
                    </span>
                </div>

                {hasLowStockAlert ? (
                    <div>
                        <span className="text-xs text-ink-soft block">Valor do Estoque (Custo)</span>
                        <span className="mt-1 block font-display text-lg font-bold tabular-nums text-success">
                            {formatCurrency(metrics.totalStockValue)}
                        </span>
                    </div>
                ) : (
                    <button
                        type="button"
                        onClick={onToggleLowStockFilter}
                        className="text-left focus:outline-none"
                    >
                        <span className="text-xs text-ink-soft block">Alerta de Reposição</span>
                        <span className="mt-1 block font-display text-lg font-bold tabular-nums text-success">
                            {metrics.lowStockCount}
                        </span>
                    </button>
                )}

                <div>
                    <span className="text-xs text-ink-soft block">Insumos de Bancada</span>
                    <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink dark:text-white">
                        {metrics.internalUseCount}
                    </span>
                </div>
            </div>
        </section>
    );
};
