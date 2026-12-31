import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import type { PaidComandaDetail, PaymentCategoryKey } from '../../src/modules/reports/reportsDataService';
import { roundCurrency } from '../../src/utils/financial/discountAllocation';

const fmtBRL = (v: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

const fmtCompactBRL = (v: number) =>
  v >= 1000 ? `R$ ${(v / 1000).toFixed(1).replace('.', ',')}k` : `R$ ${Math.round(v)}`;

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

const fmtDayKey = (d?: string | null) => {
  if (!d) return null;
  const parsed = new Date(d);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
  });
};

const fmtHourKey = (d?: string | null) => {
  if (!d) return null;
  const parsed = new Date(d);
  if (Number.isNaN(parsed.getTime())) return null;
  const hourStr = parsed.toLocaleTimeString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    hour12: false,
  });
  return `${hourStr}h`;
};

const PAYMENT_PIE_COLORS = ['#178A50', '#D99A2B', '#6B6252', '#14B8A6', '#A96F14'];

interface ReportsSalesTabProps {
  comandas: PaidComandaDetail[];
  loading: boolean;
  selectedStaff: string;
  onSelectStaff: (staff: string) => void;
  selectedPayment: 'all' | PaymentCategoryKey;
  onSelectPayment: (method: 'all' | PaymentCategoryKey) => void;
  availableStaff: string[];
}

export const ReportsSalesTab: React.FC<ReportsSalesTabProps> = ({
  comandas,
  loading,
  selectedStaff,
  onSelectStaff,
  selectedPayment,
  onSelectPayment,
  availableStaff,
}) => {
  const filteredComandas = useMemo(() => {
    return comandas.filter((c) => {
      if (selectedStaff !== 'all' && !c.staffNames.includes(selectedStaff)) {
        return false;
      }
      if (selectedPayment !== 'all') {
        if (selectedPayment === 'club' && c.paymentBreakdown.club <= 0 && c.primaryPaymentCategory !== 'club') {
          return false;
        }
        if (selectedPayment !== 'club' && c.paymentBreakdown[selectedPayment] <= 0 && c.primaryPaymentCategory !== selectedPayment) {
          return false;
        }
      }
      return true;
    });
  }, [comandas, selectedStaff, selectedPayment]);

  const metrics = useMemo(() => {
    const grossTotal = roundCurrency(filteredComandas.reduce((s, c) => s + c.catalogTotal, 0));
    const discountTotal = roundCurrency(filteredComandas.reduce((s, c) => s + c.discountTotal, 0));
    const netTotal = roundCurrency(filteredComandas.reduce((s, c) => s + c.appliedTotal, 0));
    const avgTicket = filteredComandas.length > 0 ? roundCurrency(netTotal / filteredComandas.length) : 0;

    const payments = {
      pix: roundCurrency(filteredComandas.reduce((s, c) => s + c.paymentBreakdown.pix, 0)),
      credit: roundCurrency(filteredComandas.reduce((s, c) => s + c.paymentBreakdown.credit, 0)),
      debit: roundCurrency(filteredComandas.reduce((s, c) => s + c.paymentBreakdown.debit, 0)),
      cash: roundCurrency(filteredComandas.reduce((s, c) => s + c.paymentBreakdown.cash, 0)),
      clubCount: filteredComandas.filter((c) => c.primaryPaymentCategory === 'club' || c.paymentBreakdown.club > 0).length,
    };

    return { grossTotal, discountTotal, netTotal, avgTicket, payments };
  }, [filteredComandas]);

  const charts = useMemo(() => {
    // 1. Evolução diária do faturamento (Linha)
    const byDay = new Map<string, { label: string; sortKey: number; bruto: number; liquido: number }>();
    // 2. Horários de pico (Barra)
    const byHour = new Map<string, { label: string; total: number; vendas: number }>();
    // 3. Por profissional (Barra)
    const byStaff = new Map<string, { name: string; total: number }>();
    // 4. Por categoria (Barra)
    const byCategory = new Map<string, { name: string; total: number }>();
    // 5. Top serviços / itens (Barra)
    const byService = new Map<string, { name: string; total: number; qty: number }>();

    for (const c of filteredComandas) {
      const day = fmtDayKey(c.closedAt);
      if (day) {
        const ts = new Date(c.closedAt).getTime();
        const curr = byDay.get(day) || { label: day, sortKey: ts, bruto: 0, liquido: 0 };
        curr.bruto = roundCurrency(curr.bruto + c.catalogTotal);
        curr.liquido = roundCurrency(curr.liquido + c.appliedTotal);
        curr.sortKey = Math.min(curr.sortKey, ts);
        byDay.set(day, curr);
      }

      const hour = fmtHourKey(c.closedAt);
      if (hour) {
        const curr = byHour.get(hour) || { label: hour, total: 0, vendas: 0 };
        curr.total = roundCurrency(curr.total + c.catalogTotal);
        curr.vendas += 1;
        byHour.set(hour, curr);
      }

      if (c.allocatedItems.length > 0) {
        for (const it of c.allocatedItems) {
          const staffName = it.barber_name || 'Sem profissional';
          const staffEntry = byStaff.get(staffName) || { name: staffName, total: 0 };
          staffEntry.total = roundCurrency(staffEntry.total + it.catalog_price);
          byStaff.set(staffName, staffEntry);

          const catLabel =
            it.item_type === 'product'
              ? 'Produtos'
              : it.item_type === 'club_service'
                ? 'Clube'
                : 'Serviços';
          const catEntry = byCategory.get(catLabel) || { name: catLabel, total: 0 };
          catEntry.total = roundCurrency(catEntry.total + it.catalog_price);
          byCategory.set(catLabel, catEntry);

          const itemName = it.item_name || 'Item';
          const svcEntry = byService.get(itemName) || { name: itemName, total: 0, qty: 0 };
          svcEntry.total = roundCurrency(svcEntry.total + it.catalog_price);
          svcEntry.qty += it.quantity || 1;
          byService.set(itemName, svcEntry);
        }
      } else {
        const staffName = c.staffNames[0] || 'Sem profissional';
        const staffEntry = byStaff.get(staffName) || { name: staffName, total: 0 };
        staffEntry.total = roundCurrency(staffEntry.total + c.catalogTotal);
        byStaff.set(staffName, staffEntry);
      }
    }

    const evolution = Array.from(byDay.values()).sort((a, b) => a.sortKey - b.sortKey);
    const hours = Array.from(byHour.values()).sort((a, b) => a.label.localeCompare(b.label));
    const staff = Array.from(byStaff.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);
    const categories = Array.from(byCategory.values()).sort((a, b) => b.total - a.total);
    const topServices = Array.from(byService.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);

    const paymentMethods = [
      { name: 'PIX', value: metrics.payments.pix },
      { name: 'Crédito', value: metrics.payments.credit },
      { name: 'Débito', value: metrics.payments.debit },
      { name: 'Dinheiro', value: metrics.payments.cash },
    ].filter((item) => item.value > 0);

    return { evolution, hours, staff, categories, topServices, paymentMethods };
  }, [filteredComandas, metrics.payments]);

  const hasData = filteredComandas.length > 0;

  return (
    <div className="space-y-6">
      {/* Bloco Dominante: Faturamento Bruto + Ticket Médio e Vendas subordinados */}
      <section className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
          <div>
            <span className="text-xs font-semibold text-ink-soft block">
              Faturamento Bruto
            </span>
            <div className="mt-1 font-display text-[32px] sm:text-[40px] font-extrabold tabular-nums tracking-tight leading-none text-ink dark:text-white">
              {fmtBRL(metrics.grossTotal)}
            </div>
            <p className="mt-2 text-xs text-ink-soft">
              Soma do valor de tabela em comandas pagas/fechadas no período.
            </p>
          </div>

          {/* Filtros inline compactos */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filtrar por profissional"
              value={selectedStaff}
              onChange={(e) => onSelectStaff(e.target.value)}
              className="bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl px-3 py-2 text-xs font-semibold text-ink dark:text-white focus:border-primary focus:outline-none"
            >
              <option value="all">Todos os profissionais</option>
              {availableStaff.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por forma de pagamento"
              value={selectedPayment}
              onChange={(e) => onSelectPayment(e.target.value as 'all' | PaymentCategoryKey)}
              className="bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl px-3 py-2 text-xs font-semibold text-ink dark:text-white focus:border-primary focus:outline-none"
            >
              <option value="all">Todas as formas</option>
              <option value="pix">PIX</option>
              <option value="credit">Cartão de Crédito</option>
              <option value="debit">Cartão de Débito</option>
              <option value="cash">Dinheiro</option>
              <option value="club">Crédito Clube</option>
            </select>
          </div>
        </div>

        {/* Subordinados em linha compacta */}
        <div className="border-t border-line dark:border-border-dark pt-4 grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <span className="text-xs text-ink-soft block">Ticket médio</span>
            <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink dark:text-white">
              {fmtBRL(metrics.avgTicket)}
            </span>
          </div>

          <div>
            <span className="text-xs text-ink-soft block">Vendas (comandas)</span>
            <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink dark:text-white">
              {filteredComandas.length}
            </span>
          </div>

          <div>
            <span className="text-xs text-ink-soft block">Faturamento líquido</span>
            <span className="mt-1 block font-display text-lg font-bold tabular-nums text-success">
              {fmtBRL(metrics.netTotal)}
            </span>
          </div>

          <div>
            <span className="text-xs text-ink-soft block">Descontos concedidos</span>
            <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink-soft">
              {metrics.discountTotal > 0 ? `- ${fmtBRL(metrics.discountTotal)}` : fmtBRL(0)}
            </span>
          </div>
        </div>
      </section>

      {/* Estado vazio em UMA linha — sem 5 cards vazios */}
      {loading ? (
        <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark px-4 py-3 text-sm text-ink-soft">
          Carregando vendas e indicadores do período...
        </div>
      ) : !hasData ? (
        <div
          data-testid="reports-comandas-table"
          className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark px-4 py-3 text-sm text-ink-soft flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
        >
          <span>Nenhuma venda concluída encontrada para o período e filtros selecionados.</span>
          {(selectedStaff !== 'all' || selectedPayment !== 'all') && (
            <button
              type="button"
              onClick={() => {
                onSelectStaff('all');
                onSelectPayment('all');
              }}
              className="text-xs font-semibold text-primary-dark dark:text-primary hover:underline self-start sm:self-auto"
            >
              Limpar filtros
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Linha 1 de Gráficos: Evolução do Faturamento (Linha) + Métodos de Pagamento (Pizza) */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-ink dark:text-white">
                  Evolução do faturamento
                </h3>
                <span className="text-xs text-ink-soft">Bruto por dia</span>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={charts.evolution} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-line)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--color-ink-soft)' }} />
                    <YAxis tickFormatter={fmtCompactBRL} tick={{ fontSize: 11, fill: 'var(--color-ink-soft)' }} width={64} />
                    <Tooltip
                      formatter={(val: unknown) => [fmtBRL(Number(val || 0)), 'Faturamento Bruto']}
                      contentStyle={{
                        backgroundColor: 'var(--color-card)',
                        borderColor: 'var(--color-line)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="bruto"
                      stroke="#D99A2B"
                      strokeWidth={2.5}
                      dot={{ r: 3, fill: '#D99A2B' }}
                      activeDot={{ r: 5 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-ink dark:text-white">
                  Métodos de pagamento
                </h3>
                {metrics.payments.clubCount > 0 && (
                  <span className="text-xs text-ink-soft">
                    +{metrics.payments.clubCount} Clube
                  </span>
                )}
              </div>
              {charts.paymentMethods.length > 0 ? (
                <div className="space-y-3">
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={charts.paymentMethods}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={44}
                          outerRadius={72}
                          paddingAngle={2}
                        >
                          {charts.paymentMethods.map((entry, idx) => (
                            <Cell
                              key={entry.name}
                              fill={PAYMENT_PIE_COLORS[idx % PAYMENT_PIE_COLORS.length]}
                            />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(val: unknown) => fmtBRL(Number(val || 0))}
                          contentStyle={{
                            backgroundColor: 'var(--color-card)',
                            borderColor: 'var(--color-line)',
                            borderRadius: '12px',
                            fontSize: '12px',
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {charts.paymentMethods.map((item, idx) => (
                      <div key={item.name} className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-ink-soft truncate">
                          <span
                            className="size-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: PAYMENT_PIE_COLORS[idx % PAYMENT_PIE_COLORS.length] }}
                          />
                          {item.name}
                        </span>
                        <span className="font-semibold tabular-nums text-ink dark:text-white">
                          {fmtBRL(item.value)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-ink-soft">Apenas atendimentos por crédito de clube neste recorte.</p>
              )}
            </div>
          </div>

          {/* Linha 2 de Gráficos: Barras para Profissional, Categoria, Top Serviços e Horários */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {charts.staff.length > 0 && (
              <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 space-y-3">
                <h3 className="font-display text-sm font-bold text-ink dark:text-white">
                  Por profissional
                </h3>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={charts.staff} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-line)" horizontal={false} />
                      <XAxis type="number" tickFormatter={fmtCompactBRL} tick={{ fontSize: 11, fill: 'var(--color-ink-soft)' }} />
                      <YAxis type="category" dataKey="name" width={104} tick={{ fontSize: 11, fill: 'var(--color-ink-soft)' }} />
                      <Tooltip
                        formatter={(val: unknown) => [fmtBRL(Number(val || 0)), 'Faturamento']}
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

            {charts.categories.length > 0 && (
              <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 space-y-3">
                <h3 className="font-display text-sm font-bold text-ink dark:text-white">
                  Por categoria
                </h3>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={charts.categories} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-line)" />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--color-ink-soft)' }} />
                      <YAxis tickFormatter={fmtCompactBRL} tick={{ fontSize: 11, fill: 'var(--color-ink-soft)' }} width={64} />
                      <Tooltip
                        formatter={(val: unknown) => [fmtBRL(Number(val || 0)), 'Faturamento']}
                        contentStyle={{
                          backgroundColor: 'var(--color-card)',
                          borderColor: 'var(--color-line)',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="total" fill="#178A50" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {charts.topServices.length > 0 && (
              <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 space-y-3">
                <h3 className="font-display text-sm font-bold text-ink dark:text-white">
                  Top serviços e itens
                </h3>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={charts.topServices} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-line)" horizontal={false} />
                      <XAxis type="number" tickFormatter={fmtCompactBRL} tick={{ fontSize: 11, fill: 'var(--color-ink-soft)' }} />
                      <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 11, fill: 'var(--color-ink-soft)' }} />
                      <Tooltip
                        formatter={(val: unknown) => [fmtBRL(Number(val || 0)), 'Faturamento']}
                        contentStyle={{
                          backgroundColor: 'var(--color-card)',
                          borderColor: 'var(--color-line)',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="total" fill="#A96F14" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {charts.hours.length > 0 && (
              <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 space-y-3">
                <h3 className="font-display text-sm font-bold text-ink dark:text-white">
                  Faturamento por horário
                </h3>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={charts.hours} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-line)" />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--color-ink-soft)' }} />
                      <YAxis tickFormatter={fmtCompactBRL} tick={{ fontSize: 11, fill: 'var(--color-ink-soft)' }} width={64} />
                      <Tooltip
                        formatter={(val: unknown) => [fmtBRL(Number(val || 0)), 'Faturamento']}
                        contentStyle={{
                          backgroundColor: 'var(--color-card)',
                          borderColor: 'var(--color-line)',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="total" fill="#6B6252" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>

          {/* Tabela de Comandas Faturadas */}
          <div className="bg-card dark:bg-card-dark border border-line dark:border-border-dark rounded-xl overflow-hidden" data-testid="reports-comandas-table">
            <div className="px-4 py-3 border-b border-line dark:border-border-dark flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-ink dark:text-white">
                Comandas Faturadas no Período
              </h3>
              <span className="text-xs text-ink-soft">{filteredComandas.length} registro(s)</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line dark:border-border-dark bg-cream dark:bg-surface-dark text-xs text-ink-soft">
                    <th className="py-3 px-4 font-semibold">Nº Comanda</th>
                    <th className="py-3 px-4 font-semibold">Fechamento</th>
                    <th className="py-3 px-4 font-semibold">Cliente</th>
                    <th className="py-3 px-4 font-semibold">Profissional</th>
                    <th className="py-3 px-4 font-semibold">Pagamento</th>
                    <th className="py-3 px-4 font-semibold text-right">Bruto</th>
                    <th className="py-3 px-4 font-semibold text-right">Desconto</th>
                    <th className="py-3 px-4 font-semibold text-right">Líquido</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60 dark:divide-border-dark text-xs text-ink dark:text-white">
                  {filteredComandas.map((c) => (
                    <tr key={c.id} className="hover:bg-cream/60 dark:hover:bg-white/5 transition-colors">
                      <td className="py-3 px-4 font-mono font-medium text-primary-dark dark:text-primary">{c.shortId}</td>
                      <td className="py-3 px-4 tabular-nums">{fmtDateTime(c.closedAt)}</td>
                      <td className="py-3 px-4 font-medium">{c.clientName}</td>
                      <td className="py-3 px-4">
                        {c.staffNames.length > 0 ? c.staffNames.join(', ') : '-'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1">
                          {c.paymentMethodLabels.map((lbl, idx) => (
                            <span
                              key={idx}
                              className="inline-flex items-center px-2 py-0.5 rounded-xl text-[11px] font-medium bg-cream dark:bg-surface-dark border border-line dark:border-border-dark"
                            >
                              {lbl}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">{fmtBRL(c.catalogTotal)}</td>
                      <td className="py-3 px-4 text-right tabular-nums text-ink-soft">
                        {c.discountTotal > 0 ? `- ${fmtBRL(c.discountTotal)}` : '-'}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums">
                        {fmtBRL(c.appliedTotal)}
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
  );
};
