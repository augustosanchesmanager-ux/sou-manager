import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Ban, CalendarRange, CheckCircle2, CreditCard, Search } from 'lucide-react';
import Toast from '../components/Toast';
import Modal from '../components/ui/Modal';
import { useAuth } from '../context/AuthContext';
import { formatCurrency } from '../shared/format/currency';
import type { CancelReason, ReceivableStatus } from '../domain/chefClub';
import { cancelReasonLabels, isCancelReason, receivableStatusLabels, receivableStatusMeta } from '../domain/chefClub';
import {
    loadReceivablePage,
    settleReceivableWithDetails,
    cancelSingleReceivable,
    canPayReceivable,
    canCancelReceivable,
    getDisplayStatus,
    filterReceivables,
    computeReceivableTotals,
} from '../application/chefClub';
import type {
    ReceivableRecord,
    ClientRecord,
    PlanRecord,
    SubscriptionSummaryRecord,
} from '../application/chefClub';

const paymentMethods = ['Pix', 'Dinheiro', 'Crédito', 'Débito', 'Outros'];

import { formatDateOnlyPtBr } from '../shared/dates/timezone';

const formatDate = (value?: string | null) => {
    if (!value) return 'Sem data';
    return formatDateOnlyPtBr(value);
};

const toDateInput = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const getCurrentMonthRange = () => {
    const now = new Date();
    return {
        start: toDateInput(new Date(now.getFullYear(), now.getMonth(), 1)),
        end: toDateInput(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
    };
};

const ChefClubReceivables: React.FC = () => {
    const { tenantId } = useAuth();
    const navigate = useNavigate();
    const monthRange = useMemo(() => getCurrentMonthRange(), []);

    const [receivables, setReceivables] = useState<ReceivableRecord[]>([]);
    const [clients, setClients] = useState<Record<string, ClientRecord>>({});
    const [plans, setPlans] = useState<Record<string, PlanRecord>>({});
    const [subscriptions, setSubscriptions] = useState<Record<string, SubscriptionSummaryRecord>>({});
    const [statusFilter, setStatusFilter] = useState<ReceivableStatus | 'all'>('all');
    const [search, setSearch] = useState('');
    const [periodStart, setPeriodStart] = useState(monthRange.start);
    const [periodEnd, setPeriodEnd] = useState(monthRange.end);
    const [loading, setLoading] = useState(true);
    const [paying, setPaying] = useState(false);
    const [selected, setSelected] = useState<ReceivableRecord | null>(null);
    const [paymentMethod, setPaymentMethod] = useState('Pix');
    const [paidAt, setPaidAt] = useState(toDateInput(new Date()));
    const [notes, setNotes] = useState('');
    const [selectedCancel, setSelectedCancel] = useState<ReceivableRecord | null>(null);
    const [cancelling, setCancelling] = useState(false);
    const [cancelReason, setCancelReason] = useState<CancelReason | ''>('');
    const [cancelObservation, setCancelObservation] = useState('');
    const [cancelSubscriptionToo, setCancelSubscriptionToo] = useState(false);
    const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
    const paymentInFlightRef = useRef(false);
    const cancelInFlightRef = useRef(false);

    const fetchReceivables = useCallback(async () => {
        if (!tenantId) {
            setReceivables([]);
            setSubscriptions({});
            setLoading(false);
            return;
        }

        setLoading(true);
        try {
            const data = await loadReceivablePage(tenantId, {
                status: statusFilter,
                dateFrom: periodStart,
                dateTo: periodEnd,
            });
            setReceivables(data.receivables);
            setClients(data.clients);
            setPlans(data.plans);
            setSubscriptions(data.subscriptions ?? {});
        } catch (error: any) {
            console.error('Erro ao carregar recebimentos do Clube:', error);
            setToast({ message: error?.message || 'Erro ao carregar recebimentos do Clube.', type: 'error' });
            setReceivables([]);
        } finally {
            setLoading(false);
        }
    }, [periodEnd, periodStart, statusFilter, tenantId]);

    useEffect(() => {
        void fetchReceivables();
    }, [fetchReceivables]);

    const filteredReceivables = useMemo(
        () => filterReceivables(receivables, clients, plans, search),
        [clients, plans, receivables, search],
    );

    const totals = useMemo(() => computeReceivableTotals(filteredReceivables), [filteredReceivables]);

    const metricCards = [
        {
            label: 'Total no período',
            value: formatCurrency(totals.total),
            helper: `${totals.count} mensalidades vigentes`,
            icon: 'account_balance_wallet',
            tone: 'text-slate-900 dark:text-white',
        },
        {
            label: 'Já recebido',
            value: formatCurrency(totals.paid),
            helper: 'Ciclos pagos e liberados',
            icon: 'verified',
            tone: 'text-emerald-700 dark:text-emerald-300',
        },
        {
            label: 'Em aberto',
            value: formatCurrency(totals.pending),
            helper: `${totals.statusCounts.pending} mensalidades pendentes`,
            icon: 'schedule',
            tone: 'text-amber-700 dark:text-amber-300',
        },
        {
            label: 'Atrasado',
            value: formatCurrency(totals.overdue),
            helper: `${totals.statusCounts.overdue} clientes para priorizar`,
            icon: 'priority_high',
            tone: 'text-red-700 dark:text-red-300',
        },
        {
            label: 'Canceladas / Anuladas',
            value: formatCurrency(totals.cancelled),
            helper: `${totals.statusCounts.cancelled + totals.statusCounts.refunded} cobranças anuladas`,
            icon: 'block',
            tone: 'text-slate-600 dark:text-slate-300',
        },
    ];

    const openPaymentModal = (receivable: ReceivableRecord) => {
        if (!canPayReceivable(receivable)) {
            setToast({ message: 'Somente recebimentos pendentes ou atrasados podem receber baixa.', type: 'info' });
            return;
        }

        setSelected(receivable);
        setPaymentMethod('Pix');
        setPaidAt(toDateInput(new Date()));
        setNotes('');
    };

    const confirmPayment = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!selected || paymentInFlightRef.current) return;

        paymentInFlightRef.current = true;
        setPaying(true);
        try {
            await settleReceivableWithDetails({
                receivableId: selected.id,
                paymentMethod,
                paidAt,
                notes,
            });

            setToast({ message: 'Recebimento baixado, receita lançada e créditos liberados.', type: 'success' });
            setSelected(null);
            await fetchReceivables();
        } catch (error: any) {
            console.error('Erro ao dar baixa no recebimento:', error);
            setToast({ message: error?.message || 'Erro ao dar baixa no recebimento.', type: 'error' });
        } finally {
            paymentInFlightRef.current = false;
            setPaying(false);
        }
    };

    const openCancelModal = (receivable: ReceivableRecord) => {
        if (!canCancelReceivable(receivable)) {
            setToast({ message: 'Somente recebimentos pendentes ou atrasados podem ser cancelados.', type: 'info' });
            return;
        }

        setSelectedCancel(receivable);
        setCancelReason('');
        setCancelObservation('');
        setCancelSubscriptionToo(false);
    };

    const confirmCancel = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!selectedCancel || !tenantId || cancelInFlightRef.current) return;

        if (!cancelReason) {
            setToast({ message: 'Selecione o motivo do cancelamento.', type: 'error' });
            return;
        }

        const linkedSubscriptionStatus = subscriptions[selectedCancel.subscription_id]?.status;
        const shouldCancelSubscription = linkedSubscriptionStatus !== 'canceled' && cancelSubscriptionToo;

        cancelInFlightRef.current = true;
        setCancelling(true);
        try {
            const result = await cancelSingleReceivable({
                receivableId: selectedCancel.id,
                tenantId,
                cancelReason,
                cancelObservation: cancelObservation || null,
                cancelSubscription: shouldCancelSubscription,
            });

            const feedback = result.subscriptionCancelled
                ? 'Fatura anulada e assinatura encerrada com sucesso.'
                : 'Fatura cancelada com sucesso.';

            setToast({ message: feedback, type: 'success' });
            setSelectedCancel(null);
            await fetchReceivables();
        } catch (error: any) {
            console.error('Erro ao cancelar fatura:', error);
            setToast({ message: error?.message || 'Erro ao cancelar fatura.', type: 'error' });
        } finally {
            cancelInFlightRef.current = false;
            setCancelling(false);
        }
    };

    const selectedClient = selected ? clients[selected.customer_id] : null;
    const selectedPlan = selected ? plans[selected.plan_id] : null;
    const selectedCancelClient = selectedCancel ? clients[selectedCancel.customer_id] : null;
    const selectedCancelPlan = selectedCancel ? plans[selectedCancel.plan_id] : null;
    const selectedCancelSubStatus = selectedCancel ? subscriptions[selectedCancel.subscription_id]?.status : undefined;
    const isCancelSubscriptionSelectable = selectedCancel ? selectedCancelSubStatus !== 'canceled' : false;

    const hasOverdueClub = totals.statusCounts.overdue > 0;

    return (
        <div className="mx-auto w-full max-w-7xl space-y-6 pb-16">
            {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

            {/* Cabeçalho + 1 Ação Principal */}
            <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink dark:text-white tracking-tight">
                        Club dos Chefes · Recebimentos
                    </h1>
                    <p className="mt-1 text-sm text-ink-soft">
                        Baixa de mensalidades e liberação de créditos do ciclo conectados ao caixa.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={() => navigate('/chef-club-subscriptions')}
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary-dark px-4 py-2.5 text-sm font-bold text-night shadow-xs transition-colors"
                    >
                        <span className="material-symbols-outlined text-base">group</span>
                        Assinaturas
                    </button>
                    <button
                        type="button"
                        onClick={fetchReceivables}
                        disabled={loading}
                        className="inline-flex items-center justify-center gap-2 rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark px-3 py-2.5 text-xs font-semibold text-ink-soft hover:text-ink transition-colors disabled:opacity-50"
                    >
                        <span className="material-symbols-outlined text-base">{loading ? 'progress_activity' : 'sync'}</span>
                        Atualizar
                    </button>
                </div>
            </header>

            {/* Bloco Dominante: Vencido grita quando > 0; senão primeiro card lidera */}
            <section
                className={`rounded-xl border p-4 sm:p-6 shadow-xs space-y-4 ${
                    hasOverdueClub
                        ? 'border-danger/40 bg-danger/[0.04] dark:bg-danger/10'
                        : 'border-line dark:border-border-dark bg-card dark:bg-card-dark'
                }`}
            >
                {(() => {
                    const overdueCard = metricCards.find((m) => m.label.toLowerCase().includes('atras') || m.label.toLowerCase().includes('vencid'));
                    const heroCard = (hasOverdueClub && overdueCard) ? overdueCard : metricCards[0];
                    const subCards = metricCards.filter((m) => m !== heroCard);
                    return (
                        <>
                            {heroCard && (
                                <div>
                                    <span className={`text-xs font-semibold block ${hasOverdueClub ? 'text-danger' : 'text-ink-soft'}`}>
                                        {heroCard.label}
                                    </span>
                                    <p className={`mt-1 font-display text-[32px] sm:text-[40px] font-extrabold tabular-nums tracking-tight leading-none ${hasOverdueClub ? 'text-danger' : 'text-ink dark:text-white'}`}>
                                        {heroCard.value}
                                    </p>
                                    <p className="mt-2 text-xs text-ink-soft">{heroCard.helper}</p>
                                </div>
                            )}
                            <div className="border-t border-line dark:border-border-dark pt-4 grid grid-cols-2 lg:grid-cols-4 gap-4">
                                {subCards.map((metric) => (
                                    <div key={metric.label}>
                                        <span className="text-xs text-ink-soft block">{metric.label}</span>
                                        <p className={`mt-1 font-display text-lg font-bold tabular-nums ${metric.tone}`}>
                                            {metric.value}
                                        </p>
                                        <p className="text-xs text-ink-soft">{metric.helper}</p>
                                    </div>
                                ))}
                            </div>
                        </>
                    );
                })()}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-card-dark">
                <div className="grid grid-cols-1 gap-3 xl:grid-cols-[1fr_auto_auto]">
                    <label className="relative">
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            placeholder="Buscar por cliente, telefone ou plano"
                            className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-10 pr-4 text-sm font-medium text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-primary focus:ring-2 focus:ring-primary/10 dark:border-white/10 dark:bg-white/5 dark:text-white"
                        />
                    </label>

                    <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-white/10 dark:bg-white/5 sm:flex-row sm:items-center">
                        <div className="flex items-center gap-2 px-1 text-xs font-bold text-slate-500 dark:text-slate-400">
                            <CalendarRange className="h-4 w-4" />
                            Período
                        </div>
                        <div className="flex items-center gap-2">
                            <input
                                type="date"
                                value={periodStart}
                                onChange={(event) => setPeriodStart(event.target.value)}
                                className="min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm font-semibold text-slate-800 outline-none [color-scheme:light] focus:border-primary dark:border-white/10 dark:bg-[#0F172A] dark:text-slate-100 dark:[color-scheme:dark]"
                            />
                            <span className="text-xs font-bold text-slate-400">até</span>
                            <input
                                type="date"
                                value={periodEnd}
                                onChange={(event) => setPeriodEnd(event.target.value)}
                                className="min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm font-semibold text-slate-800 outline-none [color-scheme:light] focus:border-primary dark:border-white/10 dark:bg-[#0F172A] dark:text-slate-100 dark:[color-scheme:dark]"
                            />
                        </div>
                    </div>

                    <div className="flex gap-2 overflow-x-auto pb-1">
                        {(['all', 'pending', 'overdue', 'paid', 'cancelled', 'refunded'] as const).map((status) => {
                            const isSelected = statusFilter === status;
                            return (
                                <button
                                    key={status}
                                    onClick={() => setStatusFilter(status)}
                                    className={`shrink-0 rounded-xl border px-3 py-2 text-xs font-bold transition-colors focus:outline-none focus:ring-2 focus:ring-primary/20 ${
                                        isSelected
                                            ? 'border-primary bg-primary text-night'
                                            : 'border-slate-200 bg-white text-slate-600 hover:border-primary/40 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                                    }`}
                                >
                                    {receivableStatusLabels[status]}
                                    <span className="ml-2 text-[11px] opacity-70">{status === 'all' ? totals.statusCounts.all : totals.statusCounts[status]}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            </section>

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-card-dark">
                <div className="border-b border-slate-200 px-4 py-4 dark:border-white/10 md:px-5">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                        <div>
                            <h2 className="text-base font-black text-slate-900 dark:text-white">Mensalidades do ciclo</h2>
                            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                                Cada baixa usa o fluxo real: lançamento financeiro e liberação dos créditos do Clube.
                            </p>
                        </div>
                        <span className="text-xs font-bold text-slate-500 dark:text-slate-400">{filteredReceivables.length} registros</span>
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full min-w-[1040px] text-left">
                        <thead className="border-b border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-white/5">
                            <tr>
                                {['Cliente', 'Plano', 'Ciclo', 'Vencimento', 'Valor', 'Status', 'Pagamento', 'Ações'].map((column) => (
                                    <th key={column} className="px-5 py-3 text-xs font-bold text-slate-500 dark:text-slate-400">
                                        {column}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                            {loading ? (
                                <tr>
                                    <td colSpan={8} className="px-6 py-16 text-center">
                                        <div className="mx-auto flex max-w-xs flex-col items-center">
                                            <div className="h-10 w-10 animate-spin rounded-full border-2 border-slate-200 border-b-primary-dark dark:border-white/10" />
                                            <p className="mt-4 text-sm font-bold text-slate-600 dark:text-slate-300">Carregando recebimentos</p>
                                        </div>
                                    </td>
                                </tr>
                            ) : filteredReceivables.length === 0 ? (
                                <tr>
                                    <td colSpan={8} className="px-4 py-4">
                                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                                            <p className="text-sm text-ink-soft">
                                                <strong className="text-ink dark:text-white">Nenhum recebimento encontrado</strong> — ajuste o período ou confira as assinaturas ativas.
                                            </p>
                                            <button
                                                type="button"
                                                onClick={() => navigate('/chef-club-subscriptions')}
                                                className="px-3 py-1.5 rounded-xl border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark text-xs font-semibold text-ink dark:text-white hover:border-primary/40 shrink-0"
                                            >
                                                Ver Assinaturas
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ) : (
                                filteredReceivables.map((receivable) => {
                                    const client = clients[receivable.customer_id];
                                    const plan = plans[receivable.plan_id];
                                    const displayStatus = getDisplayStatus(receivable);
                                    const status = receivableStatusMeta[displayStatus];
                                    const canPay = canPayReceivable(receivable);
                                    const canCancel = canCancelReceivable(receivable);
                                    const cancelReasonLabel =
                                        receivable.cancel_reason && isCancelReason(receivable.cancel_reason)
                                            ? cancelReasonLabels[receivable.cancel_reason]
                                            : null;

                                    return (
                                        <tr key={receivable.id} className="transition-colors hover:bg-slate-50/80 dark:hover:bg-white/5">
                                            <td className="px-5 py-4 align-top">
                                                <p className="max-w-[220px] truncate text-sm font-black text-slate-900 dark:text-white">{client?.name || 'Cliente não encontrado'}</p>
                                                <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">{client?.phone || 'Sem telefone'}</p>
                                            </td>
                                            <td className="px-5 py-4 align-top">
                                                <p className="text-sm font-black text-ink dark:text-primary-dark">{plan?.name || 'Plano não encontrado'}</p>
                                                <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                                                    Mensalidade recorrente
                                                </p>
                                            </td>
                                            <td className="px-5 py-4 align-top">
                                                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{formatDate(receivable.billing_cycle_start)}</p>
                                                <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                                                    até {formatDate(receivable.billing_cycle_end)}
                                                </p>
                                            </td>
                                            <td className="px-5 py-4 align-top">
                                                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{formatDate(receivable.due_date)}</p>
                                            </td>
                                            <td className="px-5 py-4 align-top">
                                                <p className="text-sm font-black text-slate-900 dark:text-white">{formatCurrency(receivable.amount)}</p>
                                            </td>
                                            <td className="px-5 py-4 align-top">
                                                <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-black ${status.className}`}>
                                                    <span className="material-symbols-outlined text-sm">{status.icon}</span>
                                                    {receivableStatusLabels[displayStatus]}
                                                </span>
                                            </td>
                                            <td className="px-5 py-4 align-top">
                                                {receivable.status === 'paid' ? (
                                                    <div className="flex flex-col">
                                                        <span className="text-sm font-bold text-slate-700 dark:text-slate-200">{receivable.payment_method || 'Não informado'}</span>
                                                        <span className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">{formatDate(receivable.paid_at)}</span>
                                                    </div>
                                                ) : displayStatus === 'cancelled' ? (
                                                    <div className="flex flex-col">
                                                        <span className="text-sm font-bold text-slate-600 dark:text-slate-300">{cancelReasonLabel || 'Fatura cancelada'}</span>
                                                        {receivable.cancelled_at && (
                                                            <span className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">{formatDate(receivable.cancelled_at)}</span>
                                                        )}
                                                    </div>
                                                ) : displayStatus === 'refunded' ? (
                                                    <span className="text-sm font-medium text-slate-500 dark:text-slate-400">Estornada</span>
                                                ) : (
                                                    <span className="text-sm font-medium text-slate-400">Aguardando baixa</span>
                                                )}
                                            </td>
                                            <td className="px-5 py-4 align-top">
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => openPaymentModal(receivable)}
                                                        disabled={!canPay}
                                                        className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-black text-emerald-700 transition-colors hover:bg-emerald-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/15 dark:disabled:border-white/10 dark:disabled:bg-white/5 dark:disabled:text-slate-500"
                                                    >
                                                        <CheckCircle2 className="h-4 w-4" />
                                                        Dar baixa
                                                    </button>
                                                    {canCancel && (
                                                        <button
                                                            type="button"
                                                            onClick={() => openCancelModal(receivable)}
                                                            className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-black text-red-700 transition-colors hover:bg-red-100 focus:outline-none focus:ring-2 focus:ring-red-500/20 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300 dark:hover:bg-red-500/15"
                                                            title="Cancelar ou anular esta cobrança"
                                                        >
                                                            <Ban className="h-4 w-4" />
                                                            Cancelar
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </section>

            <Modal
                isOpen={!!selected}
                onClose={() => (paying ? undefined : setSelected(null))}
                title="Dar baixa no recebimento"
                maxWidth="lg"
            >
                {selected && (
                    <form onSubmit={confirmPayment} className="space-y-5">
                        <div className="rounded-2xl border border-primary/25 bg-primary/10 p-4">
                            <p className="text-xs font-bold text-ink dark:text-primary-dark">Baixa transacional do Clube</p>
                            <p className="mt-1 text-sm font-medium leading-6 text-slate-600 dark:text-slate-300">
                                Ao confirmar, o sistema registra a receita e libera os créditos do ciclo conforme a regra existente.
                            </p>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="rounded-xl border border-slate-200 p-4 dark:border-white/10">
                                <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Cliente</p>
                                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{selectedClient?.name || 'Cliente não encontrado'}</p>
                            </div>
                            <div className="rounded-xl border border-slate-200 p-4 dark:border-white/10">
                                <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Plano</p>
                                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{selectedPlan?.name || 'Plano não encontrado'}</p>
                            </div>
                            <div className="rounded-xl border border-slate-200 p-4 dark:border-white/10">
                                <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Valor</p>
                                <p className="mt-1 text-xl font-black text-emerald-700 dark:text-emerald-300">{formatCurrency(selected.amount)}</p>
                            </div>
                            <div className="rounded-xl border border-slate-200 p-4 dark:border-white/10">
                                <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Vencimento</p>
                                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{formatDate(selected.due_date)}</p>
                            </div>
                        </div>

                        <div>
                            <label className="mb-2 block text-xs font-bold text-slate-500 dark:text-slate-400">Forma de pagamento</label>
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                                {paymentMethods.map((method) => (
                                    <button
                                        key={method}
                                        type="button"
                                        onClick={() => setPaymentMethod(method)}
                                        className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-xs font-black transition-colors focus:outline-none focus:ring-2 focus:ring-primary/20 ${
                                            paymentMethod === method
                                                ? 'border-primary bg-primary text-night'
                                                : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-primary/40 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                                        }`}
                                    >
                                        <CreditCard className="h-4 w-4" />
                                        {method}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div>
                            <label className="mb-2 block text-xs font-bold text-slate-500 dark:text-slate-400">Data de pagamento</label>
                            <input
                                type="date"
                                required
                                value={paidAt}
                                onChange={(event) => setPaidAt(event.target.value)}
                                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-bold text-slate-900 outline-none [color-scheme:light] focus:border-primary focus:ring-2 focus:ring-primary/10 dark:border-white/10 dark:bg-white/5 dark:text-white dark:[color-scheme:dark]"
                            />
                        </div>

                        <div>
                            <label className="mb-2 block text-xs font-bold text-slate-500 dark:text-slate-400">Observação</label>
                            <textarea
                                value={notes}
                                onChange={(event) => setNotes(event.target.value)}
                                rows={3}
                                placeholder="Observação opcional da baixa"
                                className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-primary focus:ring-2 focus:ring-primary/10 dark:border-white/10 dark:bg-white/5 dark:text-white"
                            />
                        </div>

                        <div className="flex flex-col gap-3 pt-2 sm:flex-row">
                            <button
                                type="button"
                                disabled={paying}
                                onClick={() => setSelected(null)}
                                className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
                            >
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                disabled={paying}
                                className="flex-1 rounded-xl bg-gradient-to-r from-primary to-primary-dark px-4 py-3 text-sm font-black text-night transition-all hover:brightness-105 focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60"
                            >
                                {paying ? 'Baixando...' : 'Confirmar baixa'}
                            </button>
                        </div>
                    </form>
                )}
            </Modal>

            <Modal
                isOpen={!!selectedCancel}
                onClose={() => (cancelling ? undefined : setSelectedCancel(null))}
                title="Cancelar fatura do Clube"
                maxWidth="lg"
            >
                {selectedCancel && (
                    <form onSubmit={confirmCancel} className="space-y-5">
                        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-500/20 dark:bg-red-500/10">
                            <p className="text-xs font-bold text-red-700 dark:text-red-300">Anulação de cobrança em aberto</p>
                            <p className="mt-1 text-sm font-medium leading-6 text-slate-600 dark:text-slate-300">
                                Faturas canceladas saem dos totais a receber vigentes e permanecem registradas apenas para auditoria.
                            </p>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="rounded-xl border border-slate-200 p-4 dark:border-white/10">
                                <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Cliente</p>
                                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{selectedCancelClient?.name || 'Cliente não encontrado'}</p>
                            </div>
                            <div className="rounded-xl border border-slate-200 p-4 dark:border-white/10">
                                <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Plano</p>
                                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{selectedCancelPlan?.name || 'Plano não encontrado'}</p>
                            </div>
                            <div className="rounded-xl border border-slate-200 p-4 dark:border-white/10">
                                <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Valor da cobrança</p>
                                <p className="mt-1 text-xl font-black text-red-600 dark:text-red-400">{formatCurrency(selectedCancel.amount)}</p>
                            </div>
                            <div className="rounded-xl border border-slate-200 p-4 dark:border-white/10">
                                <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Vencimento / Ciclo</p>
                                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                                    {formatDate(selectedCancel.due_date)} ({formatDate(selectedCancel.billing_cycle_start)} – {formatDate(selectedCancel.billing_cycle_end)})
                                </p>
                            </div>
                        </div>

                        {isCancelSubscriptionSelectable ? (
                            <div className="space-y-2">
                                <label className="block text-xs font-bold text-slate-500 dark:text-slate-400">
                                    O que deseja fazer com a assinatura vinculada?
                                </label>
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                    <button
                                        type="button"
                                        onClick={() => setCancelSubscriptionToo(false)}
                                        className={`rounded-xl border p-3 text-left transition-colors ${
                                            !cancelSubscriptionToo
                                                ? 'border-primary bg-primary/10 dark:border-primary'
                                                : 'border-slate-200 bg-slate-50 hover:border-primary/40 dark:border-white/10 dark:bg-white/5'
                                        }`}
                                    >
                                        <p className="text-xs font-black text-slate-900 dark:text-white">Apenas anular esta fatura</p>
                                        <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                                            Mantém a assinatura ativa (ex.: cortesia, isenção ou ajuste do mês).
                                        </p>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setCancelSubscriptionToo(true)}
                                        className={`rounded-xl border p-3 text-left transition-colors ${
                                            cancelSubscriptionToo
                                                ? 'border-red-500 bg-red-50 dark:border-red-500/60 dark:bg-red-500/10'
                                                : 'border-slate-200 bg-slate-50 hover:border-red-300 dark:border-white/10 dark:bg-white/5'
                                        }`}
                                    >
                                        <p className="text-xs font-black text-red-700 dark:text-red-300">Anular fatura e encerrar assinatura</p>
                                        <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                                            Anula cobranças abertas e encerra a assinatura do cliente definitivamente.
                                        </p>
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-medium text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                                Assinatura já cancelada — esta ação anula apenas esta cobrança órfã em aberto.
                            </div>
                        )}

                        <div>
                            <label className="mb-2 block text-xs font-bold text-slate-500 dark:text-slate-400">Motivo do cancelamento *</label>
                            <select
                                required
                                value={cancelReason}
                                onChange={(event) => setCancelReason(event.target.value as CancelReason | '')}
                                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-bold text-slate-900 outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 dark:border-white/10 dark:bg-[#0F172A] dark:text-white"
                            >
                                <option value="">Selecione o motivo</option>
                                {Object.entries(cancelReasonLabels).map(([key, label]) => (
                                    <option key={key} value={key}>{label}</option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="mb-2 block text-xs font-bold text-slate-500 dark:text-slate-400">Observação (opcional)</label>
                            <textarea
                                value={cancelObservation}
                                onChange={(event) => setCancelObservation(event.target.value)}
                                rows={3}
                                placeholder="Detalhes adicionais do cancelamento..."
                                className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-primary focus:ring-2 focus:ring-primary/10 dark:border-white/10 dark:bg-white/5 dark:text-white"
                            />
                        </div>

                        <div className="flex flex-col gap-3 pt-2 sm:flex-row">
                            <button
                                type="button"
                                disabled={cancelling}
                                onClick={() => setSelectedCancel(null)}
                                className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
                            >
                                Voltar
                            </button>
                            <button
                                type="submit"
                                disabled={cancelling || !cancelReason}
                                className="flex-1 rounded-xl bg-red-500 px-4 py-3 text-sm font-black text-white transition-colors hover:bg-red-600 focus:outline-none focus:ring-2 focus:ring-red-500/30 disabled:opacity-50"
                            >
                                {cancelling ? 'Cancelando...' : 'Confirmar cancelamento'}
                            </button>
                        </div>
                    </form>
                )}
            </Modal>
        </div>
    );
};

export default ChefClubReceivables;
