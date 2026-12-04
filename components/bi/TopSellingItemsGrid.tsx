import React, { useMemo, useState } from 'react';
import { Scissors, ShoppingBag } from 'lucide-react';
import { formatCurrency } from '../../shared/format/currency';
import {
  computeTopSellingItems,
  type TopSellingItem,
  type TopSellingItemInput,
  type TopSellingSortBy,
} from '../../src/modules/bi/biAnalyticsHelpers';

interface TopSellingItemsGridProps {
  paidComandaItems: TopSellingItemInput[];
  limit?: number;
}

interface RankingCardProps {
  title: string;
  subtitle: string;
  items: TopSellingItem[];
  totalDistinct: number;
  sortBy: TopSellingSortBy;
  onSortChange: (sort: TopSellingSortBy) => void;
  accentColor: string;
  barGradientClass: string;
  emptyMessage: string;
  icon: React.ReactNode;
}

const RankingCard: React.FC<RankingCardProps> = ({
  title,
  subtitle,
  items,
  totalDistinct,
  sortBy,
  onSortChange,
  barGradientClass,
  emptyMessage,
  icon,
}) => {
  const maxMetric = useMemo(() => {
    if (items.length === 0) return 1;
    return Math.max(1, ...items.map((item) => (sortBy === 'quantity' ? item.quantity : item.revenue)));
  }, [items, sortBy]);

  return (
    <div className="bg-zinc-950 border border-zinc-800/80 rounded-2xl p-5 sm:p-6 shadow-2xl flex flex-col justify-between">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div>
          <h3 className="text-base font-bold text-stone-100 flex items-center gap-2">
            {icon}
            {title}
          </h3>
          <p className="text-xs text-stone-400 mt-0.5">{subtitle}</p>
        </div>

        {/* Alternador discreto Receita | Qtd. */}
        <div
          className="inline-flex items-center rounded-lg border border-zinc-800 bg-zinc-900 p-0.5 self-start sm:self-auto shrink-0"
          role="group"
          aria-label={`Ordenação de ${title}`}
        >
          <button
            type="button"
            onClick={() => onSortChange('revenue')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
              sortBy === 'revenue'
                ? 'bg-[#B88A44] text-zinc-950'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            Receita
          </button>
          <button
            type="button"
            onClick={() => onSortChange('quantity')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
              sortBy === 'quantity'
                ? 'bg-[#B88A44] text-zinc-950'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            Qtd.
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="py-10 px-4 text-center rounded-xl bg-zinc-900/50 border border-dashed border-zinc-800">
          <p className="text-xs text-stone-400">{emptyMessage}</p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {items.map((item, idx) => {
            const metricVal = sortBy === 'quantity' ? item.quantity : item.revenue;
            const widthPct = Math.max(4, Math.min(100, Math.round((metricVal / maxMetric) * 100)));

            return (
              <div key={`${item.name}-${idx}`} className="space-y-1.5">
                <div className="flex items-start justify-between gap-3 text-xs">
                  <div className="flex items-start gap-2 min-w-0">
                    <span className="text-[11px] font-extrabold text-[#B88A44] shrink-0 pt-0.5">
                      #{idx + 1}
                    </span>
                    <span className="font-semibold text-stone-100 leading-snug break-words">
                      {item.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 text-right pt-0.5">
                    <span className="text-[11px] font-semibold text-stone-300 bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 rounded">
                      {item.quantity}×
                    </span>
                    <span className="font-bold text-stone-100 tabular-nums">
                      {formatCurrency(item.revenue)}
                    </span>
                    <span className="text-[11px] font-semibold text-stone-400 tabular-nums w-11 text-right">
                      {item.sharePercent.toFixed(1)}%
                    </span>
                  </div>
                </div>

                <div className="w-full bg-zinc-900 rounded-full h-2 overflow-hidden border border-zinc-800/80">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${barGradientClass}`}
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </div>
            );
          })}

          {totalDistinct > items.length && (
            <p className="text-[11px] text-stone-400 pt-2 border-t border-zinc-800/80 text-right">
              Mostrando Top {items.length} de {totalDistinct} itens vendidos
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export const TopSellingItemsGrid: React.FC<TopSellingItemsGridProps> = ({
  paidComandaItems,
  limit = 10,
}) => {
  const [sortBy, setSortBy] = useState<TopSellingSortBy>('revenue');

  const rankings = useMemo(
    () =>
      computeTopSellingItems({
        items: paidComandaItems,
        sortBy,
        limit,
      }),
    [paidComandaItems, sortBy, limit]
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <RankingCard
        title="Top Serviços Mais Vendidos"
        subtitle="Itens de serviço em comandas efetivamente pagas no período."
        items={rankings.services}
        totalDistinct={rankings.totalServicesCount}
        sortBy={sortBy}
        onSortChange={setSortBy}
        accentColor="#B88A44"
        barGradientClass="bg-gradient-to-r from-amber-600 to-[#B88A44]"
        emptyMessage="Nenhum serviço em comandas pagas no período selecionado."
        icon={<Scissors size={18} className="text-[#B88A44]" />}
      />

      <RankingCard
        title="Top Produtos Mais Vendidos"
        subtitle="Itens de produto em comandas efetivamente pagas no período."
        items={rankings.products}
        totalDistinct={rankings.totalProductsCount}
        sortBy={sortBy}
        onSortChange={setSortBy}
        accentColor="#10B981"
        barGradientClass="bg-gradient-to-r from-emerald-600 to-emerald-400"
        emptyMessage="Nenhum produto vendido em comandas pagas no período selecionado."
        icon={<ShoppingBag size={18} className="text-emerald-400" />}
      />
    </div>
  );
};
