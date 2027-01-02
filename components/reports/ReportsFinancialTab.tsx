import React, { useMemo } from 'react';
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
  AllocatedComandaItemDetail,
  BarberAdvanceRecord,
  FinancialTitleRow,
} from '../../src/modules/reports/reportsDataService';
import { roundCurrency } from '../../src/utils/financial/discountAllocation';

const fmtBRL = (v: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

const fmtCompactBRL = (v: number) =>
  v >= 1000 ? `R$ ${(v / 1000).toFixed(1).replace('.', ',')}k` : `R$ ${Math.round(v)}`;

const fmtDate = (d?: string | null) => {
  if (!d) return '-';
  if (d.length === 10) {
    const [y, m, day] = d.split('-');
    return `${day}/${m}/${y}`;
  }
  return new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
};

const fmtDateTime = (d?: string | null) =>
  d
    ? new Date(d).toLocaleString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '-';

export type FinancialSubTab = 'commissions' | 'receivables' | 'payables';

interface ReportsFinancialTabProps {
  subTab: FinancialSubTab;
  onChangeSubTab: (tab: FinancialSubTab) => void;
  allocatedItems: AllocatedComandaItemDetail[];
  advances: BarberAdvanceRecord[];
  receivables: FinancialTitleRow[];
  payables: FinancialTitleRow[];
  loading: boolean;
  selectedBarberId: string;
  onSelectBarberId: (barberId: string) => void;
  availableBarbers: Array<{ id: string; name: string }>;
  dateFieldMode: 'due_date' | 'paid_at';
  onChangeDateFieldMode: (mode: 'due_date' | 'paid_at') => void;
}

export const ReportsFinancialTab: React.FC<ReportsFinancialTabProps> = ({
  subTab,
  onChangeSubTab,
  allocatedItems,
  advances,
  receivables,
  payables,
  loading,
  selectedBarberId,
  onSelectBarberId,
  availableBarbers,
  dateFieldMode,
  onChangeDateFieldMode,
}) => {
  // ─── Extrato de Comissões ───────────────────────────────────────────
  const filteredCommissionItems = useMemo(() => {
    return allocatedItems.filter((item) => {
      if (selectedBarberId !== 'all' && item.barber_id !== selectedBarberId) {
        return false;
      }
      return true;
    });
  }, [allocatedItems, selectedBarberId]);

  const filteredAdvances = useMemo(() => {
    return advances.filter((adv) => {
      if (selectedBarberId !== 'all' && adv.staffId !== selectedBarberId) {
        return false;
      }
      return true;
    });
  }, [advances, selectedBarberId]);

  const commissionMetrics = useMemo(() => {
    const grossProduction = roundCurrency(
      filteredCommissionItems.reduce((s, it) => s + it.catalog_price, 0)
    );
    const totalDiscounts = roundCurrency(
      filteredCommissionItems.reduce((s, it) => s + it.total_discount, 0)
    );
    const appliedBase = roundCurrency(
      filteredCommissionItems.reduce((s, it) => s + it.applied_amount, 0)
    );
    const totalCommission = roundCurrency(
      filteredCommissionItems.reduce((s, it) => s + it.commission_amount, 0)
    );
    const totalAdvances = roundCurrency(
      filteredAdvances.reduce((s, adv) => s + adv.amount, 0)
    );
    const netToPay = roundCurrency(Math.max(0, totalCommission - totalAdvances));

    return {
      grossProduction,
      totalDiscounts,
      appliedBase,
      totalCommission,
      totalAdvances,
      netToPay,
    };
  }, [filteredCommissionItems, filteredAdvances]);

  const commissionByBarberChart = useMemo(() => {
    const map = new Map<string, { name: string; commission: number }>();
    for (const it of filteredCommissionItems) {
      const name = it.barber_name || 'Sem profissional';
      const curr = map.get(name) || { name, commission: 0 };
      curr.commission = roundCurrency(curr.commission + it.commission_amount);
      map.set(name, curr);
    }
    return Array.from(map.values())
      .sort((a, b) => b.commission - a.commission)
      .slice(0, 8);
  }, [filteredCommissionItems]);

  // ─── Contas a Receber & Pagar ───────────────────────────────────────
  const titlesMetrics = useMemo(() => {
    const recPaid = roundCurrency(
      receivables.filter((r) => r.status === 'paid').reduce((s, r) => s + r.amount, 0)
    );
    const recPending = roundCurrency(
      receivables.filter((r) => r.status !== 'paid').reduce((s, r) => s + r.amount, 0)
    );
    const recTotal = roundCurrency(recPaid + recPending);

    const payPaid = roundCurrency(
      payables.filter((p) => p.status === 'paid').reduce((s, p) => s + p.amount, 0)
    );
    const payPending = roundCurrency(
      payables.filter((p) => p.status !== 'paid').reduce((s, p) => s + p.amount, 0)
    );
    const payTotal = roundCurrency(payPaid + payPending);

    const overdueTotal = roundCurrency(
      [...receivables, ...payables]
        .filter((t) => t.status === 'overdue')
        .reduce((s, t) => s + t.amount, 0)
    );

    const projectedBalance = roundCurrency(recTotal - payTotal);

    return {
      recPaid,
      recPending,
      recTotal,
      payPaid,
      payPending,
      payTotal,
      overdueTotal,
      projectedBalance,
    };
  }, [receivables, payables]);

  const renderStatusBadge = (status: FinancialTitleRow['status']) => {
    if (status === 'paid') {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-xl text-[11px] font-semibold bg-success/15 text-success border border-success/30">
          Liquidado
        </span>
      );
    }
    if (status === 'overdue') {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-xl text-[11px] font-semibold bg-danger/15 text-danger border border-danger/30">
          Vencido
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-xl text-[11px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
        Pendente
      </span>
    );
  };

  const activeRows = subTab === 'receivables' ? receivables : payables;
  const hasOverdueTitles = titlesMetrics.overdueTotal > 0;

  return (
    <div className="space-y-6">
      {/* Sub-seletor + Filtro contextual */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex rounded-xl bg-card dark:bg-card-dark border border-line dark:border-border-dark p-1 overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => onChangeSubTab('commissions')}
            className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
              subTab === 'commissions'
                ? 'bg-primary/15 text-primary-dark dark:text-primary border border-primary/30'
                : 'text-ink-soft hover:text-ink border border-transparent'
            }`}
          >
            Extrato de Comissões
          </button>
          <button
            type="button"
            onClick={() => onChangeSubTab('receivables')}
            className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
              subTab === 'receivables'
                ? 'bg-primary/15 text-primary-dark dark:text-primary border border-primary/30'
                : 'text-ink-soft hover:text-ink border border-transparent'
            }`}
          >
            A Receber ({receivables.length})
          </button>
          <button
            type="button"
            onClick={() => onChangeSubTab('payables')}
            className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
              subTab === 'payables'
                ? 'bg-primary/15 text-primary-dark dark:text-primary border border-primary/30'
                : 'text-ink-soft hover:text-ink border border-transparent'
            }`}
          >
            A Pagar ({payables.length})
          </button>
        </div>

        {subTab === 'commissions' ? (
          <select
            aria-label="Filtrar comissão por profissional"
            value={selectedBarberId}
            onChange={(e) => onSelectBarberId(e.target.value)}
            className="bg-card dark:bg-card-dark border border-line dark:border-border-dark rounded-xl px-3 py-2 text-xs font-semibold text-ink dark:text-white focus:border-primary focus:outline-none min-w-[200px]"
          >
            <option value="all">Todos os barbeiros</option>
            {availableBarbers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        ) : (
          <select
            aria-label="Filtrar títulos por data"
            value={dateFieldMode}
            onChange={(e) => onChangeDateFieldMode(e.target.value as 'due_date' | 'paid_at')}
            className="bg-card dark:bg-card-dark border border-line dark:border-border-dark rounded-xl px-3 py-2 text-xs font-semibold text-ink dark:text-white focus:border-primary focus:outline-none"
          >
            <option value="due_date">Data de vencimento</option>
            <option value="paid_at">Data de baixa / pagamento</option>
          </select>
        )}
      </div>

      {/* SUB-ABA 1: COMISSÕES */}
      {subTab === 'commissions' && (
        <div className="space-y-6">
          <section className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 sm:p-6 shadow-xs space-y-4">
            <div>
              <span className="text-xs font-semibold text-ink-soft block">
                Líquido a Repassar
              </span>
              <div className="mt-1 font-display text-[32px] sm:text-[40px] font-extrabold tabular-nums tracking-tight leading-none text-ink dark:text-white">
                {fmtBRL(commissionMetrics.netToPay)}
              </div>
              <p className="mt-2 text-xs text-ink-soft">
                Comissões sobre o valor aplicado após rateio de descontos, descontados os vales do período.
              </p>
            </div>

            <div className="border-t border-line dark:border-border-dark pt-4 grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <span className="text-xs text-ink-soft block">Comissão bruta</span>
                <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink dark:text-white">
                  {fmtBRL(commissionMetrics.totalCommission)}
                </span>
              </div>

              <div>
                <span className="text-xs text-ink-soft block">Vales / adiantamentos</span>
                <span className="mt-1 block font-display text-lg font-bold tabular-nums text-danger">
                  {commissionMetrics.totalAdvances > 0 ? `- ${fmtBRL(commissionMetrics.totalAdvances)}` : fmtBRL(0)}
                </span>
              </div>

              <div>
                <span className="text-xs text-ink-soft block">Base aplicada</span>
                <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink dark:text-white">
                  {fmtBRL(commissionMetrics.appliedBase)}
                </span>
              </div>

              <div>
                <span className="text-xs text-ink-soft block">Produção bruta</span>
                <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink-soft">
                  {fmtBRL(commissionMetrics.grossProduction)}
                </span>
              </div>
            </div>
          </section>

          {loading ? (
            <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark px-4 py-3 text-sm text-ink-soft">
              Calculando extrato de comissões...
            </div>
          ) : filteredCommissionItems.length === 0 ? (
            <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark px-4 py-3 text-sm text-ink-soft">
              Nenhum item faturado encontrado para o profissional e período selecionados.
            </div>
          ) : (
            <>
              {selectedBarberId === 'all' && commissionByBarberChart.length > 0 && (
                <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 space-y-3">
                  <h3 className="font-display text-sm font-bold text-ink dark:text-white">
                    Comissões por profissional
                  </h3>
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={commissionByBarberChart} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-line)" horizontal={false} />
                        <XAxis type="number" tickFormatter={fmtCompactBRL} tick={{ fontSize: 11, fill: 'var(--color-ink-soft)' }} />
                        <YAxis type="category" dataKey="name" width={104} tick={{ fontSize: 11, fill: 'var(--color-ink-soft)' }} />
                        <Tooltip
                          formatter={(val: unknown) => [fmtBRL(Number(val || 0)), 'Comissão']}
                          contentStyle={{
                            backgroundColor: 'var(--color-card)',
                            borderColor: 'var(--color-line)',
                            borderRadius: '12px',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="commission" fill="#D99A2B" radius={[0, 6, 6, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              <div className="bg-card dark:bg-card-dark border border-line dark:border-border-dark rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-line dark:border-border-dark flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-ink dark:text-white">
                    Extrato Analítico de Comissões
                  </h3>
                  <span className="text-xs text-ink-soft">{filteredCommissionItems.length} item(ns)</span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-line dark:border-border-dark bg-cream dark:bg-surface-dark text-xs text-ink-soft">
                        <th className="py-3 px-3 font-semibold">Data / Baixa</th>
                        <th className="py-3 px-3 font-semibold">Comanda</th>
                        <th className="py-3 px-3 font-semibold">Cliente</th>
                        <th className="py-3 px-3 font-semibold">Item</th>
                        <th className="py-3 px-3 font-semibold">Pagamento</th>
                        <th className="py-3 px-3 font-semibold text-right">Bruto</th>
                        <th className="py-3 px-3 font-semibold text-right">Desconto</th>
                        <th className="py-3 px-3 font-semibold text-right">Aplicado</th>
                        <th className="py-3 px-3 font-semibold text-right">%</th>
                        <th className="py-3 px-3 font-semibold text-right">Comissão</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/60 dark:divide-border-dark text-xs text-ink dark:text-white">
                      {filteredCommissionItems.map((it) => (
                        <tr key={`${it.comanda_id}-${it.id}`} className="hover:bg-cream/60 dark:hover:bg-white/5 transition-colors">
                          <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">{fmtDateTime(it.closedAt)}</td>
                          <td className="py-2.5 px-3 font-mono text-primary-dark dark:text-primary">{it.comandaShortId}</td>
                          <td className="py-2.5 px-3 font-medium truncate max-w-[140px]">{it.clientName}</td>
                          <td className="py-2.5 px-3">
                            <div className="font-medium">{it.item_name}</div>
                            {selectedBarberId === 'all' && (
                              <div className="text-[11px] text-ink-soft">{it.barber_name}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3">{it.paymentMethodLabel}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums">{fmtBRL(it.catalog_price)}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-ink-soft">
                            {it.total_discount > 0 ? `- ${fmtBRL(it.total_discount)}` : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold tabular-nums">{fmtBRL(it.applied_amount)}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-ink-soft">{it.commission_rate}%</td>
                          <td className="py-2.5 px-3 text-right font-bold tabular-nums text-primary-dark dark:text-primary">
                            {fmtBRL(it.commission_amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* SUB-ABAS 2 e 3: CONTAS A RECEBER & A PAGAR */}
      {(subTab === 'receivables' || subTab === 'payables') && (
        <div className="space-y-6">
          <section
            className={`rounded-xl border p-4 sm:p-6 shadow-xs space-y-4 ${
              hasOverdueTitles
                ? 'border-danger/40 bg-danger/[0.04] dark:bg-danger/10'
                : 'border-line dark:border-border-dark bg-card dark:bg-card-dark'
            }`}
          >
            <div>
              <span className={`text-xs font-semibold block ${hasOverdueTitles ? 'text-danger' : 'text-ink-soft'}`}>
                {hasOverdueTitles
                  ? 'Títulos vencidos (em atraso)'
                  : subTab === 'receivables'
                    ? 'Total a Receber no Período'
                    : 'Total a Pagar no Período'}
              </span>
              <div
                className={`mt-1 font-display text-[32px] sm:text-[40px] font-extrabold tabular-nums tracking-tight leading-none ${
                  hasOverdueTitles ? 'text-danger' : 'text-ink dark:text-white'
                }`}
              >
                {fmtBRL(
                  hasOverdueTitles
                    ? titlesMetrics.overdueTotal
                    : subTab === 'receivables'
                      ? titlesMetrics.recTotal
                      : titlesMetrics.payTotal
                )}
              </div>
              <p className="mt-2 text-xs text-ink-soft">
                {hasOverdueTitles
                  ? 'Títulos com vencimento expirado aguardando baixa ou renegociação.'
                  : subTab === 'receivables'
                    ? `Liquidado: ${fmtBRL(titlesMetrics.recPaid)} · Pendente: ${fmtBRL(titlesMetrics.recPending)}`
                    : `Liquidado: ${fmtBRL(titlesMetrics.payPaid)} · Pendente: ${fmtBRL(titlesMetrics.payPending)}`}
              </p>
            </div>

            <div className="border-t border-line dark:border-border-dark pt-4 grid grid-cols-3 gap-4">
              <div>
                <span className="text-xs text-ink-soft block">A Receber</span>
                <span className="mt-1 block font-display text-lg font-bold tabular-nums text-success">
                  {fmtBRL(titlesMetrics.recTotal)}
                </span>
              </div>

              <div>
                <span className="text-xs text-ink-soft block">A Pagar</span>
                <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink dark:text-white">
                  {fmtBRL(titlesMetrics.payTotal)}
                </span>
              </div>

              <div>
                <span className="text-xs text-ink-soft block">Saldo previsto</span>
                <span
                  className={`mt-1 block font-display text-lg font-bold tabular-nums ${
                    titlesMetrics.projectedBalance >= 0 ? 'text-success' : 'text-danger'
                  }`}
                >
                  {fmtBRL(titlesMetrics.projectedBalance)}
                </span>
              </div>
            </div>
          </section>

          {loading ? (
            <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark px-4 py-3 text-sm text-ink-soft">
              Carregando títulos do período...
            </div>
          ) : activeRows.length === 0 ? (
            <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark px-4 py-3 text-sm text-ink-soft">
              Nenhum título de {subTab === 'receivables' ? 'Contas a Receber' : 'Contas a Pagar'} encontrado para o período selecionado.
            </div>
          ) : (
            <div className="bg-card dark:bg-card-dark border border-line dark:border-border-dark rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-line dark:border-border-dark flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-ink dark:text-white">
                  {subTab === 'receivables' ? 'Contas a Receber' : 'Contas a Pagar'}
                </h3>
                <span className="text-xs text-ink-soft">{activeRows.length} título(s)</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-line dark:border-border-dark bg-cream dark:bg-surface-dark text-xs text-ink-soft">
                      <th className="py-3 px-4 font-semibold">Vencimento</th>
                      <th className="py-3 px-4 font-semibold">Descrição</th>
                      <th className="py-3 px-4 font-semibold">Cliente / Fornecedor</th>
                      <th className="py-3 px-4 font-semibold">Categoria</th>
                      <th className="py-3 px-4 font-semibold text-right">Valor</th>
                      <th className="py-3 px-4 font-semibold text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/60 dark:divide-border-dark text-xs text-ink dark:text-white">
                    {activeRows.map((row) => (
                      <tr key={row.id} className="hover:bg-cream/60 dark:hover:bg-white/5 transition-colors">
                        <td className="py-3 px-4 tabular-nums whitespace-nowrap">{fmtDate(row.dueDate)}</td>
                        <td className="py-3 px-4 font-medium">{row.description}</td>
                        <td className="py-3 px-4">{row.partyName}</td>
                        <td className="py-3 px-4 text-ink-soft">{row.category}</td>
                        <td className="py-3 px-4 text-right font-semibold tabular-nums">{fmtBRL(row.amount)}</td>
                        <td className="py-3 px-4 text-center">{renderStatusBadge(row.status)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
