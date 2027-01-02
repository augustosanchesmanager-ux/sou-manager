import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import type {
  ProductCatalogItem,
  ProductSalesByStaffRow,
  ProductSalesReportRow,
} from '../../src/modules/reports/reportsDataService';
import { roundCurrency } from '../../src/utils/financial/discountAllocation';
import { ReportsProductsByStaffView } from './ReportsProductsByStaffView';

const fmtBRL = (v: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

const fmtCompactBRL = (v: number) =>
  v >= 1000 ? `R$ ${(v / 1000).toFixed(1).replace('.', ',')}k` : `R$ ${Math.round(v)}`;

interface ReportsProductsTabProps {
  salesRows: ProductSalesReportRow[];
  staffRows: ProductSalesByStaffRow[];
  catalogItems: ProductCatalogItem[];
  loading: boolean;
  subView: 'sales' | 'by_staff' | 'stock';
  onChangeSubView: (view: 'sales' | 'by_staff' | 'stock') => void;
  onSendBonusToPayroll?: (row: ProductSalesByStaffRow) => void;
}

export const ReportsProductsTab: React.FC<ReportsProductsTabProps> = ({
  salesRows,
  staffRows,
  catalogItems,
  loading,
  subView,
  onChangeSubView,
  onSendBonusToPayroll,
}) => {
  const [onlyCritical, setOnlyCritical] = useState(false);

  const metrics = useMemo(() => {
    const productRevenue = roundCurrency(salesRows.reduce((s, r) => s + r.appliedTotal, 0));
    const totalCmv = roundCurrency(salesRows.reduce((s, r) => s + r.cmv, 0));
    const grossProfit = roundCurrency(productRevenue - totalCmv);
    const criticalItemsCount = catalogItems.filter((c) => c.isCriticalStock).length;

    return { productRevenue, totalCmv, grossProfit, criticalItemsCount };
  }, [salesRows, catalogItems]);

  const filteredCatalog = useMemo(() => {
    if (!onlyCritical) return catalogItems;
    return catalogItems.filter((c) => c.isCriticalStock);
  }, [catalogItems, onlyCritical]);

  const topProductsChart = useMemo(() => {
    return [...salesRows]
      .sort((a, b) => b.appliedTotal - a.appliedTotal)
      .slice(0, 6)
      .map((row) => ({ name: row.productName, total: row.appliedTotal }));
  }, [salesRows]);

  return (
    <div className="space-y-6">
      {/* Bloco Dominante: Receita de Produtos + Subordinados + Sub-toggle inline */}
      <section className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
          <div>
            <span className="text-xs font-semibold text-ink-soft block">
              Receita de Produtos
            </span>
            <div className="mt-1 font-display text-[32px] sm:text-[40px] font-extrabold tabular-nums tracking-tight leading-none text-ink dark:text-white">
              {fmtBRL(metrics.productRevenue)}
            </div>
            <p className="mt-2 text-xs text-ink-soft">
              Valor aplicado em comandas pagas no período.
            </p>
          </div>

          <div className="inline-flex rounded-xl bg-cream/60 dark:bg-surface-dark border border-line dark:border-border-dark p-1 self-start lg:self-end overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => onChangeSubView('sales')}
              className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                subView === 'sales'
                  ? 'bg-primary/15 text-primary-dark dark:text-primary border border-primary/30'
                  : 'text-ink-soft hover:text-ink border border-transparent'
              }`}
            >
              Vendas ({salesRows.length})
            </button>
            <button
              type="button"
              onClick={() => onChangeSubView('by_staff')}
              className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                subView === 'by_staff'
                  ? 'bg-primary/15 text-primary-dark dark:text-primary border border-primary/30'
                  : 'text-ink-soft hover:text-ink border border-transparent'
              }`}
            >
              Por Profissional ({staffRows.length})
            </button>
            <button
              type="button"
              onClick={() => onChangeSubView('stock')}
              className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                subView === 'stock'
                  ? 'bg-primary/15 text-primary-dark dark:text-primary border border-primary/30'
                  : 'text-ink-soft hover:text-ink border border-transparent'
              }`}
            >
              Estoque ({catalogItems.length})
            </button>
          </div>
        </div>

        <div className="border-t border-line dark:border-border-dark pt-4 grid grid-cols-3 gap-4">
          <div>
            <span className="text-xs text-ink-soft block">Lucro bruto estimado</span>
            <span className="mt-1 block font-display text-lg font-bold tabular-nums text-success">
              {fmtBRL(metrics.grossProfit)}
            </span>
          </div>

          <div>
            <span className="text-xs text-ink-soft block">CMV (custo)</span>
            <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink dark:text-white">
              {fmtBRL(metrics.totalCmv)}
            </span>
          </div>

          <div>
            <span className="text-xs text-ink-soft block">Estoque crítico</span>
            <span
              className={`mt-1 block font-display text-lg font-bold tabular-nums ${
                metrics.criticalItemsCount > 0 ? 'text-danger' : 'text-success'
              }`}
            >
              {metrics.criticalItemsCount}
            </span>
            <span className="text-xs text-ink-soft">
              {metrics.criticalItemsCount > 0 ? 'Abaixo do mínimo' : 'Estoque regular'}
            </span>
          </div>
        </div>
      </section>

      {subView === 'stock' && (
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink-soft cursor-pointer">
          <input
            type="checkbox"
            checked={onlyCritical}
            onChange={(e) => setOnlyCritical(e.target.checked)}
            className="rounded border-line bg-cream text-primary focus:ring-primary"
          />
          Mostrar apenas itens em alerta / estoque crítico
        </label>
      )}

      {/* Conteúdo da sub-visão */}
      {subView === 'by_staff' ? (
        <ReportsProductsByStaffView
          rows={staffRows}
          loading={loading}
          onSendBonusToPayroll={onSendBonusToPayroll}
        />
      ) : subView === 'sales' ? (
        loading ? (
          <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark px-4 py-3 text-sm text-ink-soft">
            Carregando vendas de produtos...
          </div>
        ) : salesRows.length === 0 ? (
          <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark px-4 py-3 text-sm text-ink-soft">
            Nenhuma venda de produto registrada em comandas pagas neste período.
          </div>
        ) : (
          <div className="space-y-6">
            {topProductsChart.length > 0 && (
              <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 space-y-3">
                <h3 className="font-display text-sm font-bold text-ink dark:text-white">
                  Top produtos por faturamento
                </h3>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={topProductsChart} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-line)" horizontal={false} />
                      <XAxis type="number" tickFormatter={fmtCompactBRL} tick={{ fontSize: 11, fill: 'var(--color-ink-soft)' }} />
                      <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 11, fill: 'var(--color-ink-soft)' }} />
                      <Tooltip
                        formatter={(val: unknown) => [fmtBRL(Number(val || 0)), 'Receita']}
                        contentStyle={{
                          backgroundColor: 'var(--color-card)',
                          borderColor: 'var(--color-line)',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="total" fill="#D99A2B" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            <div className="bg-card dark:bg-card-dark border border-line dark:border-border-dark rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-line dark:border-border-dark flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-ink dark:text-white">
                  Vendas de Produtos no Período
                </h3>
                <span className="text-xs text-ink-soft">{salesRows.length} produto(s)</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-line dark:border-border-dark bg-cream dark:bg-surface-dark text-xs text-ink-soft">
                      <th className="py-3 px-4 font-semibold">Produto</th>
                      <th className="py-3 px-4 font-semibold">Categoria</th>
                      <th className="py-3 px-4 font-semibold text-right">Qtd</th>
                      <th className="py-3 px-4 font-semibold text-right">Bruto</th>
                      <th className="py-3 px-4 font-semibold text-right">Desconto</th>
                      <th className="py-3 px-4 font-semibold text-right">Aplicado</th>
                      <th className="py-3 px-4 font-semibold text-right">Custo</th>
                      <th className="py-3 px-4 font-semibold text-right">Margem</th>
                      <th className="py-3 px-4 font-semibold text-right">Estoque</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/60 dark:divide-border-dark text-xs text-ink dark:text-white">
                    {salesRows.map((row) => (
                      <tr key={row.productId} className="hover:bg-cream/60 dark:hover:bg-white/5 transition-colors">
                        <td className="py-3 px-4 font-medium">{row.productName}</td>
                        <td className="py-3 px-4 text-ink-soft">{row.category}</td>
                        <td className="py-3 px-4 text-right font-semibold tabular-nums">{row.quantitySold}</td>
                        <td className="py-3 px-4 text-right tabular-nums">{fmtBRL(row.catalogTotal)}</td>
                        <td className="py-3 px-4 text-right tabular-nums text-ink-soft">
                          {row.discountTotal > 0 ? `- ${fmtBRL(row.discountTotal)}` : '-'}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold tabular-nums">
                          {fmtBRL(row.appliedTotal)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums text-ink-soft">{fmtBRL(row.unitCost)}</td>
                        <td className="py-3 px-4 text-right text-success font-semibold tabular-nums">
                          {row.marginPct}%
                        </td>
                        <td className="py-3 px-4 text-right">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-xl text-[11px] font-semibold ${
                              row.isCriticalStock
                                ? 'bg-danger/15 text-danger border border-danger/30'
                                : 'bg-cream dark:bg-surface-dark text-ink dark:text-white border border-line dark:border-border-dark'
                            }`}
                          >
                            {row.currentStock} un
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )
      ) : loading ? (
        <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark px-4 py-3 text-sm text-ink-soft">
          Carregando catálogo...
        </div>
      ) : filteredCatalog.length === 0 ? (
        <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark px-4 py-3 text-sm text-ink-soft">
          Nenhum produto encontrado para o filtro selecionado.
        </div>
      ) : (
        <div className="bg-card dark:bg-card-dark border border-line dark:border-border-dark rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-line dark:border-border-dark flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-ink dark:text-white">
              Catálogo &amp; Posição Atual de Estoque
            </h3>
            <span className="text-xs text-ink-soft">{filteredCatalog.length} item(ns)</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line dark:border-border-dark bg-cream dark:bg-surface-dark text-xs text-ink-soft">
                  <th className="py-3 px-4 font-semibold">Produto</th>
                  <th className="py-3 px-4 font-semibold">Categoria</th>
                  <th className="py-3 px-4 font-semibold">Fornecedor</th>
                  <th className="py-3 px-4 font-semibold text-right">Custo</th>
                  <th className="py-3 px-4 font-semibold text-right">Venda</th>
                  <th className="py-3 px-4 font-semibold text-right">Estoque</th>
                  <th className="py-3 px-4 font-semibold text-right">Mínimo</th>
                  <th className="py-3 px-4 font-semibold text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60 dark:divide-border-dark text-xs text-ink dark:text-white">
                {filteredCatalog.map((item) => (
                  <tr key={item.id} className="hover:bg-cream/60 dark:hover:bg-white/5 transition-colors">
                    <td className="py-3 px-4 font-medium">{item.name}</td>
                    <td className="py-3 px-4 text-ink-soft">{item.category}</td>
                    <td className="py-3 px-4 text-ink-soft">{item.supplierName}</td>
                    <td className="py-3 px-4 text-right tabular-nums text-ink-soft">{fmtBRL(item.costPrice)}</td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums">{fmtBRL(item.price)}</td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums">{item.stockQuantity}</td>
                    <td className="py-3 px-4 text-right tabular-nums text-ink-soft">{item.minStock}</td>
                    <td className="py-3 px-4 text-center">
                      {item.isCriticalStock ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-xl text-[11px] font-semibold bg-danger/15 text-danger border border-danger/30">
                          Crítico
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-xl text-[11px] font-semibold bg-success/15 text-success border border-success/30">
                          Normal
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
